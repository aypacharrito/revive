import { createControls } from './controls.mjs';
import { createMoments } from './moments.mjs';
const $ = id => document.getElementById(id), native = window.play, canvas = $('screen'), menu = $('menu');
let engine, running = false, sound = true, writing = Promise.resolve(), later = 0, noted = 0;
const moments = createMoments();
const wait = time => new Promise(done => setTimeout(done, time));
const controls = createControls({ press: (name, player) => engine.press(name, player), release: (name, player) => engine.release(name, player), menu: () => pause(menu.hidden) });

/** Whole steps only, so every pixel of the game is the same size. */
function fit() {
  const scale = devicePixelRatio, { width, height } = canvas.game, room = Math.min(innerWidth * scale / width, innerHeight * scale / height), step = Math.max(1, Math.floor(room));
  canvas.style.width = `${width * step / scale}px`; canvas.style.height = `${height * step / scale}px`;
}
function note(text) { $('note').textContent = text; $('note').hidden = false; clearTimeout(noted); noted = setTimeout(() => { $('note').hidden = true; }, 5000); }
/** One save at a time, in order. */
function keep() {
  clearTimeout(later); later = 0;
  const value = engine.keep();
  writing = writing.then(() => native.save(value)).catch(() => note('Your game could not be saved. Check that this PC has free space.'));
  return writing;
}
const keepSoon = () => { if (!later) later = setTimeout(() => { if (running) keep(); }, 1000); };
function pause(on) {
  if (!engine || on === !menu.hidden) return;
  menu.hidden = !on; document.body.classList.toggle('playing', !on); controls.pause(on);
  if (on) { keep(); engine.pause(); running = false; $('back').disabled = !moments.any; $('resume').focus(); }
  else { document.activeElement?.blur(); engine.resume(); running = true; }
}
const setSound = on => { sound = on; engine.volume(on ? 1 : 0); $('sound').setAttribute('aria-pressed', on); };
const choices = [...menu.querySelectorAll('button')];
const step = by => { const open = choices.filter(button => !button.disabled); open[(open.indexOf(document.activeElement) + by + open.length) % open.length].focus(); };
const actions = {
  resume: () => pause(false),
  back: () => { const spot = moments.back(); if (!spot) return; pause(false); if (!engine.goTo(spot)) note('Could not go back.'); keepSoon(); },
  restart: () => { moments.clear(); pause(false); engine.restart(); },
  fullscreen: () => native.fullscreen(),
  sound: () => { setSound(!sound); native.sound(sound); },
  exit: () => native.exit()
};
for (const button of choices) button.addEventListener('click', () => actions[button.id]());
addEventListener('keydown', event => {
  if (event.code === 'F11') { event.preventDefault(); if (!event.repeat) native.fullscreen(); return; }
  if (event.code === 'Escape') { event.preventDefault(); if (!event.repeat) pause(menu.hidden); return; }
  if (!menu.hidden) { if (event.code === 'ArrowDown') step(1); else if (event.code === 'ArrowUp') step(-1); else return; event.preventDefault(); return; }
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  if (controls.key(event.code, true)) event.preventDefault();
});
addEventListener('keyup', event => controls.key(event.code, false));
addEventListener('blur', () => controls.pause(!menu.hidden));
addEventListener('resize', () => { if (canvas.game) fit(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
native.onScreen(on => $('fullscreen').setAttribute('aria-pressed', on));
native.onFlush(async () => { try { await keep(); } finally { native.flushed(); } });
function watchPads() {
  const { fresh, lost } = controls.poll(navigator.getGamepads());
  if (lost && running) { pause(true); note('Controller disconnected'); }
  if (!menu.hidden) { if (fresh.has('Down')) step(1); if (fresh.has('Up')) step(-1); if (fresh.has('A') || fresh.has('Start')) document.activeElement?.click?.(); else if (fresh.has('B')) pause(false); }
  requestAnimationFrame(watchPads);
}
const HELP = { nes: [['Move', 'Arrows'], ['A', 'X'], ['B', 'Z'], ['Start', 'Enter'], ['Select', 'Backspace'], ['Player 2', 'Second controller'], ['Menu', 'Esc']], gb: [['Move', 'Arrows'], ['A', 'X'], ['B', 'Z'], ['Start', 'Enter'], ['Select', 'Backspace'], ['Menu', 'Esc']], gba: [['Move', 'Arrows'], ['A', 'X'], ['B', 'Z'], ['L', 'A'], ['R', 'S'], ['Start', 'Enter'], ['Select', 'Backspace'], ['Menu', 'Esc']] };
async function open() {
  const game = await native.boot();
  document.title = game.title; $('title').textContent = game.title;
  for (const [name, key] of HELP[game.kind] || HELP.gb) { const row = document.createElement('div'), term = document.createElement('dt'), value = document.createElement('dd'); term.textContent = name; value.textContent = key; row.append(term, value); $('keys').append(row); }
  $('fullscreen').setAttribute('aria-pressed', game.fullscreen);
  const openGame = game.kind === 'nes' ? (await import('./nes.mjs')).openNes : (await import('./gameboy.mjs')).openGameBoy;
  controls.players(game.kind === 'nes' ? 2 : 1);
  engine = await openGame({ canvas, game, onSave: keepSoon, onCrash: () => note('This game stopped. Press Esc, then Start from the title.') });
  let frames = 0;
  canvas.game = engine.size;
  fit(); setSound(game.sound);
  await new Promise(done => { const tick = () => ++frames > 5 ? done() : requestAnimationFrame(tick); tick(); });
  canvas.hidden = false; document.body.classList.add('playing'); running = true;
  await native.ready();
  setInterval(() => { if (running) keep(); }, 30000);
  setInterval(() => { if (running) moments.add(engine.mark()); }, 1000);
  requestAnimationFrame(watchPads);
}
open().catch(async error => { console.error(error); await wait(0); native.failed(); });
