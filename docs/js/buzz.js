// Vibration für die Finger an diesem Gerät. Android-Browser können das, Safari am iPhone nicht.
// Millisekunden: an, aus, an … rank: Ein schwächeres Zeichen schneidet ein stärkeres nicht ab.
const SIGNS = {
  shot: { rank: 1, ms: [18] },
  box: { rank: 2, ms: [30, 50, 30] },
  blast: { rank: 2, ms: [60] },
  hit: { rank: 3, ms: [70, 40, 110] },
  lost: { rank: 4, ms: [180, 60, 260] },
};
const NEAR = 4.5;                                  // Kacheln: so nah spürt man eine Mine

/** Was in diesen Ereignissen spürt, wer den Panzer me fährt? Das stärkste Zeichen, sonst null. */
export function signFor(events, isMine, me = null) {
  let best = null;
  for (const e of events) {
    let k = null;
    if (e.type === 'kill' && e.kind === 'p' && isMine(e.id)) k = 'lost';
    else if (e.type === 'kill' && e.kind === 'e' && e.by?.kind === 'p' && isMine(e.by.id)) k = 'hit';
    else if (e.type === 'boxtake' && isMine(e.id)) k = 'box';
    else if (e.type === 'explode' && me?.alive && Math.hypot(e.x - me.x, e.y - me.y) < NEAR) k = 'blast';
    else if (e.type === 'fire' && e.owner.kind === 'p' && isMine(e.owner.id)) k = 'shot';
    if (k && (!best || SIGNS[k].rank > SIGNS[best].rank)) best = k;
  }
  return best;
}

export function createBuzz(vibrate = globalThis.navigator?.vibrate?.bind(globalThis.navigator), now = () => performance.now()) {
  let rank = 0, until = 0;
  return {
    able: typeof vibrate === 'function',
    give(name) {
      const s = SIGNS[name], t = now();
      if (!s || typeof vibrate !== 'function' || (s.rank < rank && t < until)) return false;
      rank = s.rank;
      until = t + s.ms.reduce((a, b) => a + b, 0);
      try { return !!vibrate(s.ms); } catch { return false; }
    },
  };
}
