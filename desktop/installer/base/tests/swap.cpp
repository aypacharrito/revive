// Stops the swap at every possible moment, and checks that the next try finds one whole version. usage: swap.exe <empty folder>
#include <windows.h>
#include <setjmp.h>
#include <stdio.h>
static int g_left, g_how; static bool g_whole; static jmp_buf g_cut; static const wchar_t *g_tops[3];
static BOOL testMove(const wchar_t *a, const wchar_t *b, DWORD f) {
    if (!g_whole) for (int i = 0; i < 3; i++) if (!lstrcmpiW(a, g_tops[i])) return FALSE;       // something holds the folder
    if (g_left == 0) { if (g_how == 0) longjmp(g_cut, 1); return FALSE; }                       // 0: power cut, 1: every move fails from here on
    if (g_left > 0) g_left--;
    return MoveFileExW(a, b, f);
}
#define MoveFileExW testMove
#define Sleep(x) ((void)0)
#include "../src/plugin.cpp"
#undef MoveFileExW
static const int N = 6;
static void fill(const wchar_t *dir, char v) {      // names shared by both versions, plus one that only this version has
    CreateDirectoryW(dir, 0); for (int i = 0; i <= N; i++) { wchar_t p[600]; if (i == N) wsprintfW(p, L"%s\\a only%c", dir, v); else wsprintfW(p, L"%s\\f%d", dir, i); HANDLE h = CreateFileW(p, GENERIC_WRITE, 0, 0, CREATE_ALWAYS, 0, 0); DWORD n; WriteFile(h, &v, 1, &n, 0); CloseHandle(h); }
}
static bool whole(const wchar_t *dir, char v) {
    for (int i = 0; i <= N; i++) { wchar_t p[600]; if (i == N) wsprintfW(p, L"%s\\a only%c", dir, v); else wsprintfW(p, L"%s\\f%d", dir, i); HANDLE h = CreateFileW(p, GENERIC_READ, 0, 0, OPEN_EXISTING, 0, 0); char c = 0; DWORD n; if (h == INVALID_HANDLE_VALUE) return false; ReadFile(h, &c, 1, &n, 0); CloseHandle(h); if (c != v) return false; }
    wchar_t p[600]; wsprintfW(p, L"%s\\a only%c", dir, v == '1' ? '2' : '1'); return !exists(p);
}
int wmain(int c, wchar_t **v) {
    if (c < 2) return 2;
    static wchar_t dir[600], fresh[700], old[700]; wsprintfW(dir, L"%s\\app", v[1]); names(dir, fresh, old); g_tops[0] = dir; g_tops[1] = fresh; g_tops[2] = old;
    wchar_t m[1100]; mark(dir, m); int tried = 0, bad = 0, kept = 0, went = 0;
    for (int w = 0; w < 2; w++) for (g_how = 0; g_how < 2; g_how++) for (int cut = 0; cut < 40; cut++) {
        removeTree(dir); removeTree(fresh); removeTree(old); fill(dir, '1'); fill(fresh, '2');
        g_whole = w; g_left = cut; volatile bool ok = false;
        if (!setjmp(g_cut)) { ok = swap(dir, fresh, old); if (!ok) removeTree(fresh); }
        g_left = -1; bool fine = settle(dir, fresh, old); bool one = whole(dir, '1'), two = whole(dir, '2');
        tried++; kept += one; went += two;
        if (!fine || !(one || two) || (ok && !two) || exists(old) || exists(fresh) || exists(m)) { bad++; printf("BAD whole=%d how=%d cut=%d ok=%d fine=%d one=%d two=%d\n", w, g_how, cut, ok, fine, one, two); }
    }
    // Leftovers of an older version, and a try that was switched off while unpacking: the version in use must stay.
    removeTree(dir); fill(dir, '1'); fill(old, '0'); CreateDirectoryW(fresh, 0); settle(dir, fresh, old); tried++; if (!whole(dir, '1') || exists(old)) { bad++; printf("BAD leftovers\n"); }
    removeTree(dir); printf("%d stops, %d kept the old version, %d had the new one, %d bad\n", tried, kept, went, bad);
    return bad || !kept || !went;
}
