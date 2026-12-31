// The part NSIS talks to. Everything here also runs in a silent update, only without the window.
#include <windows.h>
#include <tlhelp32.h>
#include <shellapi.h>
#include "unpack.h"
#include "window.h"

HINSTANCE g_self;
struct stack_t { stack_t *next; wchar_t text[1]; };
struct extra_t { void *flags; int(__stdcall *run)(int, HWND); void(__stdcall *path)(wchar_t *); int(__stdcall *callback)(HMODULE, UINT_PTR(__cdecl *)(int)); };
static int g_len; static stack_t **g_top;
static UINT_PTR __cdecl onNsis(int what) { if (what == 1 /* unload */) WindowClose(); return 0; }
static void enter(int len, stack_t **top, extra_t *x) { g_len = len; g_top = top; x->callback(g_self, onNsis); }
static void pop(wchar_t *to, int n) { *to = 0; if (!*g_top) return; stack_t *t = *g_top; lstrcpynW(to, t->text, n); *g_top = t->next; GlobalFree(t); }
static void push(const wchar_t *s) { stack_t *t = (stack_t *)GlobalAlloc(GPTR, sizeof(stack_t) + g_len * sizeof(wchar_t)); lstrcpynW(t->text, s, g_len); t->next = *g_top; *g_top = t; }
#define EXPORT(f) extern "C" __declspec(dllexport) void __cdecl f(HWND, int len, wchar_t *, stack_t **top, extra_t *x)

BOOL WINAPI DllMain(HINSTANCE h, DWORD, void *) { g_self = h; return TRUE; }

// ---- the app itself, while it is open
template <class F> static int eachProcess(const wchar_t *dir, F f) {
    int n = 0, len = lstrlenW(dir); if (len < 4) return 0;
    HANDLE s = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0); PROCESSENTRY32W e; e.dwSize = sizeof e;
    if (s == INVALID_HANDLE_VALUE) return 0;
    for (BOOL ok = Process32FirstW(s, &e); ok; ok = Process32NextW(s, &e)) {
        if (e.th32ProcessID == GetCurrentProcessId()) continue;
        HANDLE p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | SYNCHRONIZE, FALSE, e.th32ProcessID); if (!p) continue;
        wchar_t path[1024]; DWORD m = 1024;
        if (QueryFullProcessImageNameW(p, 0, path, &m) && (int)m > len && path[len] == '\\' && CompareStringOrdinal(path, len, dir, len, TRUE) == CSTR_EQUAL && WaitForSingleObject(p, 0) == WAIT_TIMEOUT) { n++; f(e.th32ProcessID); }
        CloseHandle(p);
    }
    CloseHandle(s); return n;
}
static int running(const wchar_t *dir) { return eachProcess(dir, [](DWORD) {}); }
static bool waitClosed(const wchar_t *dir, DWORD ms) { for (DWORD t = GetTickCount(); running(dir);) { if (GetTickCount() - t > ms) return false; Sleep(100); } return true; }
static BOOL CALLBACK askClose(HWND h, LPARAM id) { DWORD p; GetWindowThreadProcessId(h, &p); if (p == (DWORD)id && IsWindowVisible(h)) PostMessageW(h, WM_CLOSE, 0, 0); return TRUE; }
static bool closeApp(const wchar_t *dir, DWORD patience) {      // politely first, so it can save
    if (!running(dir)) return true;
    if (patience) { eachProcess(dir, [](DWORD id) { EnumWindows(askClose, id); }); if (waitClosed(dir, patience)) return true; }
    for (int i = 0; i < 3; i++) {
        eachProcess(dir, [](DWORD id) { HANDLE p = OpenProcess(PROCESS_TERMINATE, FALSE, id); if (p) { TerminateProcess(p, 0); CloseHandle(p); } });
        if (waitClosed(dir, 1500)) return true;
    }
    return false;
}

// ---- folders
static void removeTree(const wchar_t *dir) {
    wchar_t p[2048]; wsprintfW(p, L"%s\\*", dir); WIN32_FIND_DATAW f; HANDLE h = FindFirstFileW(p, &f);
    if (h != INVALID_HANDLE_VALUE) {
        do {
            if (!lstrcmpW(f.cFileName, L".") || !lstrcmpW(f.cFileName, L"..") || lstrlenW(dir) + lstrlenW(f.cFileName) > 1000) continue;
            wsprintfW(p, L"%s\\%s", dir, f.cFileName);
            if (f.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) { if (f.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) RemoveDirectoryW(p); else removeTree(p); }
            else { if (f.dwFileAttributes & FILE_ATTRIBUTE_READONLY) SetFileAttributesW(p, FILE_ATTRIBUTE_NORMAL); DeleteFileW(p); }
        } while (FindNextFileW(h, &f));
        FindClose(h);
    }
    RemoveDirectoryW(dir);
}
static bool exists(const wchar_t *p) { return GetFileAttributesW(p) != INVALID_FILE_ATTRIBUTES; }
static bool moveTo(const wchar_t *a, const wchar_t *b, int tries) {       // antivirus may hold a new file for a moment
    for (int i = 0;; i++) { if (MoveFileExW(a, b, 0)) return true; if (i >= tries) return false; Sleep(150); }
}
// When something holds the folder itself (an open terminal, say), move what is in it instead.
static bool moveInside(const wchar_t *a, const wchar_t *b, int tries) {
    CreateDirectoryW(b, 0); wchar_t p[1200], from[1200], to[1200]; wsprintfW(p, L"%s\\*", a); bool ok = true;
    static wchar_t names[512][128]; int n = 0; WIN32_FIND_DATAW f; HANDLE h = FindFirstFileW(p, &f);
    if (h == INVALID_HANDLE_VALUE) return true;
    do { if (lstrcmpW(f.cFileName, L".") && lstrcmpW(f.cFileName, L"..")) { if (n == 512 || lstrlenW(f.cFileName) > 127) { ok = false; break; } lstrcpyW(names[n++], f.cFileName); } } while (FindNextFileW(h, &f));
    FindClose(h); if (!ok) return false;
    int i = 0;
    for (; i < n; i++) { wsprintfW(from, L"%s\\%s", a, names[i]); wsprintfW(to, L"%s\\%s", b, names[i]); if (!moveTo(from, to, tries)) { ok = false; break; } }
    if (!ok) while (i-- > 0) { wsprintfW(from, L"%s\\%s", b, names[i]); wsprintfW(to, L"%s\\%s", a, names[i]); moveTo(from, to, 20); }
    return ok;
}
// A held folder can stay held for minutes, so don't wait long for it. One that is already there can't be replaced, only filled.
static bool move(const wchar_t *a, const wchar_t *b, int tries) { return (!(exists(b) && !RemoveDirectoryW(b)) && moveTo(a, b, 2)) || moveInside(a, b, tries); }

static bool isEmpty(const wchar_t *dir) {
    wchar_t p[1200]; wsprintfW(p, L"%s\\*", dir); WIN32_FIND_DATAW f; HANDLE h = FindFirstFileW(p, &f); if (h == INVALID_HANDLE_VALUE) return true;
    bool none = true; do { if (lstrcmpW(f.cFileName, L".") && lstrcmpW(f.cFileName, L"..")) none = false; } while (none && FindNextFileW(h, &f));
    FindClose(h); return none;
}
// The new version goes in, or the old one stays. While <folder>.swap exists, .old may hold the only whole version, so it is never deleted.
// The file says how far it got: 1 the old version is stepping aside, 2 the new one is going in.
static void mark(const wchar_t *dir, wchar_t *m) { wsprintfW(m, L"%s.swap", dir); }
static bool step(const wchar_t *m, char n) {
    HANDLE h = CreateFileW(m, GENERIC_WRITE, 0, 0, OPEN_ALWAYS, FILE_FLAG_WRITE_THROUGH, 0); if (h == INVALID_HANDLE_VALUE) return false;
    DWORD put = 0; BOOL ok = WriteFile(h, &n, 1, &put, 0); CloseHandle(h); return ok && put == 1;
}
static bool restore(const wchar_t *dir, const wchar_t *old, const wchar_t *m, int tries) {
    char n = 0; DWORD got = 0; HANDLE h = CreateFileW(m, GENERIC_READ, FILE_SHARE_READ, 0, OPEN_EXISTING, 0, 0); if (h != INVALID_HANDLE_VALUE) { ReadFile(h, &n, 1, &got, 0); CloseHandle(h); }
    if (!isEmpty(old)) { if (n == '2') removeTree(dir); if (!move(old, dir, tries)) return false; }
    RemoveDirectoryW(old); DeleteFileW(m); return true;
}
static bool swap(const wchar_t *dir, const wchar_t *fresh, const wchar_t *old) {
    bool had = exists(dir); wchar_t m[1100]; mark(dir, m);
    if (had && RemoveDirectoryW(dir)) had = false;                       // only an empty folder
    if (!had) return move(fresh, dir, 40);
    if (!isEmpty(old) || !step(m, '1')) return false;                    // .old is still being let go of from last time
    if (move(dir, old, 12) && step(m, '2') && move(fresh, dir, 40)) { DeleteFileW(m); return true; }
    restore(dir, old, m, 40); return false;
}
// First thing in every try: when the last one stopped in the middle, put the old version back.
static bool settle(const wchar_t *dir, const wchar_t *fresh, const wchar_t *old) {
    wchar_t m[1100]; mark(dir, m); if (exists(m) && !restore(dir, old, m, 12)) return false;
    removeTree(old); removeTree(fresh); return true;
}
static void names(const wchar_t *dir, wchar_t *fresh, wchar_t *old) { wsprintfW(fresh, L"%s.new", dir); wsprintfW(old, L"%s.old", dir); }

static unsigned long long shortBy(const wchar_t *dir, unsigned long long need, wchar_t *drive) {   // MB, 0 when it fits
    wchar_t p[1200]; lstrcpynW(p, dir, 1200); ULARGE_INTEGER free;
    while (!exists(p)) { wchar_t *c = p + lstrlenW(p); while (c > p && *c != '\\') c--; if (c - p < 3) { p[3] = 0; break; } *c = 0; }
    *drive = dir[0] >= 'a' ? dir[0] - 32 : dir[0];
    if (!GetDiskFreeSpaceExW(p, &free, 0, 0) || free.QuadPart >= need) return 0;
    return (need - free.QuadPart) / 1000000 + 1;
}

// ---- what the script calls
// Open <folder with the brand> <update 1/0>. Says 1 when the window can be used.
EXPORT(Open) { enter(len, top, x); static wchar_t dir[1024]; wchar_t u[8]; pop(dir, 1024); pop(u, 8); push(WindowOpen(dir, u[0] == '1') ? L"1" : L"0"); }

// Install <folder> <setup file> <started by the updater 1/0>
// Leaves the new version in its folder and says: ready, cancel, failed, or other (use the ordinary way).
EXPORT(Install) {
    enter(len, top, x); static wchar_t dir[1024], setup[1024], fresh[1100], old[1100]; wchar_t up[8]; pop(dir, 1024); pop(setup, 1024); pop(up, 8); names(dir, fresh, old);
    const bool window = WindowIsOpen(); static Work w; memset(&w, 0, sizeof w); w.totalKb = 1;
    if (window && running(dir) && WindowAsk(S_ASK_CLOSE) != A_MAIN) return push(L"cancel");
    const wchar_t *say = 0;
    while (!say) {
        w.cancel = 0; WindowShow(S_WORK, &w); Screen why = S_FAILED;
        if (!settle(dir, fresh, old)) { if (!window || WindowAsk(why) != A_MAIN) say = L"failed"; continue; }
        Package p; Result r = PackageOpen(setup, &p);
        if (r != R_OK) { say = L"other"; break; }
        // The new version, the copy of this file that makes the next update small, and a little to spare.
        wchar_t drive; unsigned long long miss = shortBy(dir, p.unpacked + p.fileSize + 64000000, &drive); WindowDrive(drive, miss);
        r = miss ? R_FULL : PackageUnpack(&p, fresh, &w);
        if (r == R_FULL && !miss) { miss = shortBy(dir, p.unpacked + p.fileSize + 64000000, &drive); WindowDrive(drive, miss ? miss : 100); }
        PackageClose(&p);
        if (r == R_OK && w.cancel) r = R_CANCEL;
        if (r == R_OK) {
            WindowNoCancel();
            // The updater starts us while the app is still closing. Give it time to save.
            bool shut = up[0] == '1' ? waitClosed(dir, 15000) || closeApp(dir, 0) : closeApp(dir, window ? 10000 : 0);
            if (!shut) why = S_STUCK; else if (swap(dir, fresh, old)) { say = L"ready"; break; }
        }
        removeTree(fresh);
        if (r == R_CANCEL) { say = L"cancel"; break; }
        if (r == R_UNSUPPORTED) { say = L"other"; break; }
        if (r == R_FULL) why = S_FULL;
        if (!window || WindowAsk(why) != A_MAIN) say = L"failed";
    }
    push(say);
}
// CloseApp <folder> <started by the updater 1/0>: for the ordinary way and for removing. Says 1 or 0.
EXPORT(CloseApp) { enter(len, top, x); wchar_t dir[1024], up[8]; pop(dir, 1024); pop(up, 8); if (up[0] == '1') waitClosed(dir, 15000); push(closeApp(dir, up[0] == '1' ? 0 : 5000) ? L"1" : L"0"); }

static BOOL CALLBACK findWindow(HWND h, LPARAM l) {
    if (!IsWindowVisible(h) || GetWindow(h, GW_OWNER)) return TRUE;
    RECT r; GetWindowRect(h, &r); if (r.right - r.left < 50 || r.bottom - r.top < 50) return TRUE;
    DWORD id; GetWindowThreadProcessId(h, &id); DWORD *want = (DWORD *)l; for (int i = 1; i <= (int)want[0]; i++) if (want[i] == id) { want[63] = 1; return FALSE; }
    return TRUE;
}
// Opened <folder>: keep our window until the app shows its own.
EXPORT(Opened) {
    enter(len, top, x); wchar_t dir[1024]; pop(dir, 1024); if (!WindowIsOpen()) return;
    for (DWORD t = GetTickCount(); GetTickCount() - t < 12000; Sleep(30)) {
        static DWORD ids[64]; memset(ids, 0, sizeof ids); eachProcess(dir, [](DWORD id) { if (ids[0] < 60) ids[++ids[0]] = id; });
        if (ids[0]) EnumWindows(findWindow, (LPARAM)ids);
        if (ids[63]) break;
    }
}
EXPORT(Opening) { enter(len, top, x); AllowSetForegroundWindow(ASFW_ANY); WindowShow(S_OPENING); }
// Fail: when the ordinary way didn't work either.
EXPORT(Fail) { enter(len, top, x); if (WindowIsOpen()) WindowAsk(S_FAILED); }
// Clean <folder>: the version before, now that nobody is waiting.
EXPORT(Clean) { enter(len, top, x); wchar_t dir[1024], fresh[1100], old[1100]; pop(dir, 1024); names(dir, fresh, old); for (int i = 0; i < 8 && exists(old); i++) { if (i) Sleep(250); removeTree(old); } removeTree(fresh); }
EXPORT(Close) { enter(len, top, x); WindowClose(); }
// Remove: asks. Says yes or no.
EXPORT(Remove) { enter(len, top, x); push(!WindowIsOpen() || WindowAsk(S_ASK_REMOVE) == A_MAIN ? L"yes" : L"no"); }
EXPORT(Removing) { enter(len, top, x); WindowShow(S_REMOVING); }
EXPORT(Removed) { enter(len, top, x); wchar_t ok[8]; pop(ok, 8); if (WindowIsOpen()) WindowAsk(ok[0] == '1' ? S_REMOVED : S_REMOVE_FAILED); }
// Front <window title>: brings a setup that is already open to the front. Says 1 when there was one.
EXPORT(Front) { enter(len, top, x); HWND h = FindWindowW(L"AppSetupWindow", 0); if (h) { ShowWindow(h, SW_RESTORE); SetForegroundWindow(h); } push(h ? L"1" : L"0"); }
