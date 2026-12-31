#!/bin/sh
# Builds plugin/AppSetup.dll. Needs only: apt-get install gcc-mingw-w64-i686 g++-mingw-w64-i686
set -e
cd "$(dirname "$0")"; out=$(mktemp -d); flags="-Os -DZ7_ST -DUNICODE -D_UNICODE -D_WIN32_WINNT=0x0A00 -ffunction-sections -fdata-sections -fno-ident -msse2 -fstack-protector-strong"
for f in 7zAlloc 7zArcIn 7zBuf 7zCrc 7zCrcOpt 7zDec 7zStream Bcj2 Bra Bra86 CpuArch Delta Lzma2Dec; do i686-w64-mingw32-gcc $flags -c lzma/$f.c -o "$out/$f.o" & done
i686-w64-mingw32-gcc $flags -O2 -c lzma/LzmaDec.c -o "$out/LzmaDec.o" &
for f in unpack window plugin; do i686-w64-mingw32-g++ $flags -Wall -Wno-misleading-indentation -Wno-unused-value -Wno-missing-field-initializers -fno-exceptions -fno-rtti -c $f.cpp -o "$out/$f.o" & done
wait
mkdir -p ../plugin
i686-w64-mingw32-g++ -shared -s -static -Wl,--gc-sections,--dynamicbase,--nxcompat,--no-insert-timestamp -o ../plugin/AppSetup.dll "$out"/*.o -lgdiplus -lgdi32 -ldwmapi -lcomctl32 -lole32 -loleaut32 -loleacc -luuid -lshlwapi
rm -r "$out"; ls -l ../plugin/AppSetup.dll
