/*
 * The Gamer Pocket core API (gp_*, as in gamer_pocket.c) over SameBoy's Core,
 * built by native/build.sh for wasm32 with plain clang.
 *
 * Event semantics mirror binjgb's emulator_run_until, so the JavaScript side
 * (src/emulator/cores/WasmCore.ts) is shared by all cores.
 *
 * Boot ROM: SameBoy always runs one, and its own open-source boot ROMs are
 * assembled with rgbds, which the build doesn't require. BOOT_DMG/BOOT_CGB
 * below are minimal stand-ins written for this project: they set the
 * registers and I/O state a real boot ROM leaves behind, then unmap
 * themselves, with no logo animation. (Not emulated as a result: a boot ROM's
 * exact DIV/PPU phase at hand-off, and the Game Boy Color boot ROM's palettes
 * for original Game Boy games, which run on a DMG model here anyway.)
 */
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "Core/gb.h"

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

/* Same event bits as binjgb's emulator_run_until, plus EVENT_PRINT. */
enum {
  EVENT_NEW_FRAME = 0x1,
  EVENT_AUDIO_BUFFER_FULL = 0x2,
  EVENT_PRINT = 0x100, /* The Game Boy Printer printed: see gp_print_take. */
};

#define SCREEN_WIDTH 160
#define SCREEN_HEIGHT 144
#define CHANNELS 2
#define CAMERA_WIDTH 128
#define CAMERA_HEIGHT 112

/*
 * ld sp,$fffe; sound on (NR52, NR51, NR50); BGP=$fc; LCDC=$91;
 * AF=$01b0 BC=$0013 DE=$00d8 HL=$014d; jp $00fe.
 */
static const uint8_t BOOT_DMG[] = {
    0x31, 0xFE, 0xFF,  // ld sp, $fffe
    0x3E, 0x80, 0xE0, 0x26,  // ld a, $80 / ldh ($26), a
    0x3E, 0xF3, 0xE0, 0x25,  // ld a, $f3 / ldh ($25), a
    0x3E, 0x77, 0xE0, 0x24,  // ld a, $77 / ldh ($24), a
    0x3E, 0xFC, 0xE0, 0x47,  // ld a, $fc / ldh ($47), a
    0x3E, 0x91, 0xE0, 0x40,  // ld a, $91 / ldh ($40), a
    0x21, 0xB0, 0x01, 0xE5, 0xF1,  // ld hl, $01b0 / push hl / pop af
    0x01, 0x13, 0x00,  // ld bc, $0013
    0x11, 0xD8, 0x00,  // ld de, $00d8
    0x21, 0x4D, 0x01,  // ld hl, $014d
    0xC3, 0xFE, 0x00,  // jp $00fe
};

/*
 * ld sp,$fffe; sound on; KEY0 = the header's CGB flag (selects CGB mode);
 * LCDC=$91; AF=$1180 BC=$0000 DE=$ff56 HL=$000d; jp $00fe.
 */
static const uint8_t BOOT_CGB[] = {
    0x31, 0xFE, 0xFF,  // ld sp, $fffe
    0x3E, 0x80, 0xE0, 0x26,  // ld a, $80 / ldh ($26), a
    0x3E, 0xF3, 0xE0, 0x25,  // ld a, $f3 / ldh ($25), a
    0x3E, 0x77, 0xE0, 0x24,  // ld a, $77 / ldh ($24), a
    0xFA, 0x43, 0x01, 0xE0, 0x4C,  // ld a, ($0143) / ldh ($4c), a
    0x3E, 0x91, 0xE0, 0x40,  // ld a, $91 / ldh ($40), a
    0x21, 0x80, 0x11, 0xE5, 0xF1,  // ld hl, $1180 / push hl / pop af
    0x01, 0x00, 0x00,  // ld bc, $0000
    0x11, 0x56, 0xFF,  // ld de, $ff56
    0x21, 0x0D, 0x00,  // ld hl, $000d
    0xC3, 0xFE, 0x00,  // jp $00fe
};

static GB_gameboy_t* s_gb;
static uint32_t* s_frame_buffer;
static int16_t* s_audio;
static float* s_audio_out;
static uint32_t s_audio_frames; /* Capacity, in stereo frames. */
static uint32_t s_audio_count;  /* Buffered stereo frames. */
static bool s_new_frame;
static uint64_t s_ticks8; /* 8 MHz ticks since power-on. */
static uint8_t* s_ram_shadow;
static size_t s_ram_shadow_size;
static double s_time;
/* What the Game Boy Camera's sensor sees: luminance, 0 (dark) to 255. */
static uint8_t s_camera_image[CAMERA_WIDTH * CAMERA_HEIGHT];
/* The Game Boy Printer's last printout (RGBA8888, SCREEN_WIDTH wide). */
static uint32_t* s_print;
static uint32_t s_print_capacity; /* Rows. */
static uint32_t s_print_rows;
static uint8_t s_print_margins; /* Lines fed before (high nibble) and after. */
static bool s_print_ready;
/* The Rumble Pak motor's duty cycle over the last frame, 0 to 1. */
static double s_rumble;

/*
 * Frame blending, as SameBoy's own frontends do it by default ("accurate"
 * mode in Shaders/MasterShader.fsh): each frame is mixed with the last, as
 * the slow LCD of a real Game Boy (Color) did, so games that flicker sprites
 * or alternate frames for transparency look as intended. Alternate rows
 * keep 1/3 and 2/3 of the previous frame, swapping with the frame parity
 * (GB_is_odd_frame); colours mix in linear light (gamma 2.2).
 */
#define BLEND_GAMMA 2.2
static bool s_blending;
static bool s_have_previous; /* s_previous holds the last frame. */
static uint32_t* s_previous;
static uint32_t* s_blended;
/* [current << 8 | previous]: 2/3 current + 1/3 previous, gamma-correct. */
static uint8_t* s_blend_table;

/* ---- libc hooks ------------------------------------------------------- */

/* SameBoy's RTC reads the wall clock through time(); the host sets it. */
time_t time(time_t* out) {
  time_t now = (time_t)s_time;
  if (out) *out = now;
  return now;
}

/* ---- Callbacks -------------------------------------------------------- */

/* RGBA8888 in memory order, opaque. */
static uint32_t rgb_encode(GB_gameboy_t* gb, uint8_t r, uint8_t g, uint8_t b) {
  (void)gb;
  return 0xFF000000u | ((uint32_t)b << 16) | ((uint32_t)g << 8) | r;
}

/*
 * The colours of original Game Boy games (see gp_set_palette): background,
 * then object palettes 0 and 1, each from shade 0 (lightest) to 3, as
 * 0xRRGGBB. Kept across games; the default is SameBoy's own grey.
 */
static uint32_t s_palette[12] = {
    0xFFFFFF, 0xAAAAAA, 0x555555, 0x000000,
    0xFFFFFF, 0xAAAAAA, 0x555555, 0x000000,
    0xFFFFFF, 0xAAAAAA, 0x555555, 0x000000,
};

static uint32_t encode_rrggbb(uint32_t color) {
  return rgb_encode(s_gb, color >> 16, (color >> 8) & 0xFF, color & 0xFF);
}

/*
 * Applies s_palette to a game running on the DMG model. SameBoy's own DMG
 * palette is a single one for background and objects, which it rebuilds on
 * reset and whenever the rgb encode callback is set (as after loading a
 * state): this replaces it after each. (BGP, OBP0 and OBP1 pick shades from
 * these colours as each pixel is drawn.)
 */
static void apply_palette(void) {
  if (!s_gb || GB_is_cgb(s_gb)) return;
  for (int i = 0; i < 4; ++i) {
    s_gb->background_palettes_rgb[i] = encode_rrggbb(s_palette[i]);
    s_gb->object_palettes_rgb[i] = encode_rrggbb(s_palette[4 + i]);
    s_gb->object_palettes_rgb[4 + i] = encode_rrggbb(s_palette[8 + i]);
  }
  /* The LCD switched off shows the lightest background shade. */
  s_gb->background_palettes_rgb[4] = s_gb->background_palettes_rgb[0];
}

/* Blends s_frame_buffer (just completed) with s_previous into s_blended. */
static void blend_frame(void) {
  const uint8_t* current = (const uint8_t*)s_frame_buffer;
  const uint8_t* previous = (const uint8_t*)s_previous;
  uint8_t* out = (uint8_t*)s_blended;
  bool odd = GB_is_odd_frame(s_gb);
  for (int y = 0; y < SCREEN_HEIGHT; ++y) {
    /* Rows showing 2/3 of the current frame: even rows on even frames. */
    bool mostly_current = ((y & 1) == 0) != odd;
    int end = (y + 1) * SCREEN_WIDTH * 4;
    for (int i = y * SCREEN_WIDTH * 4; i < end; i += 4) {
      for (int c = 0; c < 3; ++c) {
        uint8_t a = current[i + c], b = previous[i + c];
        out[i + c] = s_blend_table[mostly_current ? (a << 8 | b) : (b << 8 | a)];
      }
      out[i + 3] = 0xFF;
    }
  }
}

static void on_vblank(GB_gameboy_t* gb, GB_vblank_type_t type) {
  s_new_frame = true;
  /* A repeated frame isn't shown by real hardware: keep the last one. */
  if (!s_blending || type == GB_VBLANK_TYPE_REPEAT) return;
  if (!s_have_previous) {
    memcpy(s_previous, s_frame_buffer, SCREEN_WIDTH * SCREEN_HEIGHT * sizeof(uint32_t));
  }
  blend_frame();
  /* The frame just completed becomes the previous one. */
  uint32_t* swap = s_previous;
  s_previous = s_frame_buffer;
  s_frame_buffer = swap;
  GB_set_pixels_output(gb, s_frame_buffer);
  s_have_previous = true;
}

static void on_sample(GB_gameboy_t* gb, GB_sample_t* sample) {
  (void)gb;
  if (s_audio_count >= s_audio_frames) return; /* The host fell behind. */
  s_audio[s_audio_count * 2] = sample->left;
  s_audio[s_audio_count * 2 + 1] = sample->right;
  s_audio_count++;
}

/* Called once a frame for rumble cartridges, with the motor's duty cycle. */
static void on_rumble(GB_gameboy_t* gb, double amplitude) {
  (void)gb;
  s_rumble = amplitude;
}

static uint8_t camera_pixel(GB_gameboy_t* gb, uint8_t x, uint8_t y) {
  (void)gb;
  return s_camera_image[y * CAMERA_WIDTH + x];
}

/* Called when the printer receives a print command (stopping gp_run_until). */
static void on_print(GB_gameboy_t* gb, uint32_t* image, uint8_t height, uint8_t top_margin,
                     uint8_t bottom_margin, uint8_t exposure) {
  (void)gb, (void)exposure;
  if (height > s_print_capacity) {
    uint32_t* grown = realloc(s_print, (size_t)height * SCREEN_WIDTH * sizeof(uint32_t));
    if (!grown) return;
    s_print = grown;
    s_print_capacity = height;
  }
  if (height) memcpy(s_print, image, (size_t)height * SCREEN_WIDTH * sizeof(uint32_t));
  s_print_rows = height;
  s_print_margins = (uint8_t)(top_margin << 4 | (bottom_margin & 0xF));
  s_print_ready = true;
}

/*
 * The Game Boy Printer is always on the link port, but SameBoy times a
 * connected printer on every CPU step, which costs about 10% of emulation
 * speed. So until the game first sends a bit (as the clock master), this
 * stands in: it connects the printer, then hands it that first bit.
 */
static void connect_printer(GB_gameboy_t* gb, bool bit) {
  GB_connect_printer(gb, on_print, NULL);
  gb->serial_transfer_bit_start_callback(gb, bit);
}

static void load_boot_rom(GB_gameboy_t* gb, GB_boot_rom_t type) {
  static uint8_t image[0x900];
  bool cgb = type >= GB_BOOT_ROM_CGB_0;
  memset(image, 0, sizeof(image));
  if (cgb) {
    memcpy(image, BOOT_CGB, sizeof(BOOT_CGB));
  } else {
    memcpy(image, BOOT_DMG, sizeof(BOOT_DMG));
  }
  /* ldh ($50), a at $00fe unmaps the boot ROM; execution falls into $0100. */
  image[0xFE] = 0xE0;
  image[0xFF] = 0x50;
  GB_load_boot_rom_from_buffer(gb, image, cgb ? 0x900 : 0x100);
}

/* ---- Lifecycle -------------------------------------------------------- */

EXPORT(gp_malloc) void* gp_malloc(size_t size) { return malloc(size); }
EXPORT(gp_free) void gp_free(void* ptr) { free(ptr); }
EXPORT(gp_set_time) void gp_set_time(double unix_seconds) { s_time = unix_seconds; }

EXPORT(gp_delete) void gp_delete(void) {
  if (!s_gb) return;
  GB_free(s_gb);
  GB_dealloc(s_gb);
  s_gb = NULL;
}

static uint8_t* cart_ram(size_t* size) {
  uint16_t bank;
  return GB_get_direct_access(s_gb, GB_DIRECT_ACCESS_CART_RAM, size, &bank);
}

/*
 * SameBoy builds its band-limited synthesis table in a constructor. Without
 * an _initialize export, wasm-ld runs constructors at the start of every
 * exported function unless the module calls them itself: do so, once.
 */
void __wasm_call_ctors(void);

/*
 * Creates the emulator. Takes ownership of |rom| (allocated with gp_malloc).
 * Game Boy Color games run on a CGB-E, others on a DMG-B, like the other
 * cores. Returns 0 on success.
 */
EXPORT(gp_new)
int gp_new(void* rom, size_t rom_size, uint32_t audio_frequency, uint32_t audio_frames) {
  static bool constructed;
  if (!constructed) {
    __wasm_call_ctors();
    constructed = true;
  }
  gp_delete();

  bool cgb = rom_size > 0x143 && (((uint8_t*)rom)[0x143] & 0x80);
  s_gb = GB_alloc();
  if (!s_gb) {
    free(rom);
    return 1;
  }
  GB_init(s_gb, cgb ? GB_MODEL_CGB_E : GB_MODEL_DMG_B);
  GB_set_boot_rom_load_callback(s_gb, load_boot_rom);
  load_boot_rom(s_gb, cgb ? GB_BOOT_ROM_CGB_E : GB_BOOT_ROM_DMG);
  GB_load_rom_from_buffer(s_gb, rom, rom_size); /* Copies. */
  free(rom);

  if (!s_frame_buffer) s_frame_buffer = malloc(SCREEN_WIDTH * SCREEN_HEIGHT * sizeof(uint32_t));
  GB_set_border_mode(s_gb, GB_BORDER_NEVER);
  /* SameBoy's own default: a GBC screen's colours on a modern display. */
  GB_set_color_correction_mode(s_gb, GB_COLOR_CORRECTION_MODERN_BALANCED);
  GB_set_rgb_encode_callback(s_gb, rgb_encode);
  GB_set_pixels_output(s_gb, s_frame_buffer);
  s_have_previous = false;
  GB_set_vblank_callback(s_gb, on_vblank);
  GB_set_rtc_mode(s_gb, GB_RTC_MODE_SYNC_TO_HOST);
  /* SameBoy emulates switch bounce by default; the touch controls are
   * already clean, and the other cores don't. */
  GB_set_emulate_joypad_bouncing(s_gb, false);
  /* The Game Boy Camera sees noise until gp_camera_enable(1). Its busy time
   * is emulated: with no update request callback, SameBoy waits as long as
   * the real sensor would, and images are always ready. */
  free(s_audio);
  free(s_audio_out);
  s_audio_frames = audio_frames;
  s_audio_count = 0;
  s_audio = malloc(sizeof(int16_t) * CHANNELS * audio_frames);
  s_audio_out = malloc(sizeof(float) * CHANNELS * audio_frames);
  /* SameBoy synthesises band-limited audio at the output rate directly. */
  GB_set_sample_rate(s_gb, audio_frequency);
  GB_set_highpass_filter_mode(s_gb, GB_HIGHPASS_ACCURATE);
  GB_apu_set_sample_callback(s_gb, on_sample);

  GB_reset(s_gb);
  apply_palette();
  s_ticks8 = 0;
  /* Rumble cartridges (MBC5 + RUMBLE) only; SameBoy can also make it up
   * from the sound of other games, which isn't wanted here. */
  GB_set_rumble_mode(s_gb, GB_RUMBLE_CARTRIDGE_ONLY);
  GB_set_rumble_callback(s_gb, on_rumble);
  s_rumble = 0;
  GB_set_serial_transfer_bit_start_callback(s_gb, connect_printer);
  s_print_ready = false;

  size_t ram_size;
  uint8_t* ram = cart_ram(&ram_size);
  free(s_ram_shadow);
  s_ram_shadow = ram_size ? malloc(ram_size) : NULL;
  s_ram_shadow_size = s_ram_shadow ? ram_size : 0;
  if (s_ram_shadow) memcpy(s_ram_shadow, ram, ram_size);
  return s_audio && s_audio_out && s_frame_buffer ? 0 : 1;
}

/* ---- Running ---------------------------------------------------------- */

/* SameBoy counts 8 MHz ticks; report 4 MiHz ticks, like binjgb. */
EXPORT(gp_get_ticks) double gp_get_ticks(void) { return (double)(s_ticks8 >> 1); }

/*
 * Runs until |ticks| (4 MiHz units), the end of a video frame, or until the
 * audio buffer is half full, whichever is first (like binjgb's
 * emulator_run_until). Returns event bits.
 */
EXPORT(gp_run_until) uint32_t gp_run_until(double ticks) {
  uint64_t target = (uint64_t)ticks << 1;
  uint32_t events = 0;
  s_new_frame = false;
  while (s_ticks8 < target) {
    s_ticks8 += GB_run(s_gb);
    if (s_new_frame) {
      events |= EVENT_NEW_FRAME;
      break;
    }
    if (s_audio_count >= s_audio_frames / 2) {
      events |= EVENT_AUDIO_BUFFER_FULL;
      break;
    }
    if (s_print_ready) {
      events |= EVENT_PRINT;
      break;
    }
  }
  return events;
}

EXPORT(gp_set_buttons) void gp_set_buttons(uint32_t buttons) {
  GB_set_key_state(s_gb, GB_KEY_RIGHT, buttons & BUTTON_RIGHT);
  GB_set_key_state(s_gb, GB_KEY_LEFT, buttons & BUTTON_LEFT);
  GB_set_key_state(s_gb, GB_KEY_UP, buttons & BUTTON_UP);
  GB_set_key_state(s_gb, GB_KEY_DOWN, buttons & BUTTON_DOWN);
  GB_set_key_state(s_gb, GB_KEY_A, buttons & BUTTON_A);
  GB_set_key_state(s_gb, GB_KEY_B, buttons & BUTTON_B);
  GB_set_key_state(s_gb, GB_KEY_SELECT, buttons & BUTTON_SELECT);
  GB_set_key_state(s_gb, GB_KEY_START, buttons & BUTTON_START);
}

/* ---- Accessories ------------------------------------------------------ */

/*
 * MBC7 cartridges (Kirby Tilt 'n' Tumble, ...): the accelerometer reading in
 * g, as SameBoy's own frontends report it: x is negative when the right
 * side is lowered, y negative when the top is raised toward the player.
 */
EXPORT(gp_set_accelerometer) void gp_set_accelerometer(double x, double y) {
  if (s_gb) GB_set_accelerometer_values(s_gb, x, y);
}

/*
 * Rumble cartridges: how hard the motor is running, from 0 (off) to 1 (on
 * for the whole of the last frame; games vary the strength by pulsing it).
 */
EXPORT(gp_rumble) double gp_rumble(void) { return s_rumble; }

/*
 * Game Boy Camera: the host writes CAMERA_WIDTH x CAMERA_HEIGHT luminance
 * bytes to gp_camera_image(), then enables it. The cartridge's gain,
 * exposure, edge enhancement and dithering are applied by SameBoy.
 */
EXPORT(gp_camera_image) uint8_t* gp_camera_image(void) { return s_camera_image; }

/* 1: the sensor sees gp_camera_image(); 0: noise, as with no camera. */
EXPORT(gp_camera_enable) void gp_camera_enable(uint32_t enabled) {
  if (s_gb) GB_set_camera_get_pixel_callback(s_gb, enabled ? camera_pixel : NULL);
}

/*
 * Game Boy Printer: after EVENT_PRINT, returns the printout's height in rows
 * (0 for a paper feed alone) and marks it taken; -1 if there is none. Its
 * pixels are at gp_print_image() and its margins in gp_print_margins().
 */
EXPORT(gp_print_take) int32_t gp_print_take(void) {
  if (!s_print_ready) return -1;
  s_print_ready = false;
  return (int32_t)s_print_rows;
}

EXPORT(gp_print_image) uint32_t* gp_print_image(void) { return s_print; }

/* Lines of paper fed before (high nibble) and after (low nibble) printing. */
EXPORT(gp_print_margins) uint32_t gp_print_margins(void) { return s_print_margins; }

/*
 * RGBA8888, SCREEN_WIDTH x SCREEN_HEIGHT: the frame being drawn, or with
 * frame blending, the last frame blended (once there is one).
 */
EXPORT(gp_frame_buffer) void* gp_frame_buffer(void) {
  return s_blending && s_have_previous ? s_blended : s_frame_buffer;
}

/* Turns frame blending on or off (see s_blending). Returns 0 on success. */
EXPORT(gp_set_frame_blending) int gp_set_frame_blending(int enabled) {
  if (enabled && !s_blend_table) {
    size_t frame_size = SCREEN_WIDTH * SCREEN_HEIGHT * sizeof(uint32_t);
    s_previous = malloc(frame_size);
    s_blended = malloc(frame_size);
    s_blend_table = malloc(256 * 256);
    if (!s_previous || !s_blended || !s_blend_table) {
      free(s_previous), free(s_blended), free(s_blend_table);
      s_previous = s_blended = NULL;
      s_blend_table = NULL;
      return 1;
    }
    double linear[256];
    for (int i = 0; i < 256; ++i) linear[i] = pow(i / 255.0, BLEND_GAMMA);
    for (int a = 0; a < 256; ++a) {
      for (int b = 0; b < 256; ++b) {
        double mixed = linear[a] * (2.0 / 3.0) + linear[b] * (1.0 / 3.0);
        s_blend_table[a << 8 | b] = (uint8_t)(pow(mixed, 1 / BLEND_GAMMA) * 255 + 0.5);
      }
    }
  }
  s_blending = enabled != 0;
  s_have_previous = false;
  return 0;
}

/*
 * Sets the colours of original Game Boy games, for this game and later ones:
 * 12 0xRRGGBB colours, as s_palette. Game Boy Color games ignore them.
 */
EXPORT(gp_set_palette) void gp_set_palette(const uint32_t* colors) {
  memcpy(s_palette, colors, sizeof(s_palette));
  apply_palette();
}

/* Interleaved stereo float32 output buffer filled by gp_audio_take. */
EXPORT(gp_audio_out) float* gp_audio_out(void) { return s_audio_out; }

/*
 * SameBoy leaves headroom for four channels at full volume, which makes it
 * about half as loud as binjgb. 1.5x puts it between binjgb and mGBA, and
 * four full-volume channels still fit within ±1 (clamped just in case).
 */
#define OUTPUT_GAIN (1.5f / 32768.0f)

/* Moves the audio generated since the last call to gp_audio_out() as
 * float32 (full scale = ±1). Returns the number of frames. */
EXPORT(gp_audio_take) uint32_t gp_audio_take(void) {
  uint32_t frames = s_audio_count;
  for (uint32_t i = 0; i < frames * CHANNELS; ++i) {
    float sample = (float)s_audio[i] * OUTPUT_GAIN;
    s_audio_out[i] = sample > 1.0f ? 1.0f : sample < -1.0f ? -1.0f : sample;
  }
  s_audio_count = 0;
  return frames;
}

/* ---- Battery saves ---------------------------------------------------- */

/* SameBoy keeps no dirty flag for cartridge RAM: compare with a copy. */
EXPORT(gp_ext_ram_was_updated) uint32_t gp_ext_ram_was_updated(void) {
  size_t size;
  uint8_t* ram = cart_ram(&size);
  if (!s_ram_shadow || size != s_ram_shadow_size || !memcmp(ram, s_ram_shadow, size)) return 0;
  memcpy(s_ram_shadow, ram, size);
  return 1;
}

/* Battery RAM plus, for MBC3 and other clock carts, the common 48-byte
 * (VBA-M style) RTC footer. */
EXPORT(gp_ext_ram_size) size_t gp_ext_ram_size(void) {
  int size = GB_save_battery_size(s_gb);
  return size > 0 ? (size_t)size : 0;
}

EXPORT(gp_ext_ram_write) int gp_ext_ram_write(void* dst, size_t size) {
  return GB_save_battery_to_buffer(s_gb, dst, size) ? 1 : 0; /* 0 or an errno. */
}

/* Accepts short saves and saves with or without an RTC footer. */
EXPORT(gp_ext_ram_read) int gp_ext_ram_read(void* src, size_t size) {
  GB_load_battery_from_buffer(s_gb, src, size);
  return 0;
}

/* ---- Save states ------------------------------------------------------ */
/* SameBoy's states (BESS-compatible) already include cartridge RAM. */

EXPORT(gp_state_size) size_t gp_state_size(void) { return GB_get_save_state_size(s_gb); }

EXPORT(gp_state_write) int gp_state_write(void* dst, size_t size) {
  if (size != GB_get_save_state_size(s_gb)) return 1;
  GB_save_state_to_buffer(s_gb, dst);
  return 0;
}

EXPORT(gp_state_read) int gp_state_read(void* src, size_t size) {
  if (GB_load_state_from_buffer(s_gb, src, size)) return 1;
  s_have_previous = false;
  /* A loaded state leaves the DMG colours unset (black): rebuild them. */
  GB_set_rgb_encode_callback(s_gb, rgb_encode);
  apply_palette();
  return 0;
}
