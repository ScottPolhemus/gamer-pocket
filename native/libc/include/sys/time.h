#ifndef GP_SYS_TIME_H_
#define GP_SYS_TIME_H_
#include <time.h>
struct timeval {
  time_t tv_sec;
  long tv_usec;
};
int gettimeofday(struct timeval* tv, void* tz);
#endif
