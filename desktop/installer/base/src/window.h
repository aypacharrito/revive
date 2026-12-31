#pragma once
#include <windows.h>
#include "unpack.h"
enum Screen { S_NONE, S_ASK_CLOSE, S_WORK, S_STOPPING, S_OPENING, S_FULL, S_FAILED, S_STUCK, S_ASK_REMOVE, S_REMOVING, S_REMOVED, S_REMOVE_FAILED };
enum Answer { A_NONE, A_MAIN, A_OTHER };

bool WindowOpen(const wchar_t *brandDir, bool update);   // false when no window can be shown
bool WindowIsOpen();
void WindowShow(Screen s, Work *w = 0);
Answer WindowAsk(Screen s);                              // shows it and waits
void WindowDrive(wchar_t drive, unsigned long long needMb);
bool WindowCancelled();
void WindowNoCancel();                                   // past the point where it can stop
void WindowClose();
