/* Minimal freestanding libc shim. Logging is compiled out on wasm. */
#ifndef GP_STDIO_H_
#define GP_STDIO_H_
#include <stddef.h>
#include <sys/types.h> /* ssize_t, as POSIX stdio provides. */
typedef struct FILE FILE;
#define stderr ((FILE*)0)
#define stdout ((FILE*)0)
#define printf(...) ((void)0)
#define fprintf(...) ((void)0)
#define SEEK_SET 0
#define SEEK_CUR 1
#define SEEK_END 2
/* Declared for binjgb's desktop-only file helpers, which are dead code on
 * wasm and removed by the optimizer; the linker fails if any survive. */
FILE* fopen(const char* path, const char* mode);
int fclose(FILE* f);
int fseek(FILE* f, long offset, int whence);
long ftell(FILE* f);
size_t fread(void* ptr, size_t size, size_t count, FILE* f);
size_t fwrite(const void* ptr, size_t size, size_t count, FILE* f);
#include <stdarg.h>
int snprintf(char* buf, size_t size, const char* fmt, ...);
int vsnprintf(char* buf, size_t size, const char* fmt, va_list args);
/* Formats nothing: log messages are dropped on wasm (see libc.c). */
int vasprintf(char** out, const char* fmt, va_list args);
#define vprintf(...) 0
#define vfprintf(...) 0
#define puts(...) 0
#define fflush(...) 0
#endif
