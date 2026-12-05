#ifndef GP_MATH_H_
#define GP_MATH_H_
#define M_PI 3.14159265358979323846
#define INFINITY __builtin_inff()
#define NAN __builtin_nanf("")
#define floor(x) __builtin_floor(x)
#define floorf(x) __builtin_floorf(x)
#define ceil(x) __builtin_ceil(x)
#define ceilf(x) __builtin_ceilf(x)
#define fabs(x) __builtin_fabs(x)
#define fabsf(x) __builtin_fabsf(x)
#define sqrt(x) __builtin_sqrt(x)
#define sqrtf(x) __builtin_sqrtf(x)
#define trunc(x) __builtin_trunc(x)
#define round(x) __builtin_round(x)
#define lround(x) ((long)__builtin_round(x))
#define fmin(a, b) __builtin_fmin(a, b)
#define fmax(a, b) __builtin_fmax(a, b)
#define fminf(a, b) __builtin_fminf(a, b)
#define fmaxf(a, b) __builtin_fmaxf(a, b)
#define isnan(x) __builtin_isnan(x)
#define isinf(x) __builtin_isinf(x)
double sin(double x);
double cos(double x);
float sinf(float x);
float cosf(float x);
double fmod(double x, double y);
double pow(double x, double y);
double exp(double x);
double log(double x);
#endif
