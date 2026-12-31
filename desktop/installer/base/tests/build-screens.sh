#!/bin/sh
# usage: build-screens.sh <out.exe>
set -e; cd "$(dirname "$0")"
i686-w64-mingw32-g++ -Os -municode -static -DAK_TEST -DUNICODE -D_UNICODE -D_WIN32_WINNT=0x0A00 -o "$1" screens.cpp ../src/window.cpp -lgdiplus -lgdi32 -ldwmapi -lcomctl32 -lole32 -loleaut32 -loleacc -luuid
