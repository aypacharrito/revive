/** Turns keys and controllers into the console's buttons. Each source keeps its own list, so letting go of one never releases the other. */
export const KEYS = Object.freeze({ ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', KeyX: 'A', KeyZ: 'B', KeyA: 'L', KeyS: 'R', Enter: 'Start', NumpadEnter: 'Start', Backspace: 'Select' });
const PAD = Object.freeze({ 0: 'A', 1: 'B', 2: 'B', 3: 'A', 4: 'L', 5: 'R', 6: 'L', 7: 'R', 8: 'Select', 9: 'Start', 12: 'Up', 13: 'Down', 14: 'Left', 15: 'Right' });
const GUIDE = 16, STICK = 0.5, HOLD = 600;
export function readPad(pad) {
  const held = new Set();
  if (!pad?.connected) return held;
  pad.buttons.forEach((button, at) => { if (PAD[at] && (button.pressed || button.value > STICK)) held.add(PAD[at]); });
  const [x = 0, y = 0] = pad.axes || [];
  if (x < -STICK) held.add('Left'); if (x > STICK) held.add('Right'); if (y < -STICK) held.add('Up'); if (y > STICK) held.add('Down');
  return held;
}
export function createControls({ press, release, menu, now = () => performance.now() }) {
  const sources = new Map(), down = new Set(), swallowed = new Map(), pads = new Map();
  let paused = false, most = 1;
  /** With two players, the keyboard and the first controller are player one and the next controller is player two. */
  const playerOf = id => id === 'keys' || most === 1 ? 1 : Math.min(most, Math.max(1, [...pads.keys()].sort().indexOf(id) + 1));
  function apply() {
    const wanted = new Set();
    if (!paused) for (const [id, held] of sources) for (const name of held) wanted.add(`${playerOf(id)} ${name}`);
    const say = (tell, item) => { const [player, name] = item.split(' '); tell(name, Number(player)); };
    for (const item of down) if (!wanted.has(item)) { down.delete(item); say(release, item); }
    for (const item of wanted) if (!down.has(item)) { down.add(item); say(press, item); }
  }
  function key(code, isDown) {
    const name = KEYS[code];
    if (!name) return false;
    if (!sources.has('keys')) sources.set('keys', new Set());
    if (isDown) { if (!paused) sources.get('keys').add(name); } else sources.get('keys').delete(name);
    apply();
    return true;
  }
  /** Reads every controller once. In the menu it returns the buttons that were just pressed. */
  function poll(list) {
    const fresh = new Set(), seen = new Set();
    for (const pad of list) {
      if (!pad?.connected) continue;
      const id = `pad${pad.index}`, held = readPad(pad), last = pads.get(id) || { held: new Set(), guide: false, both: 0 };
      seen.add(id);
      for (const name of held) if (!last.held.has(name)) fresh.add(name);
      const guide = !!pad.buttons[GUIDE]?.pressed, both = held.has('Start') && held.has('Select') && !held.has('A') && !held.has('B');
      const since = both ? last.both || now() : 0;
      if ((guide && !last.guide) || (both && last.both !== Infinity && now() - since >= HOLD)) { menu(); pads.set(id, { held, guide, both: both ? Infinity : 0 }); }
      else pads.set(id, { held, guide, both: since });
      // A button that was down when the menu closed does nothing in the game until it is let go.
      const quiet = swallowed.get(id) || new Set();
      for (const name of quiet) if (!held.has(name)) quiet.delete(name);
      sources.set(id, new Set([...held].filter(name => !quiet.has(name))));
    }
    let lost = false;
    for (const id of [...pads.keys()]) if (!seen.has(id)) { pads.delete(id); sources.delete(id); swallowed.delete(id); lost = true; }
    apply();
    return { fresh, lost };
  }
  function pause(on) {
    paused = on;
    sources.get('keys')?.clear();
    if (!on) for (const [id, { held }] of pads) swallowed.set(id, new Set(held));
    if (!on) for (const id of pads.keys()) sources.set(id, new Set());
    apply();
  }
  return { key, poll, pause, down, players: count => { most = count; } };
}
