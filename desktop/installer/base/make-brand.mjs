#!/usr/bin/env node
// Turns an app's brand.json and logo into brand.txt, which the installer reads. Run it after changing either:
//   node installer/base/make-brand.mjs installer/revive
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dir = resolve(process.argv[2] || '.'), check = process.argv.includes('--check');
const brand = JSON.parse(readFileSync(join(dir, 'brand.json'), 'utf8'));
const r = n => String(Math.round(n * 1000) / 1000);

// An SVG path becomes only M, L, C and Z, all absolute.
export function flatten(d) {
  const t = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi); let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, px = 0, py = 0, out = '', was = '';
  const n = () => { const v = Number(t[i++]); if (!Number.isFinite(v)) throw new Error('Bad path near ' + t.slice(i - 3, i + 2).join(' ')); return v; };
  const L = (a, b) => { out += `L${r(a)} ${r(b)}`; x = a; y = b; };
  const C = (a, b, c, e, f, g) => { out += `C${r(a)} ${r(b)} ${r(c)} ${r(e)} ${r(f)} ${r(g)}`; px = c; py = e; x = f; y = g; };
  while (i < t.length) {
    if (/[a-z]/i.test(t[i])) cmd = t[i++];
    const rel = cmd === cmd.toLowerCase(), ox = rel ? x : 0, oy = rel ? y : 0, c = cmd.toUpperCase();
    if (c === 'M') { x = ox + n(); y = oy + n(); sx = x; sy = y; out += `M${r(x)} ${r(y)}`; was = 'M'; cmd = rel ? 'l' : 'L'; continue; }
    if (c === 'L') L(ox + n(), oy + n());
    else if (c === 'H') L(ox + n(), y);
    else if (c === 'V') L(x, oy + n());
    else if (c === 'C') C(ox + n(), oy + n(), ox + n(), oy + n(), ox + n(), oy + n());
    else if (c === 'S') { const s = was === 'C' || was === 'S', a = s ? 2 * x - px : x, b = s ? 2 * y - py : y; C(a, b, ox + n(), oy + n(), ox + n(), oy + n()); }
    else if (c === 'Q' || c === 'T') {
      let a, b; if (c === 'Q') { a = ox + n(); b = oy + n(); } else { const s = was === 'Q' || was === 'T'; a = s ? 2 * x - px : x; b = s ? 2 * y - py : y; }
      const f = ox + n(), g = oy + n(); C(x + (a - x) * 2 / 3, y + (b - y) * 2 / 3, f + (a - f) * 2 / 3, g + (b - g) * 2 / 3, f, g); px = a; py = b;
    } else if (c === 'A') arc(n(), n(), n(), n(), n(), ox + n(), oy + n());
    else if (c === 'Z') { out += 'Z'; x = sx; y = sy; }
    else throw new Error('Unknown path command ' + cmd);
    was = c;
  }
  return out;
  function arc(rx, ry, rot, large, sweep, ex, ey) {
    rx = Math.abs(rx); ry = Math.abs(ry); if (!rx || !ry) return L(ex, ey); if (ex === x && ey === y) return;
    const p = rot * Math.PI / 180, co = Math.cos(p), si = Math.sin(p), dx = (x - ex) / 2, dy = (y - ey) / 2, a = co * dx + si * dy, b = -si * dx + co * dy;
    const big = a * a / (rx * rx) + b * b / (ry * ry); if (big > 1) { rx *= Math.sqrt(big); ry *= Math.sqrt(big); }
    const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * b * b - ry * ry * a * a) / (rx * rx * b * b + ry * ry * a * a)));
    const cx = k * rx * b / ry, cy = -k * ry * a / rx, mx = co * cx - si * cy + (x + ex) / 2, my = si * cx + co * cy + (y + ey) / 2;
    const from = Math.atan2((b - cy) / ry, (a - cx) / rx); let turn = Math.atan2((-b - cy) / ry, (-a - cx) / rx) - from;
    if (sweep && turn < 0) turn += 2 * Math.PI; if (!sweep && turn > 0) turn -= 2 * Math.PI;
    const parts = Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-9), step = turn / parts, h = 4 / 3 * Math.tan(step / 4);
    const at = (u, v) => [mx + co * rx * u - si * ry * v, my + si * rx * u + co * ry * v];
    for (let j = 0; j < parts; j++) {
      const s = from + j * step, e = s + step, c1 = at(Math.cos(s) - h * Math.sin(s), Math.sin(s) + h * Math.cos(s)), c2 = at(Math.cos(e) + h * Math.sin(e), Math.sin(e) - h * Math.cos(e)), end = j === parts - 1 ? [ex, ey] : at(Math.cos(e), Math.sin(e));
      C(...c1, ...c2, ...end);
    }
  }
}

const hex = v => { const m = /^#?([0-9a-f]{6})$/i.exec(v); if (!m) throw new Error('Not a color: ' + v); return m[1].toLowerCase(); };
const order = ['page', 'raised', 'hover', 'text', 'second', 'accent', 'accentHover', 'onAccent'];
const lum = h => { const c = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
const contrast = (a, b) => { const [x, y] = [lum(hex(a)), lum(hex(b))].sort((p, q) => q - p); return (x + .05) / (y + .05); };
for (const theme of ['dark', 'light']) {
  const c = brand[theme];
  for (const [a, b] of [['text', 'page'], ['second', 'page'], ['text', 'raised'], ['text', 'hover'], ['onAccent', 'accent'], ['onAccent', 'accentHover']])
    if (contrast(c[a], c[b]) < 4.5) throw new Error(`${theme}: ${a} on ${b} is ${contrast(c[a], c[b]).toFixed(2)} to 1. It needs 4.5.`);
}
const lines = [`name=${brand.name}`, `box=${brand.logo.box}`, `fill=${brand.logo.fill}`];
for (const theme of ['dark', 'light']) lines.push(`${theme}=${order.map(k => hex(brand[theme][k])).join(' ')}`);
for (const s of brand.logo.shapes) lines.push(`shape=${hex(s.dark)} ${hex(s.light)} ${s.progress ? 1 : 0} ${flatten(s.path)}`);
for (const lang of ['en', 'es']) for (const [k, v] of Object.entries(brand.words?.[lang] || {})) lines.push(`${lang}.${k}=${v}`);
const text = lines.join('\n') + '\n', file = join(dir, 'brand.txt');
if (check) { if (readFileSync(file, 'utf8').replace(/\r/g, '') !== text) { console.error('brand.txt is old. Run make-brand.mjs.'); process.exit(1); } }
else { writeFileSync(file, text); console.log('Wrote ' + file); }
