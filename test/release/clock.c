/*
 * Moves the date a program sees by CLOCK_MOVE seconds (test/release/clock.sh).
 *
 *   cc -shared -fPIC -O2 -o clock.so clock.c -ldl
 *   CLOCK_MOVE=86400 LD_PRELOAD=./clock.so date
 *
 * Only the calendar clock: how long things take is measured on the other
 * clocks, which stay. (libfaketime was tried first: under it PostgreSQL's own
 * timeouts, lock_timeout among them, never fire.)
 */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdlib.h>
#include <sys/time.h>
#include <time.h>

static long long moved_by;
static int (*real_clock)(clockid_t, struct timespec *);

__attribute__((constructor)) static void start(void) {
  const char *by = getenv("CLOCK_MOVE");
  moved_by = by ? atoll(by) : 0;
  real_clock = dlsym(RTLD_NEXT, "clock_gettime");
}

int clock_gettime(clockid_t id, struct timespec *ts) {
  if (!real_clock) real_clock = dlsym(RTLD_NEXT, "clock_gettime");
  int r = real_clock(id, ts);
  if (!r && (id == CLOCK_REALTIME || id == CLOCK_REALTIME_COARSE)) ts->tv_sec += moved_by;
  return r;
}

int gettimeofday(struct timeval *restrict tv, void *restrict tz) {
  (void)tz;
  struct timespec ts;
  int r = clock_gettime(CLOCK_REALTIME, &ts);
  tv->tv_sec = ts.tv_sec;
  tv->tv_usec = ts.tv_nsec / 1000;
  return r;
}

time_t time(time_t *out) {
  struct timespec ts;
  clock_gettime(CLOCK_REALTIME, &ts);
  if (out) *out = ts.tv_sec;
  return ts.tv_sec;
}
