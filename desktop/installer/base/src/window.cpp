// One window in the app's own look. Real Windows controls sit under the drawing, so the keyboard
// and screen readers work the way they do everywhere else.
#include "window.h"
#include <commctrl.h>
#include <dwmapi.h>
#include <gdiplus.h>
#include <initguid.h>
#include <oleacc.h>
#include <shobjidl.h>
#include <stdio.h>
#include <math.h>
#include <stdlib.h>
using namespace Gdiplus;

#define W 440
#define H 368
#define LOGO 112
#define LOGO_Y 52
#define TITLE_Y 192
#define TEXT_Y 230
#define BTN_Y 300
#define BTN_H 36
#define ID_MAIN IDOK
#define ID_OTHER IDCANCEL
#define WM_SCREEN (WM_APP + 1)
#define WM_GONE (WM_APP + 2)

struct Look { DWORD page, raised, hover, text, second, accent, accentHover, onAccent; };
struct Shape { GraphicsPath *path; DWORD dark, light; bool fills; };
static struct Brand {
    wchar_t name[64], keep[200], keepRemove[200], save[200]; Look dark, light; Shape shape[8]; int shapes; float box; bool rise; char es;
} B;
static struct {
    HANDLE thread, ready, answered; HWND wnd, main, other, status, bar; bool update, dark, contrast, still, noCancel, keyboard;
    volatile LONG answer, cancelled; Screen screen; Work *work; Work own; double shown; DWORD last; float scale;
    Look look; HFONT title, text, strong; HANDLE fonts[3]; HWND hot; wchar_t drive; unsigned long long needMb;
    Bitmap *quiet, *full; HDC dc; HBITMAP dib, oldDib; BYTE *bits; int w, h; ITaskbarList3 *task; UINT taskMsg; ULONG_PTR gdi; HICON big, small_;
    IAccPropServices *acc; HANDLE lib; HWND focus;
} U;

// ---- the brand file: one "key=value" per line, made by make-brand.mjs
static float num(const char **s) { while (**s == ' ') (*s)++; char *e; float v = (float)strtod(*s, &e); *s = e; return v; }
static GraphicsPath *parsePath(const char *s) {
    GraphicsPath *p = new GraphicsPath(FillModeWinding); PointF at(0, 0);
    while (*s) {
        char c = *s++;
        if (c == 'M') { at.X = num(&s); at.Y = num(&s); p->StartFigure(); }
        else if (c == 'L') { PointF n; n.X = num(&s); n.Y = num(&s); p->AddLine(at, n); at = n; }
        else if (c == 'C') { PointF a, b, n; a.X = num(&s); a.Y = num(&s); b.X = num(&s); b.Y = num(&s); n.X = num(&s); n.Y = num(&s); p->AddBezier(at, a, b, n); at = n; }
        else if (c == 'Z') p->CloseFigure();
    }
    return p;
}
static void setText(wchar_t *to, int n, const char *v) { MultiByteToWideChar(CP_UTF8, 0, v, -1, to, n); }
static bool readBrand(const wchar_t *dir) {
    wchar_t path[MAX_PATH]; wsprintfW(path, L"%s\\brand.txt", dir);
    HANDLE h = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ, 0, OPEN_EXISTING, 0, 0);
    if (h == INVALID_HANDLE_VALUE) return false;
    DWORD n = GetFileSize(h, 0), got = 0; char *t = (char *)malloc(n + 1);
    ReadFile(h, t, n, &got, 0); CloseHandle(h); t[got] = 0;
    B.es = PRIMARYLANGID(GetUserDefaultUILanguage()) == LANG_SPANISH; B.box = 100;
#ifdef AK_TEST
    if (GetEnvironmentVariableW(L"AK_ES", 0, 0)) B.es = 1;
#endif
    for (char *line = strtok(t, "\r\n"); line; line = strtok(0, "\r\n")) {
        char *v = strchr(line, '='); if (!v) continue; *v++ = 0;
        char *key = line;
        if (!strncmp(key, "en.", 3)) { if (B.es) continue; key += 3; } else if (!strncmp(key, "es.", 3)) { if (!B.es) continue; key += 3; }
        if (!strcmp(key, "name")) setText(B.name, 64, v);
        else if (!strcmp(key, "keep")) setText(B.keep, 200, v);
        else if (!strcmp(key, "keepRemove")) setText(B.keepRemove, 200, v);
        else if (!strcmp(key, "save")) setText(B.save, 200, v);
        else if (!strcmp(key, "box")) B.box = (float)atof(v);
        else if (!strcmp(key, "fill")) B.rise = !strcmp(v, "rise");
        else if (!strcmp(key, "dark") || !strcmp(key, "light")) {
            DWORD *c = (DWORD *)(key[0] == 'd' ? &B.dark : &B.light);
            for (int i = 0; i < 8; i++) { c[i] = strtoul(v, &v, 16); }
        } else if (!strcmp(key, "shape") && B.shapes < 8) {
            Shape *s = &B.shape[B.shapes++]; s->dark = strtoul(v, &v, 16); s->light = strtoul(v, &v, 16); s->fills = strtoul(v, &v, 10) != 0; s->path = parsePath(v);
        }
    }
    free(t); return B.name[0] && B.shapes;
}

// ---- words
static void put(wchar_t *out, const wchar_t *t) {       // {app}, {room}, {drive}
    while (*t) {
        if (!wcsncmp(t, L"{app}", 5)) { lstrcpyW(out, B.name); out += lstrlenW(out); t += 5; }
        else if (!wcsncmp(t, L"{room}", 6)) {
            if (U.needMb >= 1000) wsprintfW(out, L"%d%s%d GB", (int)(U.needMb / 1000), B.es ? L"," : L".", (int)(U.needMb % 1000 / 100)); else wsprintfW(out, L"%d MB", (int)U.needMb);
            out += lstrlenW(out); t += 6;
        } else if (!wcsncmp(t, L"{drive}", 7)) { *out++ = U.drive; t += 7; }
        else *out++ = *t++;
    }
    *out = 0;
}
struct Words { const wchar_t *title, *text, *main, *other; };
static Words words(Screen s) {
    bool e = B.es, u = U.update; Words w = { L"", L"", 0, 0 };
    #define T(en, es) (e ? es : en)
    switch (s) {
    case S_ASK_CLOSE: w.title = T(L"{app} is open", L"{app} está abierto"); w.text = B.save[0] ? B.save : T(L"Save what you're doing. {app} closes, updates and opens again.", L"Guarda lo que estás haciendo. {app} se cierra, se actualiza y se vuelve a abrir.");
        w.main = T(L"Close and update", L"Cerrar y actualizar"); w.other = T(L"Not now", L"Ahora no"); break;
    case S_WORK: w.title = u ? T(L"Updating {app}", L"Actualizando {app}") : T(L"Installing {app}", L"Instalando {app}");
        w.text = u ? (B.keep[0] ? B.keep : T(L"Everything you saved stays.", L"Todo lo que guardaste sigue ahí.")) : T(L"It opens by itself when it's ready.", L"Se abre solo cuando esté listo.");
        w.other = T(L"Cancel", L"Cancelar"); break;
    case S_STOPPING: w.title = T(L"Stopping", L"Deteniendo"); break;
    case S_OPENING: w.title = T(L"Opening {app}", L"Abriendo {app}"); break;
    case S_FULL: w.title = T(L"Not enough space", L"No hay suficiente espacio"); w.text = T(L"Free up {room} on drive {drive}, then try again.", L"Libera {room} en la unidad {drive} e inténtalo de nuevo.");
        w.main = T(L"Try again", L"Intentar de nuevo"); w.other = T(L"Close", L"Cerrar"); break;
    case S_FAILED: w.title = u ? T(L"{app} wasn't updated", L"{app} no se actualizó") : T(L"{app} wasn't installed", L"{app} no se instaló");
        w.text = u ? T(L"The version you have still works. Restart your PC, then try again.", L"La versión que tienes sigue funcionando. Reinicia la PC e inténtalo de nuevo.") : T(L"Restart your PC, then try again. If it still doesn't work, download it again.", L"Reinicia la PC e inténtalo de nuevo. Si no funciona, descárgalo otra vez.");
        w.main = T(L"Try again", L"Intentar de nuevo"); w.other = T(L"Close", L"Cerrar"); break;
    case S_STUCK: w.title = T(L"{app} is still open", L"{app} sigue abierto"); w.text = T(L"Close {app}, then try again.", L"Cierra {app} e inténtalo de nuevo.");
        w.main = T(L"Try again", L"Intentar de nuevo"); w.other = T(L"Close", L"Cerrar"); break;
    case S_ASK_REMOVE: w.title = T(L"Remove {app}?", L"¿Quitar {app}?"); w.text = B.keepRemove[0] ? B.keepRemove : T(L"Everything you saved stays on this PC.", L"Todo lo que guardaste se queda en esta PC.");
        w.main = T(L"Remove", L"Quitar"); w.other = T(L"Keep it", L"Conservar"); break;
    case S_REMOVING: w.title = T(L"Removing {app}", L"Quitando {app}"); break;
    case S_REMOVED: w.title = T(L"{app} is removed", L"{app} se quitó"); w.other = T(L"Close", L"Cerrar"); break;
    case S_REMOVE_FAILED: w.title = T(L"{app} wasn't fully removed", L"{app} no se quitó por completo"); w.text = T(L"Restart your PC, then remove it again.", L"Reinicia la PC y quítalo de nuevo."); w.other = T(L"Close", L"Cerrar"); break;
    default: break;
    }
    return w;
}

// ---- drawing
static int px(float v) { return (int)floorf(v * U.scale + 0.5f); }
static Color col(DWORD rgb, BYTE a = 255) { return Color(a, (BYTE)(rgb >> 16), (BYTE)(rgb >> 8), (BYTE)rgb); }
static COLORREF ref(DWORD c) { return RGB((c >> 16) & 255, (c >> 8) & 255, c & 255); }
static DWORD fromRef(COLORREF c) { return GetRValue(c) << 16 | GetGValue(c) << 8 | GetBValue(c); }
static DWORD mix(DWORD a, DWORD b, float t) {
    DWORD o = 0; for (int s = 0; s < 24; s += 8) o |= (DWORD)(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t + 0.5f) << s; return o;
}
static Bitmap *drawLogo(bool full) {
    int n = px(LOGO); Bitmap *b = new Bitmap(n, n, PixelFormat32bppRGB); Graphics g(b);
    g.Clear(col(U.look.page)); g.SetSmoothingMode(SmoothingModeAntiAlias8x8); g.SetPixelOffsetMode(PixelOffsetModeHalf);
    Matrix big(n / B.box, 0, 0, n / B.box, 0, 0);
    for (int i = 0; i < B.shapes; i++) {
        Shape *s = &B.shape[i]; DWORD c = U.contrast ? U.look.text : U.dark ? s->dark : s->light;
        if (s->fills && !full) c = U.look.raised;
        SolidBrush br(col(c)); GraphicsPath *p = s->path->Clone(); p->Flatten(&big, 0.05f); g.FillPath(&br, p); delete p;
    }
    return b;
}
static void readLook() {
    HIGHCONTRASTW hc = { sizeof hc, 0, 0 }; SystemParametersInfoW(SPI_GETHIGHCONTRAST, sizeof hc, &hc, 0);
    U.contrast = (hc.dwFlags & HCF_HIGHCONTRASTON) != 0;
    DWORD light = 1, n = sizeof light;
    RegGetValueW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize", L"AppsUseLightTheme", RRF_RT_REG_DWORD, 0, &light, &n);
    U.dark = !light; U.look = U.dark ? B.dark : B.light;
#ifdef AK_TEST
    if (GetEnvironmentVariableW(L"AK_DARK", 0, 0)) { U.dark = true; U.look = B.dark; }
    if (GetEnvironmentVariableW(L"AK_CONTRAST", 0, 0)) U.contrast = true;
#endif
    if (U.contrast) {
        Look *l = &U.look; l->page = fromRef(GetSysColor(COLOR_WINDOW)); l->text = l->second = fromRef(GetSysColor(COLOR_WINDOWTEXT));
        l->raised = mix(l->page, l->text, 0.35f); l->hover = fromRef(GetSysColor(COLOR_HIGHLIGHT)); l->accent = l->accentHover = l->hover; l->onAccent = fromRef(GetSysColor(COLOR_HIGHLIGHTTEXT));
    }
    BOOL moves = TRUE; SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, &moves, 0); U.still = !moves;
}
static HFONT font(const wchar_t *face, float size, int weight, bool own) {
    return CreateFontW(-px(size), 0, 0, 0, own ? FW_NORMAL : weight, 0, 0, 0, DEFAULT_CHARSET, 0, 0, 6 /* natural ClearType */, 0, own ? face : L"Segoe UI");
}
static void rebuild() {          // after a change of size, theme or screen
    readLook();
    delete U.quiet; delete U.full; U.quiet = drawLogo(false); U.full = drawLogo(true);
    if (U.title) { DeleteObject(U.title); DeleteObject(U.text); DeleteObject(U.strong); }
    U.title = font(L"Setup Title", 24, 600, U.fonts[0] != 0); U.text = font(L"Setup Text", 15, 400, U.fonts[1] != 0); U.strong = font(L"Setup Strong", 15, 600, U.fonts[2] != 0);
    if (U.dc) { SelectObject(U.dc, U.oldDib); DeleteObject(U.dib); DeleteDC(U.dc); }
    U.w = px(W); U.h = px(H);
    BITMAPINFO bi = {}; bi.bmiHeader.biSize = sizeof bi.bmiHeader; bi.bmiHeader.biWidth = U.w; bi.bmiHeader.biHeight = -U.h; bi.bmiHeader.biPlanes = 1; bi.bmiHeader.biBitCount = 32;
    U.dc = CreateCompatibleDC(0); U.dib = CreateDIBSection(U.dc, &bi, DIB_RGB_COLORS, (void **)&U.bits, 0, 0); U.oldDib = (HBITMAP)SelectObject(U.dc, U.dib);
    BOOL dark = U.dark; DwmSetWindowAttribute(U.wnd, 20, &dark, sizeof dark);
}
static void roundRect(Graphics &g, Brush &b, RectF r, float rad) {
    GraphicsPath p; float d = rad * 2;
    p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.GetRight() - d, r.Y, d, d, 270, 90); p.AddArc(r.GetRight() - d, r.GetBottom() - d, d, d, 0, 90); p.AddArc(r.X, r.GetBottom() - d, d, d, 90, 90);
    p.CloseFigure(); p.Flatten(0, 0.05f); g.FillPath(&b, &p);
}
static bool shown(HWND h) { return (GetWindowLongW(h, GWL_STYLE) & WS_VISIBLE) != 0; }
static void drawButton(Graphics &g, HWND h, bool primary) {
    if (!shown(h)) return;
    RECT r; GetWindowRect(h, &r); MapWindowPoints(0, U.wnd, (POINT *)&r, 2);
    bool hot = U.hot == h, down = (SendMessageW(h, BM_GETSTATE, 0, 0) & BST_PUSHED) != 0, focus = GetFocus() == h && U.keyboard;
    DWORD fill = primary ? (hot ? U.look.accentHover : U.look.accent) : hot ? U.look.hover : U.look.raised, ink = primary ? U.look.onAccent : U.look.text;
    if (U.contrast) { if (hot || focus) { fill = U.look.accent; ink = U.look.onAccent; } else { fill = U.look.page; ink = U.look.text; } }
    if (down) { fill = mix(fill, U.look.page, 0.4f); ink = mix(ink, U.look.page, 0.4f); }
    RectF f((float)r.left, (float)r.top, (float)(r.right - r.left), (float)(r.bottom - r.top)); float rad = (float)px(8), a = (float)px(2);
    if (focus || U.contrast) {
        RectF o = f; if (focus) { o.Inflate(a * 2, a * 2); SolidBrush s(col(U.look.text)); roundRect(g, s, o, rad + a * 2); o = f; o.Inflate(a, a); SolidBrush q(col(U.look.page)); roundRect(g, q, o, rad + a); }
        else { SolidBrush s(col(U.look.text)); roundRect(g, s, o, rad); f.Inflate(-a / 2, -a / 2); }
    }
    SolidBrush b(col(fill)); roundRect(g, b, f, rad); g.Flush(FlushIntentionSync);
    wchar_t t[80]; GetWindowTextW(h, t, 80); SelectObject(U.dc, U.strong); SetTextColor(U.dc, ref(ink)); SetBkMode(U.dc, TRANSPARENT);
    DrawTextW(U.dc, t, -1, &r, DT_CENTER | DT_VCENTER | DT_SINGLELINE | DT_NOPREFIX);
}
static void paint(HDC to) {
    int n = px(LOGO), x = (U.w - n) / 2, y = px(LOGO_Y); double part = U.shown;
    {
        Graphics g(U.dc); g.Clear(col(U.look.page)); g.SetSmoothingMode(SmoothingModeAntiAlias8x8); g.SetPixelOffsetMode(PixelOffsetModeHalf); g.SetInterpolationMode(InterpolationModeNearestNeighbor);
        bool whole = U.screen != S_WORK && U.screen != S_STOPPING;
        g.DrawImage(whole ? U.full : U.quiet, x, y, n, n);
        if (!whole && part > 0) {
            g.SetClip(Rect(x, y, n, n)); TextureBrush t(U.full, WrapModeClamp); t.TranslateTransform((float)x, (float)y);
            if (B.rise) { float h = (float)(n * part); g.FillRectangle(&t, (float)x, y + n - h, (float)n, h); }
            else if (part >= 1) g.FillRectangle(&t, x, y, n, n);
            else g.FillPie(&t, (float)x - n, (float)y - n, n * 3.f, n * 3.f, -90.f, (float)(360 * part));
            g.ResetClip();
        }
        drawButton(g, U.main, true); drawButton(g, U.other, false);
    }
    Words w = words(U.screen); wchar_t t[400]; RECT r; SetBkMode(U.dc, TRANSPARENT);
    put(t, w.title); SelectObject(U.dc, U.title); SetTextColor(U.dc, ref(U.look.text)); SetRect(&r, px(24), px(TITLE_Y), U.w - px(24), px(TITLE_Y + 32)); DrawTextW(U.dc, t, -1, &r, DT_CENTER | DT_SINGLELINE | DT_VCENTER | DT_NOPREFIX);
    put(t, w.text); SelectObject(U.dc, U.text); SetTextColor(U.dc, ref(U.look.second)); SetRect(&r, px(44), px(TEXT_Y), U.w - px(44), px(BTN_Y - 8)); DrawTextW(U.dc, t, -1, &r, DT_CENTER | DT_WORDBREAK | DT_NOPREFIX);
    GdiFlush(); for (int i = 3, e = U.w * U.h * 4; i < e; i += 4) U.bits[i] = 255;
    BitBlt(to, 0, 0, U.w, U.h, U.dc, 0, 0, SRCCOPY);
}

// ---- behaviour
static void say(DWORD event) { NotifyWinEvent(event, U.status, OBJID_CLIENT, CHILDID_SELF); }
static void place() {
    Words w = words(U.screen); HFONT f = U.strong; HDC dc = U.dc; SelectObject(dc, f); int wide[2] = { 0, 0 }; HWND b[2] = { U.main, U.other }; const wchar_t *t[2] = { w.main, w.other };
    if (U.screen == S_WORK && U.noCancel) t[1] = 0;
    int gap = px(8), all = 0;
    for (int i = 0; i < 2; i++) if (t[i]) { SIZE s; GetTextExtentPoint32W(dc, t[i], lstrlenW(t[i]), &s); wide[i] = s.cx + px(40); if (wide[i] < px(104)) wide[i] = px(104); all += wide[i] + (all ? gap : 0); }
    int x = (U.w - all) / 2;
    for (int i = 0; i < 2; i++) {
        if (t[i]) { SetWindowTextW(b[i], t[i]); SetWindowPos(b[i], 0, x, px(BTN_Y), wide[i], px(BTN_H), SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOREDRAW | SWP_SHOWWINDOW); x += wide[i] + gap; }
        else ShowWindow(b[i], SW_HIDE);
    }
    SetWindowPos(U.status, 0, px(24), px(TITLE_Y), U.w - px(48), px(BTN_Y - 8 - TITLE_Y), SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOREDRAW);
    SetWindowPos(U.bar, 0, (U.w - px(LOGO)) / 2, px(LOGO_Y), px(LOGO), px(LOGO), SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOREDRAW);
}
static void screen(Screen s) {
    Screen was = U.screen; U.screen = s; Words w = words(s); wchar_t t[600], a[400];
    put(t, w.title); lstrcpyW(a, t); if (*w.text) { lstrcatW(t, L". "); put(a, w.text); lstrcatW(t, a); }
    place();
    bool busy = s == S_WORK;
    ShowWindow(U.bar, busy ? SW_SHOWNA : SW_HIDE);
    if (was != s) {
        SetWindowTextW(U.status, t); say(EVENT_OBJECT_NAMECHANGE); say(0x8019 /* live region changed */);
        // A stray Space or Enter must never cancel or remove. Focus goes to the safe choice, or to the words while it works.
        SetFocus(s == S_ASK_REMOVE || s == S_REMOVED || s == S_REMOVE_FAILED ? U.other : w.main ? U.main : U.status);
        if (U.task) {
            U.task->SetProgressState(U.wnd, busy ? TBPF_NORMAL : s == S_FULL || s == S_FAILED || s == S_STUCK || s == S_REMOVE_FAILED ? TBPF_ERROR : TBPF_NOPROGRESS);
            if (s == S_FULL || s == S_FAILED || s == S_STUCK) U.task->SetProgressValue(U.wnd, 1, 1);
        }
        if (s == S_REMOVED) SetTimer(U.wnd, 2, 4000, 0);
    }
    InvalidateRect(U.wnd, 0, FALSE); UpdateWindow(U.wnd);
}
static void answer(Answer a) { if (InterlockedCompareExchange(&U.answer, a, A_NONE) == A_NONE) SetEvent(U.answered); }
static void press(int id) {
    if (U.screen == S_WORK) {
        if (id == ID_OTHER && !U.noCancel) { InterlockedExchange(&U.cancelled, 1); if (U.work) InterlockedExchange(&U.work->cancel, 1); screen(S_STOPPING); }
    } else if (U.screen != S_STOPPING && U.screen != S_OPENING && U.screen != S_REMOVING) {
        if (id == ID_MAIN && !shown(U.main)) id = ID_OTHER;
        answer(id == ID_MAIN ? A_MAIN : A_OTHER);
    }
}
static void tick() {
    DWORD now = GetTickCount(); float dt = (now - U.last) / 1000.f; U.last = now;
    double goal = 0; Work *w = U.work;
    if (w && w->totalKb) goal = (double)w->doneKb / w->totalKb;
    if (goal > 1) goal = 1;
    double before = U.shown;
    if (goal < U.shown && goal > 0) goal = U.shown;       // a second try never runs the picture backwards while it works
    if (U.still) U.shown = goal; else U.shown += (goal - U.shown) * (1 - exp(-dt * 14));
    if (fabs(U.shown - before) > 0.0005) {
        RECT r; r.left = (U.w - px(LOGO)) / 2; r.top = px(LOGO_Y); r.right = r.left + px(LOGO); r.bottom = r.top + px(LOGO); InvalidateRect(U.wnd, &r, FALSE);
        int p = (int)(U.shown * 100);
        if (p != (int)(before * 100)) { SendMessageW(U.bar, PBM_SETPOS, p, 0); if (U.task && U.screen == S_WORK) U.task->SetProgressValue(U.wnd, p, 100); }
    }
}
static LRESULT CALLBACK childProc(HWND h, UINT m, WPARAM w, LPARAM l, UINT_PTR, DWORD_PTR) {
    switch (m) {
    case WM_PAINT: ValidateRect(h, 0); return 0;           // the window draws everything in one go
    case WM_ERASEBKGND: return 1;
    case WM_NCHITTEST: if (h == U.status || h == U.bar) return HTTRANSPARENT; break;
    case WM_SETCURSOR: if (h == U.main || h == U.other) { SetCursor(LoadCursor(0, IDC_HAND)); return 1; } break;
    case WM_MOUSEMOVE: if (U.hot != h && (h == U.main || h == U.other)) { U.hot = h; TRACKMOUSEEVENT t = { sizeof t, TME_LEAVE, h, 0 }; TrackMouseEvent(&t); InvalidateRect(U.wnd, 0, FALSE); } break;
    case WM_MOUSELEAVE: if (U.hot == h) { U.hot = 0; InvalidateRect(U.wnd, 0, FALSE); } break;
    case WM_SETFOCUS: U.focus = h; // fall through
    case WM_KILLFOCUS: case BM_SETSTATE: case WM_CAPTURECHANGED: {
        LRESULT r = DefSubclassProc(h, m, w, l); InvalidateRect(U.wnd, 0, FALSE); if (m == BM_SETSTATE) UpdateWindow(U.wnd); return r; }
    }
    return DefSubclassProc(h, m, w, l);
}
static float scaleFor(HWND h) {
    typedef UINT(WINAPI * Dpi)(HWND); Dpi f = (Dpi)(void *)GetProcAddress(GetModuleHandleW(L"user32"), "GetDpiForWindow");
    float s = (f ? f(h) : 96) / 96.f;
#ifdef AK_TEST
    wchar_t e[16]; if (GetEnvironmentVariableW(L"AK_SCALE", e, 16)) s = _wtoi(e) / 100.f;
#endif
    DWORD t = 100, n = sizeof t;    // "Make text bigger" makes the whole window bigger
    RegGetValueW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Accessibility", L"TextScaleFactor", RRF_RT_REG_DWORD, 0, &t, &n);
    if (t > 100 && t <= 225) s *= t / 100.f;
    MONITORINFO mi = { sizeof mi }; GetMonitorInfoW(MonitorFromWindow(h, MONITOR_DEFAULTTOPRIMARY), &mi);
    float most = (mi.rcWork.bottom - mi.rcWork.top) / (float)H, most2 = (mi.rcWork.right - mi.rcWork.left) / (float)W; if (most2 < most) most = most2;
    return s > most ? most : s;
}
static LRESULT CALLBACK proc(HWND h, UINT m, WPARAM w, LPARAM l) {
    if (U.taskMsg && m == U.taskMsg) {
        if (!U.task && SUCCEEDED(CoCreateInstance(CLSID_TaskbarList, 0, CLSCTX_INPROC_SERVER, IID_ITaskbarList3, (void **)&U.task)) && U.screen == S_WORK) U.task->SetProgressState(h, TBPF_NORMAL);
        return 0;
    }
    switch (m) {
    case WM_NCCALCSIZE: if (w) return 0; break;             // no Windows frame, but its shadow and round corners stay
    case WM_NCACTIVATE: return DefWindowProcW(h, m, w, -1);
    case WM_NCHITTEST: { LRESULT r = DefWindowProcW(h, m, w, l); return r == HTNOWHERE ? r : HTCAPTION; }
    case WM_NCRBUTTONUP: case WM_NCLBUTTONDBLCLK: return 0;
    case WM_ERASEBKGND: return 1;
    case WM_PAINT: { PAINTSTRUCT p; HDC dc = BeginPaint(h, &p); if (U.dc) paint(dc); EndPaint(h, &p); return 0; }
    case WM_PRINTCLIENT: paint((HDC)w); return 0;
    case WM_TIMER: if (w == 2) { KillTimer(h, 2); answer(A_OTHER); } else tick(); return 0;
    case WM_COMMAND: if (HIWORD(w) == BN_CLICKED) press(LOWORD(w)); return 0;
    case WM_CLOSE: press(ID_OTHER); return 0;
    case WM_QUERYENDSESSION: return U.screen != S_WORK;
    case WM_SETTINGCHANGE: case WM_SYSCOLORCHANGE: case WM_THEMECHANGED: if (U.dc) { rebuild(); InvalidateRect(h, 0, FALSE); } return 0;
    case WM_DPICHANGED: { U.scale = scaleFor(h); rebuild(); RECT *r = (RECT *)l; SetWindowPos(h, 0, r->left, r->top, U.w, U.h, SWP_NOZORDER | SWP_NOACTIVATE); place(); InvalidateRect(h, 0, FALSE); return 0; }
    case WM_GETDPISCALEDSIZE: { SIZE *s = (SIZE *)l; float k = U.scale * (float)w / 96.f / (U.scale > 0 ? scaleFor(h) : 1); s->cx = (int)(W * k + .5f); s->cy = (int)(H * k + .5f); return TRUE; }
    case WM_SCREEN: screen((Screen)w); return 0;
    case WM_GONE: DestroyWindow(h); return 0;
    case WM_DESTROY: PostQuitMessage(0); return 0;
    case WM_SETFOCUS: if (U.focus && shown(U.focus)) SetFocus(U.focus); return 0;   // back from another window: the same button again
    // Enter presses the button that has the focus, and only that one.
    case DM_GETDEFID: { HWND f = GetFocus(); return U.screen != S_WORK && (f == U.main || f == U.other) ? MAKELONG(GetDlgCtrlID(f), DC_HASDEFID) : 0; }
    }
    return DefWindowProcW(h, m, w, l);
}
static HANDLE loadFont(const wchar_t *dir, const wchar_t *file) {
    wchar_t p[MAX_PATH]; wsprintfW(p, L"%s\\%s", dir, file); HANDLE h = CreateFileW(p, GENERIC_READ, FILE_SHARE_READ, 0, OPEN_EXISTING, 0, 0);
    if (h == INVALID_HANDLE_VALUE) return 0;
    DWORD n = GetFileSize(h, 0), got = 0, c = 0; void *b = malloc(n); ReadFile(h, b, n, &got, 0); CloseHandle(h);
    HANDLE f = AddFontMemResourceEx(b, n, 0, &c); free(b); return f;
}
extern HINSTANCE g_self;
static const wchar_t *CLASS = L"AppSetupWindow";
static DWORD WINAPI ui(void *x) {
    const wchar_t *dir = (const wchar_t *)x;
    typedef HANDLE(WINAPI * Aware)(HANDLE); Aware aw = (Aware)(void *)GetProcAddress(GetModuleHandleW(L"user32"), "SetThreadDpiAwarenessContext");
    if (aw && !aw((HANDLE)-4)) aw((HANDLE)-3);
    HRESULT co = CoInitializeEx(0, COINIT_APARTMENTTHREADED);
    GdiplusStartupInput gi; GdiplusStartup(&U.gdi, &gi, 0);
    INITCOMMONCONTROLSEX ic = { sizeof ic, ICC_PROGRESS_CLASS }; InitCommonControlsEx(&ic);
    bool ok = readBrand(dir);
    if (ok) {
        U.fonts[0] = loadFont(dir, L"title.ttf"); U.fonts[1] = loadFont(dir, L"text.ttf"); U.fonts[2] = loadFont(dir, L"strong.ttf");
        WNDCLASSW c = {}; c.lpfnWndProc = proc; c.hInstance = g_self; c.lpszClassName = CLASS; c.hCursor = LoadCursor(0, IDC_ARROW); RegisterClassW(&c);
        wchar_t t[100]; wsprintfW(t, B.es ? L"Instalador de %s" : L"%s setup", B.name);
        POINT at; GetCursorPos(&at); MONITORINFO mi = { sizeof mi }; GetMonitorInfoW(MonitorFromPoint(at, MONITOR_DEFAULTTOPRIMARY), &mi);
        U.wnd = CreateWindowExW(WS_EX_APPWINDOW, CLASS, t, WS_POPUP | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX, mi.rcWork.left, mi.rcWork.top, 10, 10, 0, 0, g_self, 0);
        ok = U.wnd != 0;
    }
    if (ok) {
        U.scale = scaleFor(U.wnd); U.taskMsg = RegisterWindowMessageW(L"TaskbarButtonCreated"); rebuild();
        MARGINS mg = { 0, 0, 0, 1 }; DwmExtendFrameIntoClientArea(U.wnd, &mg);
        DWORD corner = 2, none = 0xFFFFFFFE; DwmSetWindowAttribute(U.wnd, 33, &corner, 4); DwmSetWindowAttribute(U.wnd, 34, &none, 4);
        HINSTANCE exe = GetModuleHandleW(0);
        U.big = (HICON)LoadImageW(exe, MAKEINTRESOURCEW(103), IMAGE_ICON, GetSystemMetrics(SM_CXICON) * 2, GetSystemMetrics(SM_CXICON) * 2, 0);
        U.small_ = (HICON)LoadImageW(exe, MAKEINTRESOURCEW(103), IMAGE_ICON, px(16), px(16), 0);
        SendMessageW(U.wnd, WM_SETICON, ICON_BIG, (LPARAM)U.big); SendMessageW(U.wnd, WM_SETICON, ICON_SMALL, (LPARAM)U.small_);
        U.status = CreateWindowExW(0, L"STATIC", L"", WS_CHILD | WS_VISIBLE | SS_NOPREFIX, 0, 0, 1, 1, U.wnd, (HMENU)100, g_self, 0);
        U.bar = CreateWindowExW(0, PROGRESS_CLASSW, L"", WS_CHILD, 0, 0, 1, 1, U.wnd, (HMENU)101, g_self, 0);
        U.main = CreateWindowExW(0, L"BUTTON", L"", WS_CHILD | WS_TABSTOP | BS_OWNERDRAW, 0, 0, 1, 1, U.wnd, (HMENU)ID_MAIN, g_self, 0);
        U.other = CreateWindowExW(0, L"BUTTON", L"", WS_CHILD | WS_TABSTOP | BS_OWNERDRAW, 0, 0, 1, 1, U.wnd, (HMENU)ID_OTHER, g_self, 0);
        HWND kids[4] = { U.status, U.bar, U.main, U.other }; for (int i = 0; i < 4; i++) SetWindowSubclass(kids[i], childProc, 1, 0);
        if (SUCCEEDED(CoCreateInstance(CLSID_AccPropServices, 0, CLSCTX_INPROC_SERVER, IID_IAccPropServices, (void **)&U.acc))) {
            static const GUID live = { 0xC12BCD8E, 0x2A8E, 0x4950, { 0x8A, 0xE7, 0x36, 0x25, 0x11, 0x1D, 0x58, 0xEB } };
            VARIANT v; v.vt = VT_I4; v.lVal = 1; U.acc->SetHwndProp(U.status, OBJID_CLIENT, CHILDID_SELF, live, v);
        }
        U.screen = S_NONE; U.last = GetTickCount();
        if (U.own.totalKb == 0) U.own.totalKb = 1000;
        SetWindowPos(U.wnd, 0, 0, 0, U.w, U.h, SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
        POINT at; GetCursorPos(&at); MONITORINFO mi = { sizeof mi }; GetMonitorInfoW(MonitorFromPoint(at, MONITOR_DEFAULTTOPRIMARY), &mi);
        SetWindowPos(U.wnd, 0, (mi.rcWork.left + mi.rcWork.right - U.w) / 2, (mi.rcWork.top + mi.rcWork.bottom - U.h) / 2, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
        SetTimer(U.wnd, 1, 15, 0);
    }
    U.wnd = ok ? U.wnd : 0; SetEvent(U.ready);
    MSG m;
    while (ok && GetMessageW(&m, 0, 0, 0) > 0) {
        if (m.message == WM_KEYDOWN) { bool nav = m.wParam == VK_TAB || (m.wParam >= VK_LEFT && m.wParam <= VK_DOWN); if (nav && !U.keyboard) { U.keyboard = true; InvalidateRect(U.wnd, 0, FALSE); } }
        else if (m.message == WM_LBUTTONDOWN || m.message == WM_NCLBUTTONDOWN) U.keyboard = false;
        if (m.message == WM_KEYDOWN && m.wParam == VK_RETURN && (m.lParam & (1 << 30))) continue;   // Enter still held from opening the file
        if (!IsDialogMessageW(U.wnd, &m)) { TranslateMessage(&m); DispatchMessageW(&m); }
    }
    if (U.task) U.task->Release();
    if (U.acc) U.acc->Release();
    delete U.quiet; delete U.full; for (int i = 0; i < B.shapes; i++) delete B.shape[i].path;
    if (U.dc) { SelectObject(U.dc, U.oldDib); DeleteObject(U.dib); DeleteDC(U.dc); DeleteObject(U.title); DeleteObject(U.text); DeleteObject(U.strong); }
    for (int i = 0; i < 3; i++) if (U.fonts[i]) RemoveFontMemResourceEx(U.fonts[i]);
    UnregisterClassW(CLASS, g_self); GdiplusShutdown(U.gdi); if (SUCCEEDED(co)) CoUninitialize();
    return 0;
}

bool WindowOpen(const wchar_t *dir, bool update) {
    if (U.thread) return true;
    U.update = update; U.ready = CreateEventW(0, 0, 0, 0); U.answered = CreateEventW(0, 0, 0, 0); U.own.totalKb = 1000; U.work = &U.own;
    U.thread = CreateThread(0, 0, ui, (void *)dir, 0, 0); WaitForSingleObject(U.ready, INFINITE);
    if (!U.wnd) { WindowClose(); return false; }
    return true;
}
bool WindowIsOpen() { return U.wnd != 0; }
void WindowShow(Screen s, Work *w) {
    if (!U.wnd) return;
    if (w) { U.cancelled = 0; U.noCancel = false; U.work = w; }
    SendMessageW(U.wnd, WM_SCREEN, s, 0);
    if (!shown(U.wnd)) { ShowWindow(U.wnd, SW_SHOW); SetForegroundWindow(U.wnd); }
}
Answer WindowAsk(Screen s) {
    if (!U.wnd) return A_OTHER;
    ResetEvent(U.answered); U.answer = A_NONE; WindowShow(s); FlashWindow(U.wnd, TRUE);
    WaitForSingleObject(U.answered, INFINITE); return (Answer)U.answer;
}
void WindowDrive(wchar_t d, unsigned long long mb) { U.drive = d; U.needMb = mb; }
bool WindowCancelled() { return U.cancelled != 0; }
void WindowNoCancel() { if (U.wnd && !U.noCancel) { U.noCancel = true; SendMessageW(U.wnd, WM_SCREEN, U.screen, 0); } }
void WindowClose() {
    if (!U.thread) return;
    if (U.wnd) PostMessageW(U.wnd, WM_GONE, 0, 0);
    WaitForSingleObject(U.thread, 5000); CloseHandle(U.thread); CloseHandle(U.ready); CloseHandle(U.answered); memset(&U, 0, sizeof U); memset(&B, 0, sizeof B);
}
