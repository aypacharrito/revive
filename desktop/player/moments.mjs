/** Remembers the last minute of a game, one moment a second, so a person can go back after a mistake. */
export function createMoments({ most = 60, back = 5 } = {}) {
  let list = [];
  return {
    add(spot) { if (spot) { list.push(spot); if (list.length > most) list.shift(); } },
    /** The moment about five seconds before now. Asking again goes back further. Null when there is nothing earlier. */
    back() { if (!list.length) return null; const at = Math.max(0, list.length - back), spot = list[at]; list = list.slice(0, at); return spot; },
    clear() { list = []; },
    get any() { return list.length > 0; }
  };
}
