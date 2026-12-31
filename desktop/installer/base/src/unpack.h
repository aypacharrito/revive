#pragma once
#include <windows.h>

// Unpacks the app's own 7z package straight out of the setup file, on every processor core.
enum Result { R_OK, R_CANCEL, R_FULL, R_WRITE, R_DATA, R_UNSUPPORTED };

struct Work {
    volatile LONG cancel;   // set by the window
    volatile LONG doneKb;   // decoded + written
    LONG totalKb;           // twice the unpacked size
    DWORD error;            // Windows error behind R_WRITE, for the log
};

struct Package {
    HANDLE file, map; const BYTE *view; DWORD fileSize, at, size; unsigned long long unpacked; void *db;
};

Result PackageOpen(const wchar_t *setupFile, Package *p);
void PackageClose(Package *p);
Result PackageUnpack(Package *p, const wchar_t *folder, Work *w);
