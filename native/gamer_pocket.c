/*
 * Gamer Pocket's WebAssembly interface to the binjgb emulator core.
 *
 * Exposes a small, stable, explicitly named C API (no Emscripten glue) that
 * src/emulator/binjgb/BinjgbCore.ts binds to. One emulator instance per
 * wasm instance.
 */
#include "emulator.h"

#define EXPORT(name) __attribute__((export_name(#name)))

/* Joypad bitmask, shared with the TypeScript side (see src/emulator/types.ts). */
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

static Emulator* s_emulator;
static u32 s_buttons;
static f32* s_audio_out;
static u32 s_audio_out_frames;

/*
 * binjgb produces unipolar 8-bit samples (silence = 0), like the hardware DAC.
 * Like the Game Boy's output capacitor, a one-pole high-pass filter removes
 * the DC offset: y[n] = x[n] - x[n-1] + R * y[n-1].
 */
#define HIGH_PASS_CUTOFF_HZ 8.0f
static f32 s_high_pass_r;
static f32 s_high_pass_x[SOUND_OUTPUT_COUNT];
static f32 s_high_pass_y[SOUND_OUTPUT_COUNT];

static void joypad_callback(JoypadButtons* joyp, void* user_data) {
  (void)user_data;
  joyp->right = (s_buttons & BUTTON_RIGHT) != 0;
  joyp->left = (s_buttons & BUTTON_LEFT) != 0;
  joyp->up = (s_buttons & BUTTON_UP) != 0;
  joyp->down = (s_buttons & BUTTON_DOWN) != 0;
  joyp->A = (s_buttons & BUTTON_A) != 0;
  joyp->B = (s_buttons & BUTTON_B) != 0;
  joyp->select = (s_buttons & BUTTON_SELECT) != 0;
  joyp->start = (s_buttons & BUTTON_START) != 0;
}

/*
 * The colours of original Game Boy games (see gp_set_palette): background,
 * then object palettes 0 and 1, each from shade 0 (lightest) to 3. Kept
 * across games; the default is binjgb's own grey.
 */
static PaletteRGBA s_palettes[PALETTE_TYPE_COUNT] = {
    {{0xffffffff, 0xffaaaaaa, 0xff555555, 0xff000000}},
    {{0xffffffff, 0xffaaaaaa, 0xff555555, 0xff000000}},
    {{0xffffffff, 0xffaaaaaa, 0xff555555, 0xff000000}},
};

/* Game Boy Color games don't use these palettes. */
static void apply_palettes(void) {
  if (!s_emulator) return;
  for (int type = 0; type < PALETTE_TYPE_COUNT; ++type) {
    emulator_set_bw_palette(s_emulator, (PaletteType)type, &s_palettes[type]);
  }
}

EXPORT(gp_malloc) void* gp_malloc(size_t size) { return malloc(size); }
EXPORT(gp_free) void gp_free(void* ptr) { free(ptr); }

/*
 * Creates the emulator. Takes ownership of |rom| (allocated with gp_malloc);
 * it is freed by gp_delete, or immediately on failure. Returns 0 on success.
 */
EXPORT(gp_new)
int gp_new(void* rom, size_t rom_size, u32 audio_frequency, u32 audio_frames) {
  if (s_emulator) {
    emulator_delete(s_emulator);
    s_emulator = NULL;
  }
  EmulatorInit init;
  ZERO_MEMORY(init);
  init.rom.data = rom;
  init.rom.size = rom_size;
  init.audio_frequency = (int)audio_frequency;
  init.audio_frames = (int)audio_frames;
  init.random_seed = 0xcabba6e5;
  /* Matches the colours of Gameboy-Online, which the original app used. */
  init.cgb_color_curve = CGB_COLOR_CURVE_GAMBATTE;
  s_emulator = emulator_new(&init);
  if (!s_emulator) {
    return 1;
  }
  s_buttons = 0;
  apply_palettes();
  emulator_set_joypad_callback(s_emulator, joypad_callback, NULL);

  /* R = exp(-2*pi*fc/fs), approximated as 1 - 2*pi*fc/fs (fc << fs). */
  s_high_pass_r = 1.0f - (2.0f * 3.14159265f * HIGH_PASS_CUTOFF_HZ) / (f32)audio_frequency;
  for (int i = 0; i < SOUND_OUTPUT_COUNT; ++i) {
    s_high_pass_x[i] = 0;
    s_high_pass_y[i] = 0;
  }

  free(s_audio_out);
  s_audio_out_frames = audio_frames;
  s_audio_out = malloc(sizeof(f32) * SOUND_OUTPUT_COUNT * audio_frames);
  return s_audio_out ? 0 : 1;
}

EXPORT(gp_delete) void gp_delete(void) {
  emulator_delete(s_emulator);
  s_emulator = NULL;
}

EXPORT(gp_get_ticks) f64 gp_get_ticks(void) {
  return (f64)emulator_get_ticks(s_emulator);
}

/* Runs until |ticks| or until the audio buffer fills, whichever is first. */
EXPORT(gp_run_until) u32 gp_run_until(f64 ticks) {
  return emulator_run_until(s_emulator, (Ticks)ticks);
}

EXPORT(gp_set_buttons) void gp_set_buttons(u32 buttons) { s_buttons = buttons; }

/* RGBA8888, SCREEN_WIDTH x SCREEN_HEIGHT. */
EXPORT(gp_frame_buffer) void* gp_frame_buffer(void) {
  return *emulator_get_frame_buffer(s_emulator);
}

/*
 * Sets the colours of original Game Boy games, for this game and later ones:
 * 12 0xRRGGBB colours, ordered as s_palettes. (Save states don't include
 * them.)
 */
EXPORT(gp_set_palette) void gp_set_palette(const u32* colors) {
  for (int i = 0; i < PALETTE_TYPE_COUNT * PALETTE_COLOR_COUNT; ++i) {
    u32 color = colors[i];
    s_palettes[i / PALETTE_COLOR_COUNT].color[i % PALETTE_COLOR_COUNT] =
        MAKE_RGBA(color >> 16, (color >> 8) & 0xff, color & 0xff, 0xff);
  }
  apply_palettes();
}

/* Interleaved stereo float32 output buffer filled by gp_audio_take. */
EXPORT(gp_audio_out) f32* gp_audio_out(void) { return s_audio_out; }

/*
 * Converts the samples generated since the last call to interleaved stereo
 * float32 in gp_audio_out() (high-pass filtered, full scale = ±1), resets the
 * core's audio buffer, and returns the number of frames written.
 */
EXPORT(gp_audio_take) u32 gp_audio_take(void) {
  AudioBuffer* ab = emulator_get_audio_buffer(s_emulator);
  u32 samples = (u32)(ab->position - ab->data);
  u32 max_samples = s_audio_out_frames * SOUND_OUTPUT_COUNT;
  if (samples > max_samples) samples = max_samples;
  for (u32 i = 0; i < samples; ++i) {
    u32 channel = i % SOUND_OUTPUT_COUNT;
    f32 x = (f32)ab->data[i] / 128.0f;
    f32 y = x - s_high_pass_x[channel] + s_high_pass_r * s_high_pass_y[channel];
    s_high_pass_x[channel] = x;
    s_high_pass_y[channel] = y;
    s_audio_out[i] = y;
  }
  ab->position = ab->data;
  return samples / SOUND_OUTPUT_COUNT;
}

EXPORT(gp_ext_ram_was_updated) u32 gp_ext_ram_was_updated(void) {
  return emulator_was_ext_ram_updated(s_emulator);
}

EXPORT(gp_ext_ram_size) size_t gp_ext_ram_size(void) {
  FileData file_data;
  emulator_init_ext_ram_file_data(s_emulator, &file_data);
  size_t size = file_data.size;
  file_data_delete(&file_data);
  return size;
}

/* Copies battery-backed cartridge RAM into |dst| (gp_ext_ram_size bytes). */
EXPORT(gp_ext_ram_write) int gp_ext_ram_write(void* dst, size_t size) {
  FileData file_data = {dst, size};
  return emulator_write_ext_ram(s_emulator, &file_data);
}

/* Loads battery-backed cartridge RAM from |src|. */
EXPORT(gp_ext_ram_read) int gp_ext_ram_read(void* src, size_t size) {
  FileData file_data = {src, size};
  return emulator_read_ext_ram(s_emulator, &file_data);
}

EXPORT(gp_state_size) size_t gp_state_size(void) {
  return s_emulator_state_size;
}

EXPORT(gp_state_write) int gp_state_write(void* dst, size_t size) {
  FileData file_data = {dst, size};
  return emulator_write_state(s_emulator, &file_data);
}

EXPORT(gp_state_read) int gp_state_read(void* src, size_t size) {
  FileData file_data = {src, size};
  return emulator_read_state(s_emulator, &file_data);
}
