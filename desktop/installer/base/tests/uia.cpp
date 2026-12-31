// Reads the setup window the way Narrator and NVDA do. usage: uia.exe list | uia.exe press "Cancel" | uia.exe watch
#include <windows.h>
#include <initguid.h>
#include <uiautomation.h>
#include <stdio.h>
static const char *kind(int t) { switch (t) { case 50000: return "Button"; case 50012: return "ProgressBar"; case 50020: return "Text"; case 50032: return "Window"; case 50033: return "Pane"; } static char b[16]; sprintf(b, "%d", t); return b; }
static void out(const wchar_t *w) { char b[2000]; WideCharToMultiByte(CP_UTF8, 0, w ? w : L"", -1, b, 2000, 0, 0); printf("%s", b); }
int wmain(int c, wchar_t **v) {
    if (c < 2) return 2;
    CoInitializeEx(0, COINIT_MULTITHREADED); IUIAutomation *a = 0; CoCreateInstance(CLSID_CUIAutomation, 0, CLSCTX_INPROC_SERVER, IID_IUIAutomation, (void **)&a); if (!a) return 3;
    HWND h = 0; for (int i = 0; i < 300 && !h; i++) { h = FindWindowW(L"AppSetupWindow", 0); if (!h || !IsWindowVisible(h)) { h = 0; if (!wcscmp(v[1], L"list")) break; Sleep(20); } } if (!h) return 4;
    IUIAutomationElement *w = 0; a->ElementFromHandle(h, &w); if (!w) return 5;
    IUIAutomationCondition *all = 0; a->get_ControlViewCondition(&all);
    if (!wcscmp(v[1], L"list")) { BSTR n = 0; int t = 0; w->get_CurrentName(&n); w->get_CurrentControlType(&t); printf("%s|0|", kind(t)); out(n); printf("||\n"); }
    for (int round = 0; round < (!wcscmp(v[1], L"watch") ? 400 : !wcscmp(v[1], L"press") ? 150 : 1); round++) {
        IUIAutomationElementArray *k = 0; int n = 0; if (!IsWindow(h)) return 0;
        w->FindAll(TreeScope_Children, all, &k); if (k) k->get_Length(&n);
        for (int i = 0; i < n; i++) {
            IUIAutomationElement *e = 0; k->GetElement(i, &e); if (!e) continue;
            BSTR s = 0; int t = 0; BOOL f = 0; e->get_CurrentName(&s); e->get_CurrentControlType(&t); e->get_CurrentHasKeyboardFocus(&f);
            double val = -1; IUIAutomationRangeValuePattern *r = 0; IUIAutomationValuePattern *vp = 0; BSTR vs = 0;
            if (SUCCEEDED(e->GetCurrentPatternAs(UIA_RangeValuePatternId, IID_IUIAutomationRangeValuePattern, (void **)&r)) && r) { r->get_CurrentValue(&val); r->Release(); }
            else if (SUCCEEDED(e->GetCurrentPatternAs(UIA_ValuePatternId, IID_IUIAutomationValuePattern, (void **)&vp)) && vp) { vp->get_CurrentValue(&vs); if (vs) val = _wtof(vs); vp->Release(); }
            VARIANT live; VariantInit(&live); e->GetCurrentPropertyValue(UIA_LiveSettingPropertyId, &live);
            if (!wcscmp(v[1], L"list")) { printf("%s|%d|", kind(t), f); out(s); printf("|%g|%ld\n", val, live.vt == VT_I4 ? live.lVal : -1); }
            else if (!wcscmp(v[1], L"watch")) { if (t == 50012) printf("%g\n", val); }
            else if (c > 2 && s && !wcscmp(s, v[2])) { IUIAutomationInvokePattern *p = 0; if (SUCCEEDED(e->GetCurrentPatternAs(UIA_InvokePatternId, IID_IUIAutomationInvokePattern, (void **)&p)) && p) { HRESULT hr = p->Invoke(); return SUCCEEDED(hr) ? 0 : 6; } return 7; }
            e->Release();
        }
        if (k) k->Release(); fflush(stdout); Sleep(20);
    }
    return wcscmp(v[1], L"press") ? 0 : 8;
}
