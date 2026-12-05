/*
 * Minimal freestanding libc for building binjgb to wasm32 with plain clang
 * (no Emscripten / WASI sysroot). Only what the emulator core needs.
 *
 * The allocator is a simple address-ordered first-fit free list with
 * coalescing. binjgb makes a handful of large, long-lived allocations
 * (emulator state, ROM, audio/state buffers), so this is more than adequate.
 */
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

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

/* Only used by binjgb's desktop-only replace_extension(); never called. */
int snprintf(char* buf, size_t size, const char* fmt, ...) {
  (void)fmt;
  if (size) buf[0] = '\0';
  return 0;
}
