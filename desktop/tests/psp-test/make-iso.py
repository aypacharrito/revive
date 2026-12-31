import pycdlib,sys
from io import BytesIO
iso=pycdlib.PyCdlib(); iso.new(sys_ident='PSP GAME',vol_ident='REVIVETEST')
def add(p,b): iso.add_fp(BytesIO(b),len(b),p)
iso.add_directory('/PSP_GAME'); iso.add_directory('/PSP_GAME/SYSDIR')
add('/UMD_DATA.BIN;1',b'REVI-00001|0000000000000001|0001|G              |')
add('/PSP_GAME/PARAM.SFO;1',open(sys.argv[1]+'/PARAM.SFO','rb').read())
add('/PSP_GAME/SYSDIR/EBOOT.BIN;1',open(sys.argv[1]+'/EBOOT.BIN','rb').read())
iso.write(sys.argv[2]); iso.close()
