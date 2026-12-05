#ifndef GP_TIME_H_
#define GP_TIME_H_
#include <stddef.h>
typedef long long time_t;
typedef long clock_t;
struct tm {
  int tm_sec, tm_min, tm_hour, tm_mday, tm_mon, tm_year, tm_wday, tm_yday, tm_isdst;
};
struct timespec {
  time_t tv_sec;
  long tv_nsec;
};
/* Wall-clock time, provided by the host via gp_set_time(). */
time_t time(time_t* out);
struct tm* gmtime_r(const time_t* t, struct tm* out);
struct tm* localtime_r(const time_t* t, struct tm* out);
struct tm* localtime(const time_t* t);
time_t mktime(struct tm* tm);
size_t strftime(char* s, size_t max, const char* fmt, const struct tm* tm);
#endif
