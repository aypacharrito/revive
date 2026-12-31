/** Plays the samples the game makes, in order. It holds a tenth of a second at most, so sound never falls behind the picture. */
const SIZE = 8192, MOST = 4800;
class NesSound extends AudioWorkletProcessor {
  constructor() {
    super();
    this.held = [new Float32Array(SIZE), new Float32Array(SIZE)]; this.from = 0; this.count = 0; this.last = [0, 0]; this.filling = true;
    this.port.onmessage = ({ data }) => {
      const length = data[0].length;
      for (let at = 0; at < length; at++) for (const side of [0, 1]) this.held[side][(this.from + this.count + at) % SIZE] = data[side][at];
      this.count += length;
      if (this.count > MOST) { const over = this.count - MOST / 2; this.from = (this.from + over) % SIZE; this.count -= over; }
    };
  }
  process(_inputs, [out]) {
    // After running dry it waits for a little sound first, so it does not crackle.
    if (this.filling && this.count < 1200) this.count || (this.last = [0, 0]); else this.filling = false;
    for (let at = 0; at < out[0].length; at++) {
      if (!this.filling && this.count) { for (const side of [0, 1]) this.last[side] = this.held[side][this.from]; this.from = (this.from + 1) % SIZE; this.count--; }
      else { this.filling = true; for (const side of [0, 1]) this.last[side] *= 0.995; }
      for (const side of [0, 1]) if (out[side]) out[side][at] = this.last[side];
    }
    return true;
  }
}
registerProcessor('nes-sound', NesSound);
