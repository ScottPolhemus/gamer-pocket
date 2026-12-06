/*
 * Gamer Pocket's WebAssembly interface to the mGBA Game Boy core.
 *
 * Exposes the same `gp_*` C API as gamer_pocket.c (the binjgb wrapper), so
 * src/emulator/WasmCore.ts drives either module. Differences:
 *
 * - gp_set_time() supplies the host's wall-clock time, which mGBA's MBC3
 *   real-time clock follows (the libc time() below returns it).
 * - gp_rumble() reports the Rumble Pak motor (as sameboy_wrapper.c does).
 * - Battery saves use mGBA's layout: cartridge RAM followed, for MBC3 RTC
 *   games, by the 48-byte RTC footer shared with VBA-M and BGB.
 *
 * One emulator instance per wasm instance.
 */
#include <mgba/core/core.h>
#include <mgba/core/cache-set.h>
#include <mgba/core/cheats.h>
#include <mgba/core/config.h>
#include <mgba/gb/core.h>
#include <mgba/internal/defines.h>
#include <mgba/internal/gb/gb.h>
#include <mgba/internal/gb/input.h>
#include <mgba/internal/gb/io.h>
#include <mgba/internal/gb/mbc.h>
#include "gb/mbc/mbc-private.h" /* _GBMBCLatchRTC */
#include <mgba/internal/gb/renderers/cache-set.h>
#include <mgba/internal/sm83/sm83.h>
#include <mgba-util/audio-buffer.h>
#include <mgba-util/audio-resampler.h>
#include <mgba-util/configuration.h>
#include <mgba-util/patch/ips.h>
#include <mgba-util/patch/ups.h>
#include <mgba-util/vfs.h>

#define EXPORT(name) __attribute__((export_name(#name)))

enum {
  BUTTON_RIGHT = 1 << 0,
  BUTTON_LEFT = 1 << 1,
  BUTTON_UP = 1 << 2,
  BUTTON_DOWN = 1 << 3,
  BUTTON_A = 1 << 4,
  BUTTON_B = 1 << 5,
  BUTTON_SELECT = 1 << 6,
  BUTTON_START = 1 << 7,
};

/* Same event bits as binjgb's emulator_run_until. */
enum {
  EVENT_NEW_FRAME = 0x1,
  EVENT_AUDIO_BUFFER_FULL = 0x2,
};

#define SCREEN_WIDTH 160
#define SCREEN_HEIGHT 144
#define CHANNELS 2

static struct mCore* s_core;
static mColor* s_frame_buffer;
static struct mAudioResampler s_resampler;
static struct mAudioBuffer s_resampled;
static int16_t* s_audio_scratch;
static float* s_audio_out;
static uint32_t s_audio_out_frames;
static uint32_t s_sram_dirty;
static double s_time;
/* mGBA's 64-bit global clock only runs in debugger builds, so count here. */
static uint64_t s_cycles;
static uint32_t s_last_cycles;
/* Averages the Rumble Pak motor's state over each frame. */
static struct mRumbleIntegrator s_rumble;
static float s_rumble_level;

static uint32_t current_cycles(void) { return (uint32_t)mTimingCurrentTime(s_core->timing); }

static void sync_cycles(void) {
  uint32_t now = current_cycles();
  s_cycles += now - s_last_cycles; /* Wraps correctly. */
  s_last_cycles = now;
}

/* ---- libc hooks ------------------------------------------------------- */

/* mGBA's RTC reads the wall clock through time(); the host sets it. */
time_t time(time_t* out) {
  time_t now = (time_t)s_time;
  if (out) *out = now;
  return now;
}

/* ---- Configuration stubs ---------------------------------------------- */
/* The frontend configuration system (config.c) isn't built: every lookup
 * reports "unset", so the core uses its defaults. */

bool mCoreConfigGetIntValue(const struct mCoreConfig* config, const char* key, int* value) {
  (void)config, (void)key, (void)value;
  return false;
}
bool mCoreConfigGetUIntValue(const struct mCoreConfig* config, const char* key, unsigned* value) {
  (void)config, (void)key, (void)value;
  return false;
}
bool mCoreConfigGetFloatValue(const struct mCoreConfig* config, const char* key, float* value) {
  (void)config, (void)key, (void)value;
  return false;
}
bool mCoreConfigGetBoolValue(const struct mCoreConfig* config, const char* key, bool* value) {
  (void)config, (void)key, (void)value;
  return false;
}
const char* mCoreConfigGetValue(const struct mCoreConfig* config, const char* key) {
  (void)config, (void)key;
  return NULL;
}
void mCoreConfigCopyValue(struct mCoreConfig* config, const struct mCoreConfig* src, const char* key) {
  (void)config, (void)src, (void)key;
}
void mCoreConfigMap(const struct mCoreConfig* config, struct mCoreOptions* opts) {
  (void)config, (void)opts;
}
void mCoreConfigInit(struct mCoreConfig* config, const char* port) {
  (void)config, (void)port;
}
void mCoreConfigDeinit(struct mCoreConfig* config) {
  (void)config;
}

/* ---- Rumble ----------------------------------------------------------- */

static void set_rumble(struct mRumbleIntegrator* rumble, float level) {
  (void)rumble;
  s_rumble_level = level;
}

/*
 * Rumble cartridges (MBC5 + RUMBLE): how hard the motor is running, from 0
 * (off) to 1 (on for the whole of the last frame).
 */
EXPORT(gp_rumble) double gp_rumble(void) { return s_rumble_level; }

/* ---- Lifecycle -------------------------------------------------------- */

static struct GB* board(void) { return (struct GB*)s_core->board; }

/*
 * The colours of original Game Boy games (see gp_set_palette): background,
 * then object palettes 0 and 1, each from shade 0 (lightest) to 3, as
 * 0xRRGGBB. Kept across games; the default is mGBA's own grey.
 */
static uint32_t s_palette[12] = {
    0xFFFFFF, 0xAAAAAA, 0x555555, 0x000000,
    0xFFFFFF, 0xAAAAAA, 0x555555, 0x000000,
    0xFFFFFF, 0xAAAAAA, 0x555555, 0x000000,
};

/*
 * mGBA keeps the colours in dmgPalette and copies the shades BGP, OBP0 and
 * OBP1 pick into the renderer's palette when they're written (and restores
 * that from save states): rewriting them applies new colours at once.
 */
static void apply_palette(void) {
  if (!s_core) return;
  struct GB* gb = board();
  for (unsigned i = 0; i < 12; ++i) GBVideoSetPalette(&gb->video, i, s_palette[i]);
  if (gb->model >= GB_MODEL_SGB) return; /* Game Boy Color games use their own. */
  GBVideoWritePalette(&gb->video, GB_REG_BGP, gb->memory.io[GB_REG_BGP]);
  GBVideoWritePalette(&gb->video, GB_REG_OBP0, gb->memory.io[GB_REG_OBP0]);
  GBVideoWritePalette(&gb->video, GB_REG_OBP1, gb->memory.io[GB_REG_OBP1]);
}

EXPORT(gp_malloc) void* gp_malloc(size_t size) { return malloc(size); }
EXPORT(gp_free) void gp_free(void* ptr) { free(ptr); }

EXPORT(gp_delete) void gp_delete(void) {
  if (!s_core) return;
  s_core->unloadROM(s_core);
  s_core->deinit(s_core);
  s_core = NULL;
  mAudioResamplerDeinit(&s_resampler);
  mAudioBufferDeinit(&s_resampled);
}

EXPORT(gp_set_time) void gp_set_time(double unix_seconds) { s_time = unix_seconds; }

/*
 * Creates the emulator. Takes ownership of |rom| (allocated with gp_malloc).
 * Returns 0 on success.
 */
EXPORT(gp_new)
int gp_new(void* rom, size_t rom_size, uint32_t audio_frequency, uint32_t audio_frames) {
  gp_delete();

  struct mCore* core = GBCoreCreate();
  if (!core) {
    free(rom);
    return 1;
  }
  if (!core->init(core)) {
    free(rom);
    free(core);
    return 1;
  }
  s_core = core;
  mCoreInitConfig(core, NULL);

  mRumbleIntegratorInit(&s_rumble);
  s_rumble.setRumble = set_rumble;
  s_rumble_level = 0;
  core->setPeripheral(core, mPERIPH_RUMBLE, &s_rumble.d);

  if (!s_frame_buffer) {
    s_frame_buffer = malloc(SCREEN_WIDTH * SCREEN_HEIGHT * sizeof(mColor));
  }
  core->setVideoBuffer(core, s_frame_buffer, SCREEN_WIDTH);

  /* VFileFromMemory doesn't free; mGBA keeps the VFile for the ROM's life. */
  struct VFile* rom_vf = VFileFromMemory(rom, rom_size);
  if (!rom_vf || !core->loadROM(core, rom_vf)) {
    gp_delete();
    return 1;
  }
  /* Battery RAM (and the RTC footer) lives in a growable in-memory file. */
  core->loadSave(core, VFileMemChunk(NULL, 0));

  s_sram_dirty = 0;

  core->reset(core);
  apply_palette();
  core->setKeys(core, 0);
  s_cycles = 0;
  s_last_cycles = current_cycles();

  /* Resample the core's 131072 Hz output with mGBA's windowed-sinc filter. */
  mAudioBufferInit(&s_resampled, audio_frames * 2, CHANNELS);
  mAudioResamplerInit(&s_resampler, mINTERPOLATOR_SINC);
  mAudioResamplerSetSource(&s_resampler, core->getAudioBuffer(core), core->audioSampleRate(core), true);
  mAudioResamplerSetDestination(&s_resampler, &s_resampled, audio_frequency);

  free(s_audio_scratch);
  free(s_audio_out);
  s_audio_out_frames = audio_frames;
  s_audio_scratch = malloc(sizeof(int16_t) * CHANNELS * audio_frames);
  s_audio_out = malloc(sizeof(float) * CHANNELS * audio_frames);
  return s_audio_scratch && s_audio_out ? 0 : 1;
}

/* ---- Running ---------------------------------------------------------- */

/* mGBA's timing runs at twice the DMG CPU clock; report 4 MiHz ticks. */
EXPORT(gp_get_ticks) double gp_get_ticks(void) {
  sync_cycles();
  return (double)(s_cycles >> 1);
}

/*
 * Cartridge RAM writes set mSAVEDATA_DIRT_NEW. mGBA's own handling only
 * reports a save once writes stop for a while (some games never stop), so
 * take the flag here instead; the worker does its own debouncing. The RAM is
 * mapped straight into the in-memory save file, so nothing needs flushing.
 */
static void check_sram_dirty(void) {
  struct GB* gb = board();
  if (gb->sramDirty & mSAVEDATA_DIRT_NEW) {
    gb->sramDirty &= ~mSAVEDATA_DIRT_NEW;
    s_sram_dirty = 1;
  }
}

/*
 * Runs until |ticks| (4 MiHz units), the end of a video frame, or until the
 * core's audio buffer is half full, whichever is first (like binjgb's
 * emulator_run_until). Returns event bits.
 */
EXPORT(gp_run_until) uint32_t gp_run_until(double ticks) {
  struct GB* gb = board();
  struct mAudioBuffer* audio = s_core->getAudioBuffer(s_core);
  uint64_t target = (uint64_t)ticks << 1;
  uint32_t frame = gb->video.frameCounter;
  uint32_t events = 0;
  for (sync_cycles(); s_cycles < target; sync_cycles()) {
    SM83Run(s_core->cpu);
    check_sram_dirty();
    if (gb->video.frameCounter != frame) {
      events |= EVENT_NEW_FRAME;
      break;
    }
    if (mAudioBufferAvailable(audio) >= mAudioBufferCapacity(audio) / 2) {
      events |= EVENT_AUDIO_BUFFER_FULL;
      break;
    }
  }
  return events;
}

EXPORT(gp_set_buttons) void gp_set_buttons(uint32_t buttons) {
  uint32_t keys = 0;
  if (buttons & BUTTON_A) keys |= 1 << GB_KEY_A;
  if (buttons & BUTTON_B) keys |= 1 << GB_KEY_B;
  if (buttons & BUTTON_SELECT) keys |= 1 << GB_KEY_SELECT;
  if (buttons & BUTTON_START) keys |= 1 << GB_KEY_START;
  if (buttons & BUTTON_RIGHT) keys |= 1 << GB_KEY_RIGHT;
  if (buttons & BUTTON_LEFT) keys |= 1 << GB_KEY_LEFT;
  if (buttons & BUTTON_UP) keys |= 1 << GB_KEY_UP;
  if (buttons & BUTTON_DOWN) keys |= 1 << GB_KEY_DOWN;
  s_core->setKeys(s_core, keys);
}

/* RGBA8888, SCREEN_WIDTH x SCREEN_HEIGHT. mGBA leaves the alpha byte 0. */
EXPORT(gp_frame_buffer) void* gp_frame_buffer(void) {
  for (int i = 0; i < SCREEN_WIDTH * SCREEN_HEIGHT; ++i) {
    s_frame_buffer[i] |= 0xFF000000u;
  }
  return s_frame_buffer;
}

/*
 * Sets the colours of original Game Boy games, for this game and later ones:
 * 12 0xRRGGBB colours, as s_palette. Game Boy Color games ignore them.
 */
EXPORT(gp_set_palette) void gp_set_palette(const uint32_t* colors) {
  memcpy(s_palette, colors, sizeof(s_palette));
  apply_palette();
}

EXPORT(gp_audio_out) float* gp_audio_out(void) { return s_audio_out; }

/*
 * Resamples the audio generated since the last call to the output rate and
 * converts it to interleaved stereo float32 in gp_audio_out(). Returns the
 * number of frames written. (mGBA already models the output capacitor, so
 * there's no DC offset to remove.)
 */
EXPORT(gp_audio_take) uint32_t gp_audio_take(void) {
  uint32_t total = 0;
  for (;;) {
    mAudioResamplerProcess(&s_resampler);
    size_t frames = mAudioBufferRead(&s_resampled, s_audio_scratch + total * CHANNELS,
                                     s_audio_out_frames - total);
    total += frames;
    if (!frames || total >= s_audio_out_frames) break;
  }
  for (uint32_t i = 0; i < total * CHANNELS; ++i) {
    s_audio_out[i] = (float)s_audio_scratch[i] / 32768.0f;
  }
  return total;
}

/* ---- Battery saves ---------------------------------------------------- */

EXPORT(gp_ext_ram_was_updated) uint32_t gp_ext_ram_was_updated(void) {
  check_sram_dirty();
  uint32_t dirty = s_sram_dirty;
  s_sram_dirty = 0;
  return dirty;
}

static void sync_rtc_footer(void) {
  struct GB* gb = board();
  if (gb->memory.mbcType == GB_MBC3_RTC) GBMBCRTCWrite(gb);
}

/*
 * The MBC3 RTC footer (struct GBMBCRTCSaveBuffer, 48 bytes): the clock
 * registers, the latched registers, then a 64-bit Unix time. VBA-M and
 * SameBoy read the clock as the registers at that time; mGBA reads the latched
 * registers instead, and writes its last latch time. So that battery saves
 * move between cores, write both sets as the clock now, and read the clock
 * registers into mGBA's.
 */
#define RTC_REGS_BYTES 20
#define RTC_MIN_FOOTER 44 /* Some emulators write a 32-bit time. */

static bool has_rtc_footer(size_t size) {
  struct GB* gb = board();
  return gb->memory.mbcType == GB_MBC3_RTC && size >= gb->sramSize + RTC_MIN_FOOTER;
}

static void write_portable_rtc_footer(uint8_t* footer) {
  struct GB* gb = board();
  uint8_t regs[5];
  memcpy(regs, gb->memory.rtcRegs, sizeof(regs));
  time_t now = gb->memory.rtcLastLatch;
  _GBMBCLatchRTC(gb->memory.rtc, regs, &now); /* Advances regs to now. */
  memcpy(footer + RTC_REGS_BYTES, footer, RTC_REGS_BYTES);
  STORE_64LE((uint64_t)now, 0, (uint64_t*)(footer + 2 * RTC_REGS_BYTES));
}

EXPORT(gp_ext_ram_size) size_t gp_ext_ram_size(void) {
  sync_rtc_footer();
  struct GB* gb = board();
  size_t size = gb->sramSize;
  if (gb->sramVf) {
    ssize_t vf_size = gb->sramVf->size(gb->sramVf);
    if (vf_size > 0 && (size_t)vf_size > size) size = (size_t)vf_size;
  }
  return size;
}

/* Copies battery RAM (plus any RTC footer) into |dst|. */
EXPORT(gp_ext_ram_write) int gp_ext_ram_write(void* dst, size_t size) {
  sync_rtc_footer();
  void* sram = NULL;
  size_t actual = s_core->savedataClone(s_core, &sram);
  if (actual != size) {
    free(sram);
    return 1;
  }
  memcpy(dst, sram, size);
  free(sram);
  if (has_rtc_footer(size)) write_portable_rtc_footer((uint8_t*)dst + board()->sramSize);
  return 0;
}

/* Replaces battery RAM (plus any RTC footer) with |src|. */
EXPORT(gp_ext_ram_read) int gp_ext_ram_read(void* src, size_t size) {
  size_t sram_size = board()->sramSize;
  if (has_rtc_footer(size)) {
    uint8_t* footer = (uint8_t*)src + sram_size;
    memcpy(footer + RTC_REGS_BYTES, footer, RTC_REGS_BYTES);
  }
  struct VFile* vf;
  if (size < sram_size) {
    /* mGBA would take a short file's tail for footer data: zero-fill. */
    uint8_t* padded = calloc(1, sram_size);
    if (!padded) return 1;
    memcpy(padded, src, size);
    vf = VFileMemChunk(padded, sram_size);
    free(padded);
  } else {
    vf = VFileMemChunk(src, size);
  }
  if (!vf) return 1;
  /* Swaps in the new file, closing the old one, and reads the RTC footer. */
  return s_core->loadSave(s_core, vf) ? 0 : 1;
}

/* ---- Save states ------------------------------------------------------ */
/* mGBA's state excludes cartridge RAM; append it so a state is complete,
 * like binjgb's. */

EXPORT(gp_state_size) size_t gp_state_size(void) {
  return s_core->stateSize(s_core) + board()->sramSize;
}

EXPORT(gp_state_write) int gp_state_write(void* dst, size_t size) {
  size_t core_size = s_core->stateSize(s_core);
  if (size != gp_state_size()) return 1;
  if (!s_core->saveState(s_core, dst)) return 1;
  memcpy((uint8_t*)dst + core_size, board()->memory.sram, board()->sramSize);
  return 0;
}

EXPORT(gp_state_read) int gp_state_read(void* src, size_t size) {
  size_t core_size = s_core->stateSize(s_core);
  if (size != gp_state_size()) return 1;
  sync_cycles();
  if (!s_core->loadState(s_core, src)) return 1;
  memcpy(board()->memory.sram, (uint8_t*)src + core_size, board()->sramSize);
  /* The state carries its own timing; keep this clock monotonic. */
  s_last_cycles = current_cycles();
  /* The state carries the colours it was saved with, too. */
  apply_palette();
  return 0;
}

/* ---- Link stubs ------------------------------------------------------- */
/* Referenced from teardown paths for features that are never enabled. */

void mCheatDeviceDestroy(struct mCheatDevice* device) { (void)device; }
void mCoreConfigFreeOpts(struct mCoreOptions* opts) { (void)opts; }
struct mCheatDevice* GBCheatDeviceCreate(void) { return NULL; }
size_t mCheatSetsSize(const struct mCheatSets* sets) {
  (void)sets;
  return 0;
}
struct mCheatSet** mCheatSetsGetPointer(struct mCheatSets* sets, size_t index) {
  (void)sets, (void)index;
  return NULL;
}
void mCheatRefresh(struct mCheatDevice* device, struct mCheatSet* set) { (void)device, (void)set; }
const char* ConfigurationGetValue(const struct Configuration* config, const char* section,
                                  const char* key) {
  (void)config, (void)section, (void)key;
  return NULL;
}
uint32_t mColorConvert(uint32_t color, enum mColorFormat from, enum mColorFormat to) {
  (void)from, (void)to;
  return color;
}
void mCacheSetWriteVRAM(struct mCacheSet* cache, uint32_t address) { (void)cache, (void)address; }
void mCacheSetWritePalette(struct mCacheSet* cache, uint32_t entry, mColor color) {
  (void)cache, (void)entry, (void)color;
}
void GBVideoCacheWriteVideoRegister(struct mCacheSet* cache, uint16_t address, uint8_t value) {
  (void)cache, (void)address, (void)value;
}
bool loadPatchIPS(struct Patch* patch) {
  (void)patch;
  return false;
}
bool loadPatchUPS(struct Patch* patch) {
  (void)patch;
  return false;
}
