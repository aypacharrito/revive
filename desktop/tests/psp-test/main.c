/* A small game made to test REVIVE with: the screen shows one color, and each press of Cross, or left and right, changes it.
 * It keeps the color in a file on the memory stick, so saves can be tested too. Free to use by anyone (CC0). */
#include <pspkernel.h>
#include <pspdisplay.h>
#include <pspctrl.h>
PSP_MODULE_INFO("REVIVE Test", 0, 1, 0);
PSP_MAIN_THREAD_ATTR(PSP_THREAD_ATTR_USER);
#define SCREEN ((unsigned int *)0x44000000)
static const unsigned int colors[4] = { 0xff2020d0, 0xff20c040, 0xffd06020, 0xff20c0e0 };
static const char *place = "ms0:/PSP/SAVEDATA/REVIVETEST/color.bin";
int main(void) {
  unsigned char at = 0; int file, x, y; unsigned int before = 0; SceCtrlData pad;
  sceIoMkdir("ms0:/PSP", 0777); sceIoMkdir("ms0:/PSP/SAVEDATA", 0777); sceIoMkdir("ms0:/PSP/SAVEDATA/REVIVETEST", 0777);
  file = sceIoOpen(place, PSP_O_RDONLY, 0); if (file >= 0) { sceIoRead(file, &at, 1); sceIoClose(file); }
  sceDisplaySetMode(0, 480, 272); sceDisplaySetFrameBuf(SCREEN, 512, PSP_DISPLAY_PIXEL_FORMAT_8888, PSP_DISPLAY_SETBUF_NEXTFRAME);
  sceCtrlSetSamplingCycle(0); sceCtrlSetSamplingMode(PSP_CTRL_MODE_ANALOG);
  for (;;) {
    for (y = 0; y < 272; y++) for (x = 0; x < 480; x++) SCREEN[y * 512 + x] = (x / 40 + y / 34) & 1 ? colors[at & 3] : colors[at & 3] ^ 0x00303030;
    sceDisplayWaitVblankStart(); sceCtrlPeekBufferPositive(&pad, 1);
    unsigned int fresh = pad.Buttons & ~before; before = pad.Buttons;
    if (fresh & (PSP_CTRL_CROSS | PSP_CTRL_RIGHT)) at = (at + 1) & 3; else if (fresh & PSP_CTRL_LEFT) at = (at + 3) & 3; else continue;
    file = sceIoOpen(place, PSP_O_WRONLY | PSP_O_CREAT | PSP_O_TRUNC, 0777); if (file >= 0) { sceIoWrite(file, &at, 1); sceIoClose(file); }
  }
}
