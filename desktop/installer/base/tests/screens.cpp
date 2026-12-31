// Draws every screen of an app's installer to pictures. usage: screens.exe <brand folder> <out prefix> (AK_DARK, AK_ES, AK_CONTRAST, AK_SCALE)
#include "../src/window.h"
#include <stdio.h>
HINSTANCE g_self;
int wmain(int c, wchar_t **v) {
    g_self = GetModuleHandleW(0); if (c < 3) return 2;
    struct { Screen s; const char *n; bool up; int part; } all[] = { { S_WORK, "installing", false, 62 }, { S_WORK, "updating", true, 30 }, { S_ASK_CLOSE, "ask-close", true, 0 }, { S_OPENING, "opening", false, 100 }, { S_FULL, "full", false, 40 },
        { S_FAILED, "failed", false, 40 }, { S_FAILED, "failed-update", true, 40 }, { S_STUCK, "stuck", true, 0 }, { S_ASK_REMOVE, "remove", false, 0 }, { S_REMOVED, "removed", false, 0 }, { S_REMOVE_FAILED, "remove-failed", false, 0 } };
    for (auto &a : all) {
        if (!WindowOpen(v[1], a.up)) return 1;
        static Work w; w.doneKb = a.part; w.totalKb = 100; w.cancel = 0; WindowDrive('C', 1240); WindowShow(a.s, &w); Sleep(450);
        HWND h = FindWindowW(L"AppSetupWindow", 0); RECT r; GetClientRect(h, &r);
        BITMAPINFO bi = {}; bi.bmiHeader.biSize = sizeof bi.bmiHeader; bi.bmiHeader.biWidth = r.right; bi.bmiHeader.biHeight = -r.bottom; bi.bmiHeader.biPlanes = 1; bi.bmiHeader.biBitCount = 32;
        void *bits; HDC dc = CreateCompatibleDC(0); SelectObject(dc, CreateDIBSection(dc, &bi, DIB_RGB_COLORS, &bits, 0, 0)); SendMessageW(h, WM_PRINTCLIENT, (WPARAM)dc, 0); GdiFlush();
        char p[600]; snprintf(p, 600, "%ls%s.bmp", v[2], a.n); FILE *f = fopen(p, "wb"); DWORD n = r.right * r.bottom * 4; BITMAPFILEHEADER bf = { 0x4D42, 54 + n, 0, 0, 54 };
        fwrite(&bf, 14, 1, f); fwrite(&bi.bmiHeader, 40, 1, f); fwrite(bits, n, 1, f); fclose(f); WindowClose();
    }
    return 0;
}
