'use strict';
/** Windows refuses to swap a file in while a virus scanner or a backup program is reading it, usually for a few
 *  milliseconds. Wait a moment and try again, so a save is not lost to that. */
const TR=(...a)=>{try{require('node:fs').appendFileSync(process.env.REVIVE_TRACE,`TRACE ${new Date().toISOString().slice(14,23)} ${process.pid} ${a.join(' ')}\n`);}catch{}};
const fs = require('node:fs');
const nap = time => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, time);
function steadyRename(from, to, { rename = fs.renameSync, limit = 1500 } = {}) {
  for (let waited = 0, step = 10; ; step = Math.min(step * 2, 200)) {
    try { return rename(from, to); }
    catch (error) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || waited >= limit) throw error;
      if (process.env.REVIVE_TRACE) TR('rename',error.code,waited);
      nap(step); waited += step;
    }
  }
}
module.exports = { steadyRename };
