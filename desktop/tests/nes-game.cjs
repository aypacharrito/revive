'use strict';
/** A tiny NES game made here for the tests. The whole screen is one color. A on controller one makes it red, A on controller two makes it green, and the color is its save. */
function nesGame({ board = 0, battery = true } = {}) {
  const code = Buffer.alloc(16384, 0xea);
  Buffer.from('78d8a2ff9a' + '2c022010fb'.repeat(3) + 'a93f8d0620a9008d0620' + 'ad0060293f8d0720' + 'a93f8d0620a9008d0620' + 'a9018d1640a9008d1640' + 'ad16402901f005a9168d0060' + 'ad17402901f005a92a8d0060' + '4c0fc0', 'hex').copy(code);
  code.writeUInt16LE(0xc000, 0x3ffa); code.writeUInt16LE(0xc000, 0x3ffc); code.writeUInt16LE(0xc000, 0x3ffe);
  const head = Buffer.alloc(16); head.write('NES\x1a', 0, 'latin1'); head[4] = 1; head[5] = 1; head[6] = (battery ? 2 : 0) | (board & 15) << 4; head[7] = board & 0xf0;
  return Buffer.concat([head, code, Buffer.alloc(8192)]);
}
module.exports = { nesGame };
