/* Minimal freestanding libc shim for building binjgb to wasm32 with clang. */
#ifndef GP_ASSERT_H_
#define GP_ASSERT_H_
#ifdef NDEBUG
#define assert(x) ((void)0)
#else
#define assert(x) ((x) ? (void)0 : __builtin_trap())
#endif
#endif
