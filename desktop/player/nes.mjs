/** NES games, played by JSNES. It offers the player the same few actions as the Game Boy engine. */
const WIDTH = 256, HEIGHT = 240, RATE = 60.0988, RAM = 0x6000, RAM_SIZE = 0x2000;
const BUTTONS = { A: 0, B: 1, Select: 2, Start: 3, Up: 4, Down: 5, Left: 6, Right: 7 };
const script = src => new Promise((done, failed) => { const tag = document.createElement('script'); tag.src = src; tag.onload = done; tag.onerror = failed; document.head.append(tag); });
/** How many pictures are due. After a long wait the game goes on from where it was instead of racing to catch up. */
export function dueFrames(owed, passed) { const total = owed + Math.min(passed, 100) * RATE / 1000, frames = Math.floor(total); return { frames, owed: total - frames }; }
async function speaker() {
  const context = new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 }), gain = context.createGain();
  await context.audioWorklet.addModule('nes-sound.mjs');
  const out = new AudioWorkletNode(context, 'nes-sound', { outputChannelCount: [2] });
  out.connect(gain).connect(context.destination);
  let left = new Float32Array(1024), right = new Float32Array(1024), count = 0;
  return {
    sample(l, r) { if (count < left.length) { left[count] = l; right[count++] = r; } },
    send() { if (count) out.port.postMessage([left.slice(0, count), right.slice(0, count)]); count = 0; },
    volume: value => { gain.gain.value = value; }, pause: () => context.suspend(), resume: () => context.resume()
  };
}
export async function openNes({ canvas, game, onSave, onCrash }) {
  await script('engine/jsnes.js');
  const { NES } = globalThis.jsnes;
  // A PC without a sound device still plays.
  const sound = await speaker().catch(() => null);
  canvas.width = WIDTH; canvas.height = HEIGHT;
  const paint = canvas.getContext('2d', { alpha: false }), picture = paint.createImageData(WIDTH, HEIGHT), pixels = new Uint32Array(picture.data.buffer);
  const nes = new NES({
    onFrame: frame => { for (let at = 0; at < pixels.length; at++) pixels[at] = 0xff000000 | frame[at]; },
    onAudioSample: sound ? sound.sample : null, sampleRate: 48000, onBatteryRamWrite: () => { if (nes.rom?.batteryRam) onSave(); }
  });
  const rom = new Uint8Array(game.game);
  let save = game.save?.length ? new Uint8Array(game.save) : null, running = false, last = 0, owed = 0;
  const useSave = () => { if (nes.rom.batteryRam && save) nes.cpu.mem.set(save.subarray(0, RAM_SIZE), RAM); };
  const readSave = () => nes.rom.batteryRam ? Uint8Array.from(nes.cpu.mem.slice(RAM, RAM + RAM_SIZE)) : null;
  nes.loadROM(rom); useSave();
  if (game.spot) { try { nes.fromJSON(JSON.parse(new TextDecoder().decode(game.spot))); } catch { nes.loadROM(rom); useSave(); } }
  function step(now) {
    if (!running) return;
    const due = dueFrames(owed, now - last);
    last = now; owed = due.owed;
    try { for (let frame = 0; frame < due.frames; frame++) { nes.frame(); sound?.send(); } }
    catch { running = false; onCrash(); return; }
    if (due.frames) paint.putImageData(picture, 0, 0);
    requestAnimationFrame(step);
  }
  const resume = () => { if (running || nes.crashed) return; running = true; owed = 0; last = performance.now(); sound?.resume(); requestAnimationFrame(step); };
  nes.frame(); sound?.send(); paint.putImageData(picture, 0, 0); resume();
  return {
    size: { width: WIDTH, height: HEIGHT },
    press: (name, player) => { if (name in BUTTONS) nes.buttonDown(player, BUTTONS[name]); },
    release: (name, player) => { if (name in BUTTONS) nes.buttonUp(player, BUTTONS[name]); },
    pause() { running = false; sound?.pause(); }, resume,
    restart() { save = readSave(); running = false; nes.loadROM(rom); useSave(); resume(); },
    volume: value => sound?.volume(value),
    mark: () => nes.crashed ? null : new TextEncoder().encode(JSON.stringify(nes)),
    goTo(spot) { nes.fromJSON(JSON.parse(new TextDecoder().decode(spot))); return true; },
    keep: () => ({ save: readSave(), spot: nes.crashed ? null : new TextEncoder().encode(JSON.stringify(nes)) })
  };
}
