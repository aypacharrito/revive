#include "unpack.h"
#include <stdlib.h>
#include <string.h>
extern "C" {
#include "lzma/7z.h"
#include "lzma/7zAlloc.h"
#include "lzma/7zCrc.h"
#include "lzma/Bcj2.h"
#include "lzma/Bra.h"
#include "lzma/Delta.h"
#include "lzma/Lzma2Dec.h"
#include "lzma/LzmaDec.h"
}

static const ISzAlloc A = { SzAlloc, SzFree };
enum { M_COPY = 0, M_LZMA2 = 0x21, M_LZMA = 0x30101, M_X86 = 0x3030103, M_BCJ2 = 0x303011B, M_DELTA = 3, M_ARM = 0x3030501, M_ARMT = 0x3030701, M_ARM64 = 0xA };

// ---- reading the package from memory
struct Mem { ILookInStream vt; const BYTE *p; size_t size, pos; };
static SRes mLook(ILookInStreamPtr s, const void **b, size_t *n) {
    Mem *m = (Mem *)s; size_t left = m->size - m->pos; if (*n > left) *n = left; *b = m->p + m->pos; return SZ_OK;
}
static SRes mSkip(ILookInStreamPtr s, size_t n) { ((Mem *)s)->pos += n; return SZ_OK; }
static SRes mRead(ILookInStreamPtr s, void *b, size_t *n) {
    const void *q; mLook(s, &q, n); memcpy(b, q, *n); return mSkip(s, *n);
}
static SRes mSeek(ILookInStreamPtr s, Int64 *pos, ESzSeek o) {
    Mem *m = (Mem *)s; Int64 at = *pos + (o == SZ_SEEK_CUR ? (Int64)m->pos : o == SZ_SEEK_END ? (Int64)m->size : 0);
    if (at < 0 || at > (Int64)m->size) return SZ_ERROR_READ;
    m->pos = (size_t)at; *pos = at; return SZ_OK;
}

static DWORD le32(const BYTE *b) { return b[0] | b[1] << 8 | b[2] << 16 | (DWORD)b[3] << 24; }

Result PackageOpen(const wchar_t *setupFile, Package *p) {
    memset(p, 0, sizeof *p);
    CrcGenerateTable();
    p->file = CreateFileW(setupFile, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_DELETE, 0, OPEN_EXISTING, FILE_FLAG_SEQUENTIAL_SCAN, 0);
    if (p->file == INVALID_HANDLE_VALUE) { p->file = 0; return R_UNSUPPORTED; }
    LARGE_INTEGER sz; 
    if (!GetFileSizeEx(p->file, &sz) || sz.HighPart || sz.LowPart < 64) { PackageClose(p); return R_UNSUPPORTED; }
    p->fileSize = sz.LowPart;
    p->map = CreateFileMappingW(p->file, 0, PAGE_READONLY, 0, 0, 0);
    p->view = p->map ? (const BYTE *)MapViewOfFile(p->map, FILE_MAP_READ, 0, 0, 0) : 0;
    if (!p->view) { PackageClose(p); return R_UNSUPPORTED; }
    // The package is stored as it is inside the setup file. Find its signature and check the header behind it.
    const BYTE *b = p->view, *end = b + p->fileSize - 32;
    for (const BYTE *q = b; (q = (const BYTE *)memchr(q, '7', end - q)) != 0; q++) {
        if (memcmp(q, "7z\xBC\xAF\x27\x1C", 6)) continue;
        if (CrcCalc(q + 12, 20) != le32(q + 8) || le32(q + 16) || le32(q + 24)) continue;
        unsigned long long size = 32ULL + le32(q + 12) + le32(q + 20);
        if (size > (unsigned long long)(p->view + p->fileSize - q)) continue;
        Mem m; memset(&m, 0, sizeof m);
        m.vt.Look = mLook; m.vt.Skip = mSkip; m.vt.Read = mRead; m.vt.Seek = mSeek; m.p = q; m.size = (size_t)size;
        CSzArEx *db = (CSzArEx *)calloc(1, sizeof *db);
        SzArEx_Init(db);
        if (SzArEx_Open(db, &m.vt, &A, &A) != SZ_OK || !db->NumFiles) { SzArEx_Free(db, &A); free(db); continue; }
        // The biggest package wins, in case a small one was put in the setup for something else.
        if ((DWORD)size > p->size) {
            if (p->db) { SzArEx_Free((CSzArEx *)p->db, &A); free(p->db); }
            p->db = db; p->at = q - b; p->size = (DWORD)size; p->unpacked = db->UnpackPositions[db->NumFiles];
        } else { SzArEx_Free(db, &A); free(db); }
        q += size - 1;
        if (q >= end) break;
    }
    if (!p->db) { PackageClose(p); return R_UNSUPPORTED; }
    return R_OK;
}

void PackageClose(Package *p) {
    if (p->db) { SzArEx_Free((CSzArEx *)p->db, &A); free(p->db); }
    if (p->view) UnmapViewOfFile(p->view);
    if (p->map) CloseHandle(p->map);
    if (p->file) CloseHandle(p->file);
    memset(p, 0, sizeof *p);
}

// ---- unpacking
struct Stream { DWORD method; const BYTE *in; size_t inSize; BYTE prop[5]; BYTE *out; size_t outSize; };
struct Block {                 // one folder of the package: usually one file
    UInt32 index, nStreams; Stream s[4]; DWORD filter; unsigned delta; bool bcj2; const BYTE *rc; size_t rcSize;
    size_t size; volatile LONG left; volatile LONG ready; CRITICAL_SECTION lock;
};
struct Task { Block *b; int stream; const BYTE *in; size_t inSize, outAt, outSize; };   // outSize 0: the whole stream

struct Run {
    Package *p; CSzArEx *db; const wchar_t *folder; Work *w;
    Block *blocks; UInt32 nBlocks; Task *tasks; LONG nTasks, cap; volatile LONG next, failed;
};

static void stop(Run *r, Result why, DWORD err = 0) {
    if (InterlockedCompareExchange(&r->failed, why, R_OK) == R_OK) r->w->error = err;
}
static bool stopped(Run *r) {
    if (r->w->cancel) stop(r, R_CANCEL);
    return r->failed != R_OK;
}
static void did(Run *r, size_t bytes) { InterlockedExchangeAdd(&r->w->doneKb, (LONG)((bytes + 512) / 1024)); }

static bool addTask(Run *r, Task t) {
    if (r->nTasks == r->cap) {
        r->cap = r->cap ? r->cap * 2 : 256;
        Task *n = (Task *)realloc(r->tasks, r->cap * sizeof(Task));
        if (!n) return false;
        r->tasks = n;
    }
    r->tasks[r->nTasks++] = t; t.b->left++;
    return true;
}

// LZMA2 restarts its dictionary every few megabytes. Each piece can be unpacked on its own core.
static bool splitLzma2(Run *r, Block *b, int si) {
    Stream *s = &b->s[si];
    const BYTE *p = s->in, *end = p + s->inSize; size_t out = 0; Task t = { b, si, p, 0, 0, 0 };
    for (;;) {
        if (p >= end) return false;
        BYTE c = *p; bool fresh = c == 1 || c >= 0xE0, last = c == 0;
        if ((fresh || last) && out > t.outAt) {
            t.inSize = p - t.in; t.outSize = out - t.outAt;
            if (!addTask(r, t)) return false;
            t.in = p; t.outAt = out;
        }
        if (last) break;
        size_t un, pk, head;
        if (c < 0x80) { if (c > 2 || end - p < 3) return false; un = (p[1] << 8 | p[2]) + 1; pk = un; head = 3; }
        else { if (end - p < 6) return false; un = ((c & 0x1F) << 16 | p[1] << 8 | p[2]) + 1; pk = (p[3] << 8 | p[4]) + 1; head = c >= 0xC0 ? 6 : 5; }
        if ((size_t)(end - p) < head + pk) return false;
        p += head + pk; out += un;
    }
    return out == s->outSize;
}

static bool isFilter(const CSzCoderInfo &c) { return c.MethodID == M_DELTA ? c.PropsSize == 1 : !c.PropsSize && (c.MethodID == M_X86 || c.MethodID == M_ARM || c.MethodID == M_ARMT || c.MethodID == M_ARM64); }
static Result plan(Run *r) {
    CSzArEx *db = r->db; const BYTE *base = r->p->view + r->p->at;
    r->nBlocks = db->db.NumFolders;
    r->blocks = (Block *)calloc(r->nBlocks ? r->nBlocks : 1, sizeof(Block));
    if (!r->blocks) return R_UNSUPPORTED;
    for (UInt32 i = 0; i < r->nBlocks; i++) InitializeCriticalSection(&r->blocks[i].lock);
    for (UInt32 i = 0; i < r->nBlocks; i++) {
        Block *b = &r->blocks[i]; CSzFolder f; CSzData sd;
        const Byte *props = db->db.CodersData + db->db.FoCodersOffsets[i];
        sd.Data = props; sd.Size = db->db.FoCodersOffsets[i + 1] - db->db.FoCodersOffsets[i];
        if (SzGetNextFolderItem(&f, &sd) != SZ_OK) return R_UNSUPPORTED;
        const UInt64 *un = &db->db.CoderUnpackSizes[db->db.FoToCoderUnpackSizes[i]];
        const UInt64 *pack = &db->db.PackPositions[db->db.FoStartPackStreamIndex[i]];
        UInt64 size = SzAr_GetFolderUnpackSize(&db->db, i);
        if (size > 0x40000000) return R_UNSUPPORTED;
        b->index = i; b->size = (size_t)size;
        if (f.NumCoders == 4 && f.Coders[3].MethodID == M_BCJ2) {
            if (f.NumPackStreams != 4 || f.PackStreams[0] != 2 || f.PackStreams[1] != 6 || f.PackStreams[2] != 1 || f.PackStreams[3] != 0 ||
                f.NumBonds != 3 || f.Bonds[0].InIndex != 5 || f.Bonds[0].OutIndex != 0 || f.Bonds[1].InIndex != 4 || f.Bonds[1].OutIndex != 1 ||
                f.Bonds[2].InIndex != 3 || f.Bonds[2].OutIndex != 2) return R_UNSUPPORTED;
            b->bcj2 = true; b->nStreams = 3;
        } else if (f.NumCoders == 2 && isFilter(f.Coders[1]) && f.NumPackStreams == 1 && f.PackStreams[0] == 0 &&
                   f.NumBonds == 1 && f.Bonds[0].InIndex == 1 && f.Bonds[0].OutIndex == 0) {
            b->filter = f.Coders[1].MethodID; b->nStreams = 1; if (b->filter == M_DELTA) b->delta = props[f.Coders[1].PropsOffset] + 1u; }
        else if (f.NumCoders == 1 && f.NumPackStreams == 1) b->nStreams = 1;
        else return R_UNSUPPORTED;
        static const int packOf[3] = { 3, 2, 0 };
        for (UInt32 c = 0; c < b->nStreams; c++) {
            Stream *s = &b->s[c]; int k = b->bcj2 ? packOf[c] : 0;
            s->method = f.Coders[c].MethodID; s->in = base + db->dataPos + pack[k]; s->inSize = (size_t)(pack[k + 1] - pack[k]);
            if (un[c] > 0x40000000) return R_UNSUPPORTED;
            s->outSize = (size_t)un[c];
            if (s->method == M_LZMA2 && f.Coders[c].PropsSize != 1) return R_UNSUPPORTED;
            if (s->method == M_LZMA && f.Coders[c].PropsSize != 5) return R_UNSUPPORTED;
            if (s->method != M_LZMA2 && s->method != M_LZMA && s->method != M_COPY) return R_UNSUPPORTED;
            memcpy(s->prop, props + f.Coders[c].PropsOffset, f.Coders[c].PropsSize);
        }
        if (b->bcj2) {
            b->rc = base + db->dataPos + pack[1]; b->rcSize = (size_t)(pack[2] - pack[1]);
            if ((b->s[0].outSize & 3) || (b->s[1].outSize & 3) || b->s[0].outSize + b->s[1].outSize + b->s[2].outSize != b->size) return R_DATA;
        }
    }
    // Biggest first, so the last core is never left alone with the longest file.
    Block **order = (Block **)malloc((r->nBlocks + 1) * sizeof(Block *));
    if (!order) return R_UNSUPPORTED;
    for (UInt32 i = 0; i < r->nBlocks; i++) order[i] = &r->blocks[i];
    qsort(order, r->nBlocks, sizeof(Block *), [](const void *x, const void *y) -> int {
        size_t a = (*(Block *const *)x)->size, c = (*(Block *const *)y)->size; return a < c ? 1 : a > c ? -1 : 0; });
    bool ok = true;
    for (UInt32 i = 0; ok && i < r->nBlocks; i++) {
        Block *b = order[i];
        for (int c = (int)b->nStreams - 1; ok && c >= 0; c--) {
            Stream *s = &b->s[c];
            if (s->method == M_LZMA2 && s->outSize) ok = splitLzma2(r, b, c);
            else { Task t = { b, c, s->in, s->inSize, 0, 0 }; ok = addTask(r, t); }
        }
    }
    free(order);
    return ok ? R_OK : R_UNSUPPORTED;
}

static bool room(Run *r, Block *b) {          // memory for a block, made by whichever core starts it
    if (b->ready) return true;
    EnterCriticalSection(&b->lock);
    if (!b->ready) {
        bool ok = true;
        for (UInt32 i = 0; i < b->nStreams; i++)
            if (!(b->s[i].out = (BYTE *)VirtualAlloc(0, b->s[i].outSize + 1, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE))) ok = false;
        if (ok) InterlockedExchange(&b->ready, 1); else stop(r, R_UNSUPPORTED);
    }
    LeaveCriticalSection(&b->lock);
    return b->ready != 0;
}

static bool decode(Run *r, Task *t) {
    Stream *s = &t->b->s[t->stream]; BYTE *out = s->out + t->outAt; size_t want = t->outSize ? t->outSize : s->outSize;
    ELzmaStatus st; SizeT in;
    if (!want) return true;
    if (s->method == M_COPY) { if (t->inSize != want) return false; memcpy(out, t->in, want); did(r, want); return true; }
    if (s->method == M_LZMA) {
        SizeT outLen = want; in = t->inSize;
        if (LzmaDecode(out, &outLen, t->in, &in, s->prop, 5, LZMA_FINISH_END, &st, &A) != SZ_OK || outLen != want) return false;
        did(r, want); return true;
    }
    CLzma2Dec d; Lzma2Dec_CONSTRUCT(&d)
    if (Lzma2Dec_AllocateProbs(&d, s->prop[0], &A) != SZ_OK) { stop(r, R_UNSUPPORTED); return true; }
    d.decoder.dic = out; d.decoder.dicBufSize = want; Lzma2Dec_Init(&d);
    const BYTE *p = t->in; size_t left = t->inSize; bool ok = true;
    while (d.decoder.dicPos < want) {
        if (stopped(r)) break;
        size_t from = d.decoder.dicPos, lim = want - from > (1 << 20) ? from + (1 << 20) : want;
        in = left;
        if (Lzma2Dec_DecodeToDic(&d, lim, p, &in, LZMA_FINISH_ANY, &st) != SZ_OK || (d.decoder.dicPos == from && !in)) { ok = false; break; }
        p += in; left -= in; did(r, d.decoder.dicPos - from);
    }
    Lzma2Dec_FreeProbs(&d, &A);
    return ok;
}

static void fullPath(wchar_t *out, const wchar_t *folder, const wchar_t *name) {
    lstrcpyW(out, L"\\\\?\\"); lstrcatW(out, folder); lstrcatW(out, L"\\"); lstrcatW(out, name);
    for (wchar_t *c = out + 4; *c; c++) if (*c == '/') *c = '\\';
}
static bool goodName(const wchar_t *n) {
    if (!*n || *n == '/' || *n == '\\') return false;
    for (const wchar_t *c = n; *c; c++) {
        if (*c == ':' || *c < 32) return false;
        if (*c == '.' && c[1] == '.' && (c == n || c[-1] == '/' || c[-1] == '\\') && (!c[2] || c[2] == '/' || c[2] == '\\')) return false;
    }
    return true;
}
static bool name(Run *r, UInt32 file, wchar_t *path) {
    wchar_t n[1024];
    if (SzArEx_GetFileNameUtf16(r->db, file, 0) > 1000 || lstrlenW(r->folder) > 1000) return false;
    SzArEx_GetFileNameUtf16(r->db, file, (UInt16 *)n);
    if (!goodName(n)) return false;
    fullPath(path, r->folder, n); return true;
}
static HANDLE create(const wchar_t *path) {
    return CreateFileW(path, GENERIC_WRITE, FILE_SHARE_READ, 0, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, 0);
}

// 7-Zip rearranges some files so they pack smaller: programs by processor, sound files by delta. This puts them back.
static void unfilter(Block *b) {
    BYTE *d = b->s[0].out; size_t n = b->size; UInt32 x86 = Z7_BRANCH_CONV_ST_X86_STATE_INIT_VAL; BYTE state[DELTA_STATE_SIZE];
    switch (b->filter) {
    case M_X86: z7_BranchConvSt_X86_Dec(d, n, 0, &x86); break;
    case M_ARM: z7_BranchConv_ARM_Dec(d, n, 0); break;
    case M_ARMT: z7_BranchConv_ARMT_Dec(d, n, 0); break;
    case M_ARM64: z7_BranchConv_ARM64_Dec(d, n, 0); break;
    case M_DELTA: Delta_Init(state); Delta_Decode(state, b->delta, d, n); break;
    }
}
// Undo the filter, check every file's fingerprint and write it.
static void finish(Run *r, Block *b) {
    CBcj2Dec d; BYTE *chunk = 0; const size_t CH = 1 << 20; if (b->filter) unfilter(b);
    if (b->bcj2) {
        d.bufs[0] = b->s[2].out; d.lims[0] = d.bufs[0] + b->s[2].outSize;
        d.bufs[1] = b->s[1].out; d.lims[1] = d.bufs[1] + b->s[1].outSize;
        d.bufs[2] = b->s[0].out; d.lims[2] = d.bufs[2] + b->s[0].outSize;
        d.bufs[3] = b->rc; d.lims[3] = b->rc + b->rcSize;
        Bcj2Dec_Init(&d);
        if (!(chunk = (BYTE *)VirtualAlloc(0, CH, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE))) return stop(r, R_UNSUPPORTED);
    }
    size_t at = 0, have = 0, used = 0;
    for (UInt32 i = r->db->FolderToFile[b->index]; i < r->db->FolderToFile[b->index + 1] && !stopped(r); i++) {
        if (r->db->FileToFolder[i] != b->index) continue;
        wchar_t path[2100]; UInt64 size = SzArEx_GetFileSize(r->db, i);
        if (!name(r, i, path)) { stop(r, R_DATA); break; }
        HANDLE h = create(path);
        if (h == INVALID_HANDLE_VALUE) { DWORD e = GetLastError(); stop(r, e == ERROR_DISK_FULL ? R_FULL : R_WRITE, e); break; }
        // Taking the space first says "disk full" before anything is written.
        LARGE_INTEGER want; want.QuadPart = size;
        if (size && (!SetFilePointerEx(h, want, 0, FILE_BEGIN) || !SetEndOfFile(h))) {
            DWORD e = GetLastError(); stop(r, e == ERROR_DISK_FULL || e == ERROR_HANDLE_DISK_FULL ? R_FULL : R_WRITE, e);
        }
        want.QuadPart = 0; SetFilePointerEx(h, want, 0, FILE_BEGIN);
        UInt32 crc = CRC_INIT_VAL;
        while (size && !stopped(r)) {
            const BYTE *from; size_t n = size > CH ? CH : (size_t)size;
            if (b->bcj2) {
                if (used == have) {
                    size_t todo = b->size - at; if (todo > CH) todo = CH;
                    d.dest = chunk; d.destLim = chunk + todo;
                    if (Bcj2Dec_Decode(&d) != SZ_OK || (size_t)(d.dest - chunk) != todo) { stop(r, R_DATA); break; }
                    have = todo; used = 0;
                }
                if (n > have - used) n = have - used;
                from = chunk + used; used += n;
            } else from = b->s[0].out + at;
            crc = CrcUpdate(crc, from, n);
            DWORD wrote = 0;
            if (!WriteFile(h, from, n, &wrote, 0) || wrote != n) {
                DWORD e = GetLastError(); stop(r, e == ERROR_DISK_FULL || e == ERROR_HANDLE_DISK_FULL ? R_FULL : R_WRITE, e); break;
            }
            at += n; size -= n; did(r, n);
        }
        CloseHandle(h);
        if (!size && SzBitWithVals_Check(&r->db->CRCs, i) && CRC_GET_DIGEST(crc) != r->db->CRCs.Vals[i]) stop(r, R_DATA);
    }
    if (chunk) VirtualFree(chunk, 0, MEM_RELEASE);
}

static void drop(Block *b) {
    for (UInt32 i = 0; i < b->nStreams; i++) if (b->s[i].out) { VirtualFree(b->s[i].out, 0, MEM_RELEASE); b->s[i].out = 0; }
}

static DWORD WINAPI core(void *x) {
    Run *r = (Run *)x;
    for (;;) {
        LONG i = InterlockedIncrement(&r->next) - 1;
        if (i >= r->nTasks || stopped(r)) return 0;
        Task *t = &r->tasks[i];
        if (!room(r, t->b)) return 0;
        if (!decode(r, t)) { stop(r, R_DATA); return 0; }
        if (InterlockedDecrement(&t->b->left) == 0) { if (!stopped(r)) finish(r, t->b); drop(t->b); }
    }
}

static bool makeFolder(wchar_t *path) {      // and the folders above it
    if (CreateDirectoryW(path, 0) || GetLastError() == ERROR_ALREADY_EXISTS) return true;
    if (GetLastError() != ERROR_PATH_NOT_FOUND) return false;
    wchar_t *cut = 0;
    for (wchar_t *c = path + 7; *c; c++) if (*c == '\\' && c[1]) cut = c;
    if (!cut) return false;
    *cut = 0; bool ok = makeFolder(path); *cut = '\\';
    return ok && (CreateDirectoryW(path, 0) || GetLastError() == ERROR_ALREADY_EXISTS);
}

Result PackageUnpack(Package *p, const wchar_t *folder, Work *w) {
    Run r; memset(&r, 0, sizeof r); r.p = p; r.db = (CSzArEx *)p->db; r.folder = folder; r.w = w;
    w->doneKb = 0; w->totalKb = (LONG)(p->unpacked / 1024 * 2) + 1; w->error = 0;
    Result res = plan(&r);
    if (res == R_OK) {
        wchar_t path[2100]; fullPath(path, folder, L""); path[lstrlenW(path) - 1] = 0;
        if (!makeFolder(path)) stop(&r, GetLastError() == ERROR_DISK_FULL ? R_FULL : R_WRITE, GetLastError());
        // Folders and empty files first.
        for (UInt32 i = 0; i < r.db->NumFiles && !stopped(&r); i++) {
            bool dir = SzArEx_IsDir(r.db, i); UInt32 f = r.db->FileToFolder[i];
            if (!name(&r, i, path)) { stop(&r, R_DATA); break; }
            if (!dir) { wchar_t *cut = wcsrchr(path, '\\'); wchar_t keep = *cut; *cut = 0; bool ok = makeFolder(path); *cut = keep; if (!ok) stop(&r, R_WRITE, GetLastError()); }
            else if (!makeFolder(path)) stop(&r, R_WRITE, GetLastError());
            if (!dir && f == (UInt32)-1) { HANDLE h = create(path); if (h == INVALID_HANDLE_VALUE) stop(&r, R_WRITE, GetLastError()); else CloseHandle(h); }
        }
        SYSTEM_INFO si; GetSystemInfo(&si);
        int n = (int)si.dwNumberOfProcessors; if (n < 1) n = 1; if (n > 12) n = 12;
        HANDLE th[12]; int got = 0;
        for (int i = 0; i < n - 1; i++) if ((th[got] = CreateThread(0, 1 << 18, core, &r, 0, 0)) != 0) got++;
        core(&r);
        if (got) WaitForMultipleObjects(got, th, TRUE, INFINITE);
        for (int i = 0; i < got; i++) CloseHandle(th[i]);
        res = (Result)r.failed;
    }
    for (UInt32 i = 0; r.blocks && i < r.nBlocks; i++) { drop(&r.blocks[i]); DeleteCriticalSection(&r.blocks[i].lock); }
    free(r.blocks); free(r.tasks);
    return res;
}
