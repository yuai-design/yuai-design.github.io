#include "yuai.h"
#include <stdio.h>

// The caller supplies the bytes of a compiled bundle.
int drive(const uint8_t *bytes, size_t length) {
    char *initial = NULL;
    YuaiVmHandle *vm = yuai_vm_init(bytes, length, NULL, &initial);
    if (!vm) return 1;
    if (initial) {
        puts(initial);
        yuai_string_free(initial);
    }
    char event[8192];
    while (fgets(event, sizeof event, stdin)) {
        char *batch = yuai_vm_dispatch(vm, event);
        if (!batch) break;
        puts(batch);
        yuai_string_free(batch);
    }
    size_t len = 0;
    uint8_t *snapshot = yuai_vm_snapshot(vm, &len);
    int failed = snapshot == NULL;
    if (snapshot) yuai_bytes_free(snapshot, len);
    yuai_vm_free(vm);
    return failed;
}
