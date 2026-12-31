#include "unpack.h"
#include <stdio.h>
int wmain(int c, wchar_t **v){ Package p; Work w={0}; DWORD t=GetTickCount(); int r=PackageOpen(v[1],&p); printf("open %d at %lu size %lu unpacked %llu %lums\n",r,p.at,p.size,p.unpacked,GetTickCount()-t); if(r) return 1; t=GetTickCount(); r=PackageUnpack(&p,v[2],&w); printf("unpack %d err %lu done %ld/%ld %lums\n",r,w.error,w.doneKb,w.totalKb,GetTickCount()-t); PackageClose(&p); return r;}
