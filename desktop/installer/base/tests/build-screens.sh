#!/bin/sh
# usage: build-screens.sh <screens.exe>   (uia.exe and swap.exe go beside it)
set -e; cd "$(dirname "$0")"
i686-w64-mingw32-g++ -Os -municode -static -DAK_TEST -DUNICODE -D_UNICODE -D_WIN32_WINNT=0x0A00 -o "$1" screens.cpp ../src/window.cpp -lgdiplus -lgdi32 -ldwmapi -lcomctl32 -lole32 -loleaut32 -loleacc -luuid
i686-w64-mingw32-g++ -Os -municode -static -DUNICODE -D_UNICODE -D_WIN32_WINNT=0x0A00 -o "$(dirname "$1")/uia.exe" uia.cpp -lole32 -loleaut32 -luuid
i686-w64-mingw32-g++ -Os -municode -static -DAK_TEST -DUNICODE -D_UNICODE -D_WIN32_WINNT=0x0A00 -o "$(dirname "$1")/swap.exe" swap.cpp ../src/window.cpp ../src/unpack.cpp $(for f in ../src/lzma/*.c; do echo "$f"; done) -DZ7_ST -msse2 -fpermissive -w -lgdiplus -lgdi32 -ldwmapi -lcomctl32 -lole32 -loleaut32 -loleacc -luuid -lshlwapi
