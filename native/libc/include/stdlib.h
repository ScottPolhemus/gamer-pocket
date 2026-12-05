#ifndef GP_STDLIB_H_
#define GP_STDLIB_H_
#include <stddef.h>
void* malloc(size_t size);
void* calloc(size_t count, size_t size);
void* realloc(void* ptr, size_t size);
void free(void* ptr);
_Noreturn void abort(void);
long strtol(const char* s, char** end, int base);
unsigned long strtoul(const char* s, char** end, int base);
long long strtoll(const char* s, char** end, int base);
unsigned long long strtoull(const char* s, char** end, int base);
int abs(int x);
#define RAND_MAX 0x7fff
int rand(void);
void srand(unsigned seed);
void qsort(void* base, size_t count, size_t size, int (*cmp)(const void*, const void*));
#define exit(code) abort()
#endif
