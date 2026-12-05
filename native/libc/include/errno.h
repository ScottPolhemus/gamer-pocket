/* Minimal freestanding libc shim. */
#ifndef GP_ERRNO_H_
#define GP_ERRNO_H_
extern int errno;
#define ENOENT 2
#define EIO 5
#define ENOMEM 12
#define EINVAL 22
#endif
