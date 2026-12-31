'use strict';
/** Where the window was, so it opens there again. A place on a screen that is gone is moved to one that exists. */
const fs = require('node:fs');
const SMALLEST = Object.freeze({ width: 960, height: 650 });
const NORMAL = Object.freeze({ width: 1440, height: 900 });
const number = value => Number.isFinite(value) && Math.abs(value) < 100000;
const shared = (a, b) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
/** `screens` are the usable areas, the main one first. */
function fitPlace(saved, screens) {
  const good = saved && ['x', 'y', 'width', 'height'].every(key => number(saved[key])) && saved.width >= 100 && saved.height >= 100;
  if (!good || !screens.length) return { ...NORMAL, maximized: !!saved?.maximized };
  const screen = screens.reduce((best, next) => shared(saved, next) > shared(saved, best) ? next : best, screens[0]);
  const lost = !shared(saved, screen);
  const width = Math.round(Math.max(SMALLEST.width, Math.min(saved.width, screen.width))), height = Math.round(Math.max(SMALLEST.height, Math.min(saved.height, screen.height)));
  const inside = (value, from, size, own) => Math.round(Math.max(from, Math.min(value, from + size - own)));
  return {
    width, height, maximized: !!saved.maximized,
    x: lost ? Math.round(screen.x + Math.max(0, screen.width - width) / 2) : inside(saved.x, screen.x, screen.width, width),
    y: lost ? Math.round(screen.y + Math.max(0, screen.height - height) / 2) : inside(saved.y, screen.y, screen.height, height)
  };
}
function readPlace(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }
function keepPlace(window, file, delay = 400) {
  let timer;
  const save = () => {
    clearTimeout(timer);
    if (window.isDestroyed()) return;
    const text = JSON.stringify({ ...window.getNormalBounds(), maximized: window.isMaximized() });
    try { fs.writeFileSync(`${file}.new`, text); fs.renameSync(`${file}.new`, file); } catch { /* The place of a window is never worth an error. */ }
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(save, delay); };
  for (const event of ['resize', 'move', 'maximize', 'unmaximize']) window.on(event, soon);
  window.on('close', save);
}
/** Says if the page may start again. The third crash within a minute asks the person instead. */
function createCrashGuard(now = Date.now, most = 2, within = 60000) {
  let times = [];
  return () => { times = times.filter(time => now() - time < within); times.push(now()); return times.length <= most; };
}
/** One number for the taskbar: how far all downloads are together. -1 takes the bar away. */
function overall(jobs) {
  const busy = jobs.filter(job => ['queued', 'downloading'].includes(job.status));
  if (!busy.length) return -1;
  const known = busy.filter(job => job.total > 0), total = known.reduce((sum, job) => sum + job.total, 0);
  return total ? Math.min(1, known.reduce((sum, job) => sum + job.bytes, 0) / total) : 2;
}
module.exports = { SMALLEST, fitPlace, readPlace, keepPlace, createCrashGuard, overall };
