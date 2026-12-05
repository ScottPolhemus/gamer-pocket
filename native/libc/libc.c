/*
 * Minimal freestanding libc for building the emulator cores (binjgb, mGBA,
 * SameBoy)
 * to wasm32 with plain clang (no Emscripten / WASI sysroot). Only what the
 * cores need; the linker drops whatever a core doesn't use.
 *
 * The allocator is a simple address-ordered first-fit free list with
 * coalescing. The cores make a handful of large, long-lived allocations
 * (emulator state, ROM, audio/state buffers), so this is more than adequate.
 */
#include <errno.h>
#include <stdarg.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <math.h>
#include <time.h>

#define WASM_PAGE_SIZE 65536u
#define ALIGNMENT 16u
#define ALIGN_UP(x, a) (((x) + ((a) - 1)) & ~((size_t)(a) - 1))

extern unsigned char __heap_base;

typedef struct Block {
  size_t size; /* Size of the payload in bytes (excluding header). */
  struct Block* next; /* Next free block (only valid while free). */
  size_t pad[2]; /* Keep payload 16-byte aligned. */
} Block;

#define HEADER_SIZE sizeof(Block)

static uintptr_t s_heap_end; /* One past the last byte handed out by sbrk. */
static Block* s_free_list;

static void* grow(size_t bytes) {
  if (s_heap_end == 0) {
    s_heap_end = ALIGN_UP((uintptr_t)&__heap_base, ALIGNMENT);
  }
  uintptr_t start = s_heap_end;
  uintptr_t end = start + bytes;
  uintptr_t capacity = __builtin_wasm_memory_size(0) * WASM_PAGE_SIZE;
  if (end > capacity) {
    size_t pages = (end - capacity + WASM_PAGE_SIZE - 1) / WASM_PAGE_SIZE;
    if (__builtin_wasm_memory_grow(0, pages) == (size_t)-1) {
      return NULL;
    }
  }
  s_heap_end = end;
  return (void*)start;
}

static void insert_free(Block* block) {
  Block** link = &s_free_list;
  while (*link && *link < block) {
    link = &(*link)->next;
  }
  block->next = *link;
  *link = block;

  /* Coalesce with the following block. */
  if (block->next &&
      (unsigned char*)block + HEADER_SIZE + block->size ==
          (unsigned char*)block->next) {
    block->size += HEADER_SIZE + block->next->size;
    block->next = block->next->next;
  }
  /* Coalesce with the preceding block. */
  if (link != &s_free_list) {
    Block* prev = (Block*)((unsigned char*)link - offsetof(Block, next));
    if ((unsigned char*)prev + HEADER_SIZE + prev->size ==
        (unsigned char*)block) {
      prev->size += HEADER_SIZE + block->size;
      prev->next = block->next;
    }
  }
}

void* malloc(size_t size) {
  if (size == 0) size = 1;
  size = ALIGN_UP(size, ALIGNMENT);

  for (Block** link = &s_free_list; *link; link = &(*link)->next) {
    Block* block = *link;
    if (block->size >= size) {
      if (block->size >= size + HEADER_SIZE + ALIGNMENT) {
        /* Split: the remainder stays in the free list. */
        Block* rest = (Block*)((unsigned char*)block + HEADER_SIZE + size);
        rest->size = block->size - size - HEADER_SIZE;
        rest->next = block->next;
        block->size = size;
        *link = rest;
      } else {
        *link = block->next;
      }
      return (unsigned char*)block + HEADER_SIZE;
    }
  }

  Block* block = grow(HEADER_SIZE + size);
  if (!block) return NULL;
  block->size = size;
  return (unsigned char*)block + HEADER_SIZE;
}

void free(void* ptr) {
  if (!ptr) return;
  insert_free((Block*)((unsigned char*)ptr - HEADER_SIZE));
}

void* calloc(size_t count, size_t size) {
  size_t total = count * size;
  if (size && total / size != count) return NULL;
  void* p = malloc(total);
  if (p) memset(p, 0, total);
  return p;
}

void* realloc(void* ptr, size_t size) {
  if (!ptr) return malloc(size);
  if (size == 0) {
    free(ptr);
    return NULL;
  }
  Block* block = (Block*)((unsigned char*)ptr - HEADER_SIZE);
  if (block->size >= size) return ptr;
  void* p = malloc(size);
  if (!p) return NULL;
  memcpy(p, ptr, block->size);
  free(ptr);
  return p;
}

_Noreturn void abort(void) { __builtin_trap(); }

/* With -mbulk-memory these builtins lower to memory.copy / memory.fill. */
void* memcpy(void* restrict dst, const void* restrict src, size_t n) {
  __builtin_memcpy(dst, src, n);
  return dst;
}

void* memmove(void* dst, const void* src, size_t n) {
  __builtin_memmove(dst, src, n);
  return dst;
}

void* memset(void* dst, int c, size_t n) {
  __builtin_memset(dst, c, n);
  return dst;
}

int memcmp(const void* a, const void* b, size_t n) {
  const unsigned char* x = a;
  const unsigned char* y = b;
  for (size_t i = 0; i < n; ++i) {
    if (x[i] != y[i]) return x[i] - y[i];
  }
  return 0;
}

void* memchr(const void* s, int c, size_t n) {
  const unsigned char* p = s;
  for (size_t i = 0; i < n; ++i) {
    if (p[i] == (unsigned char)c) return (void*)(p + i);
  }
  return NULL;
}

size_t strlen(const char* s) {
  const char* p = s;
  while (*p) ++p;
  return (size_t)(p - s);
}

char* strrchr(const char* s, int c) {
  const char* last = NULL;
  do {
    if (*s == (char)c) last = s;
  } while (*s++);
  return (char*)last;
}

char* strchr(const char* s, int c) {
  for (;; ++s) {
    if (*s == (char)c) return (char*)s;
    if (!*s) return NULL;
  }
}

int strncmp(const char* a, const char* b, size_t n) {
  for (; n; --n, ++a, ++b) {
    unsigned char x = (unsigned char)*a, y = (unsigned char)*b;
    if (x != y || !x) return x - y;
  }
  return 0;
}

int strcmp(const char* a, const char* b) { return strncmp(a, b, SIZE_MAX); }

static int to_lower(int c) { return c >= 'A' && c <= 'Z' ? c + ('a' - 'A') : c; }

int strncasecmp(const char* a, const char* b, size_t n) {
  for (; n; --n, ++a, ++b) {
    int x = to_lower((unsigned char)*a), y = to_lower((unsigned char)*b);
    if (x != y || !x) return x - y;
  }
  return 0;
}

int strcasecmp(const char* a, const char* b) { return strncasecmp(a, b, SIZE_MAX); }

static unsigned long long parse_unsigned(const char* s, char** end, int base, int* negative) {
  const char* p = s;
  while (*p == ' ' || (*p >= '\t' && *p <= '\r')) ++p;
  *negative = 0;
  if (*p == '-' || *p == '+') *negative = *p++ == '-';
  if ((base == 0 || base == 16) && p[0] == '0' && (p[1] == 'x' || p[1] == 'X')) {
    p += 2;
    base = 16;
  } else if (base == 0) {
    base = *p == '0' ? 8 : 10;
  }
  const char* digits = p;
  unsigned long long value = 0;
  for (;; ++p) {
    int c = to_lower((unsigned char)*p), digit;
    if (c >= '0' && c <= '9') digit = c - '0';
    else if (c >= 'a' && c <= 'z') digit = c - 'a' + 10;
    else break;
    if (digit >= base) break;
    value = value * (unsigned)base + (unsigned)digit;
  }
  if (end) *end = (char*)(p == digits ? s : p);
  return value;
}

unsigned long long strtoull(const char* s, char** end, int base) {
  int negative;
  unsigned long long value = parse_unsigned(s, end, base, &negative);
  return negative ? -value : value;
}

unsigned long strtoul(const char* s, char** end, int base) {
  return (unsigned long)strtoull(s, end, base);
}

long long strtoll(const char* s, char** end, int base) { return (long long)strtoull(s, end, base); }
long strtol(const char* s, char** end, int base) { return (long)strtoull(s, end, base); }

/*
 * sin/cos, accurate to ~1e-15 after range reduction. mGBA uses them only to
 * build its resampler's windowed-sinc tables at startup.
 */
static double sin_poly(double x) { /* |x| <= pi/4 */
  double x2 = x * x;
  return x * (1 + x2 * (-1.0 / 6 + x2 * (1.0 / 120 + x2 * (-1.0 / 5040 + x2 * (1.0 / 362880 +
         x2 * (-1.0 / 39916800 + x2 * (1.0 / 6227020800.0)))))));
}

static double cos_poly(double x) { /* |x| <= pi/4 */
  double x2 = x * x;
  return 1 + x2 * (-1.0 / 2 + x2 * (1.0 / 24 + x2 * (-1.0 / 720 + x2 * (1.0 / 40320 +
         x2 * (-1.0 / 3628800 + x2 * (1.0 / 479001600 + x2 * (-1.0 / 87178291200.0)))))));
}

/* Returns sin(x) for quadrant 0, cos(x) for quadrant 1. */
static double sincos_quadrant(double x, int shift) {
  double k = __builtin_nearbyint(x * (2 / M_PI));
  double r = x - k * (M_PI / 2);
  int quadrant = ((int)(long long)k + shift) & 3;
  switch (quadrant) {
    case 0: return sin_poly(r);
    case 1: return cos_poly(r);
    case 2: return -sin_poly(r);
    default: return -cos_poly(r);
  }
}

double sin(double x) { return sincos_quadrant(x, 0); }
double cos(double x) { return sincos_quadrant(x, 1); }

/*
 * exp/log/pow, accurate to ~1e-15: SameBoy uses pow() for its audio filter
 * coefficients and Game Boy Color colour correction, computed at setup and
 * on palette writes, not per sample or pixel.
 */
#define LN2 0.69314718055994530942

/* 2^k for -1022 <= k <= 1023, built from its bits. */
static double pow2(int k) {
  union { uint64_t bits; double value; } u = {(uint64_t)(k + 1023) << 52};
  return u.value;
}

double exp(double x) {
  if (x > 709) return INFINITY;
  if (x < -745) return 0;
  double k = __builtin_nearbyint(x / LN2);
  /* ln 2 split in two (as in fdlibm) so k * LN2_HI is exact. */
  double r = (x - k * 6.93147180369123816490e-01) - k * 1.90821492927058770002e-10;
  double term = 1, sum = 1;
  for (int i = 1; i < 18; ++i) {
    term *= r / i;
    sum += term;
  }
  int e = (int)k; /* -1075 <= e <= 1023 */
  return e < -1022 ? sum * pow2(e + 1022) * pow2(-1022) : sum * pow2(e);
}

double log(double x) {
  if (x < 0 || isnan(x)) return NAN;
  if (x == 0) return -INFINITY;
  if (isinf(x)) return x;
  int k = 0;
  if (x < 0x1p-1022) { /* Subnormal: scale into the normal range. */
    x *= 0x1p54;
    k = -54;
  }
  union { double value; uint64_t bits; } u = {x};
  k += (int)((u.bits >> 52) & 0x7ff) - 1022;
  u.bits = (u.bits & 0x800fffffffffffffull) | 0x3fe0000000000000ull;
  double m = u.value; /* x = m * 2^k, 0.5 <= m < 1 */
  if (m < 0.70710678118654752440) {
    m *= 2;
    k--;
  }
  /* log(m) = 2 atanh(y), |y| <= 0.172 */
  double y = (m - 1) / (m + 1), y2 = y * y, term = y, sum = 0;
  for (int i = 1; i < 40; i += 2) {
    sum += term / i;
    term *= y2;
  }
  return 2 * sum + k * LN2;
}

double pow(double x, double y) {
  if (y == 0) return 1;
  if (isnan(x) || isnan(y)) return NAN;
  if (x == 0) return y > 0 ? 0 : INFINITY;
  if (x < 0) {
    /* Only integer powers of negative numbers are real. */
    if (__builtin_trunc(y) != y) return NAN;
    double r = exp(y * log(-x));
    return __builtin_trunc(y * 0.5) != y * 0.5 ? -r : r; /* Odd y. */
  }
  return exp(y * log(x));
}

/* math.h maps round() to __builtin_round, which lowers to this call. */
double(round)(double x) {
  double t = __builtin_trunc(x);
  double d = x - t; /* Exact. */
  if (d >= 0.5) return t + 1;
  if (d <= -0.5) return t - 1;
  return t;
}

/* Likewise fminf (wasm's f32.min differs on NaN): the other operand wins. */
float(fminf)(float a, float b) {
  if (isnan(a)) return b;
  if (isnan(b)) return a;
  return a < b ? a : b;
}

int abs(int x) { return x < 0 ? -x : x; }

static unsigned long s_rand_state = 1;
int rand(void) {
  s_rand_state = s_rand_state * 1103515245u + 12345u;
  return (int)((s_rand_state >> 16) & RAND_MAX);
}
void srand(unsigned seed) { s_rand_state = seed; }

int errno;

/* SameBoy's WorkBoy accessory clock; not emulated, so always the epoch. */
struct tm* localtime(const time_t* t) {
  static struct tm tm;
  (void)t;
  memset(&tm, 0, sizeof tm);
  tm.tm_mday = 1;
  tm.tm_year = 70;
  return &tm;
}

/* SameBoy formats log messages; logging is dropped on wasm. */
int vasprintf(char** out, const char* fmt, va_list args) {
  (void)fmt, (void)args;
  *out = calloc(1, 1);
  return *out ? 0 : -1;
}

/*
 * File access fails: the cores are only given memory buffers. (SameBoy's
 * save-state code keeps a file-backed path alongside its buffer path.)
 */
int fclose(FILE* f) {
  (void)f;
  return -1;
}
int fseek(FILE* f, long offset, int whence) {
  (void)f, (void)offset, (void)whence;
  return -1;
}
long ftell(FILE* f) {
  (void)f;
  return -1;
}
size_t fwrite(const void* ptr, size_t size, size_t count, FILE* f) {
  (void)ptr, (void)size, (void)count, (void)f;
  return 0;
}

/* Only used by binjgb's desktop-only replace_extension(); never called. */
int snprintf(char* buf, size_t size, const char* fmt, ...) {
  (void)fmt;
  if (size) buf[0] = '\0';
  return 0;
}
