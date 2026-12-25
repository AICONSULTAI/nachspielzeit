// Die 100 Einsätze (Bauplan: notizen/SPEC.md). Fertige Karte: 17 Zeilen à 22 Zeichen.
// . Boden, # Holzblock, H hoher Holzblock, x Kork, o Loch, 1-4 Startplätze der Spieler,
// B A T Y P G V W K Feindpanzer (types.js), kleingeschrieben nur ab 3 Spielern.
import { ENEMY, TYPE_OF } from './types.js';

const W = 22, H = 17;

// Felder als Striche: [Zeichen, Spalte, Zeile, Breite, Höhe]; Feinde als 'Zeichen Spalte Zeile'
const F = (strokes, foes) => ({ strokes, foes });
const FIELDS = [
  F([['#', 6, 5, 1, 7], ['H', 15, 4, 1, 4], ['#', 15, 9, 1, 4]], 'B 18 8, b 18 3, b 18 13'),
  F([['#', 5, 4, 5, 1], ['x', 10, 4, 2, 1], ['x', 10, 12, 2, 1], ['#', 12, 12, 5, 1]], 'A 17 4, a 18 13, a 19 8'),
  F([['H', 5, 3, 1, 4], ['#', 6, 3, 3, 1], ['#', 10, 7, 2, 3], ['#', 13, 13, 3, 1], ['H', 16, 10, 1, 4]], 'B 19 8, A 16 3, A 19 13, a 13 5, b 19 2'),
  F([['#', 10, 2, 2, 4], ['x', 10, 6, 2, 1], ['x', 10, 10, 2, 1], ['#', 10, 11, 2, 4], ['H', 5, 7, 1, 3], ['H', 16, 7, 1, 3]], 'A 14 3, A 14 13, B 19 5, B 19 11, a 13 8, a 18 8'),
  F([['#', 4, 5, 7, 1], ['#', 11, 11, 7, 1], ['o', 10, 8, 2, 1], ['o', 15, 5, 1, 2], ['o', 6, 10, 1, 2]], 'T 18 4, T 18 13, t 19 8'),
  F([['#', 7, 2, 1, 4], ['#', 7, 11, 1, 4], ['H', 11, 5, 1, 2], ['H', 11, 10, 1, 2], ['x', 10, 8, 3, 1], ['#', 15, 2, 1, 4], ['#', 15, 11, 1, 4]], 'T 18 3, T 18 13, A 14 7, A 14 10, t 19 8, a 10 3'),
  F([['H', 5, 3, 2, 2], ['H', 5, 12, 2, 2], ['#', 10, 3, 2, 2], ['#', 10, 12, 2, 2], ['H', 15, 3, 2, 2], ['H', 15, 12, 2, 2], ['#', 8, 8, 6, 1]], 'T 19 2, T 19 14, T 18 6, T 18 10, t 13 5, t 13 11'),
  F([['#', 6, 0, 1, 4], ['x', 6, 4, 1, 3], ['H', 6, 7, 1, 3], ['x', 6, 10, 1, 3], ['#', 6, 13, 1, 4], ['#', 14, 4, 1, 3], ['#', 14, 10, 1, 3]], 'Y 11 4, Y 11 12, B 19 8, y 17 3, b 19 13'),
  F([['#', 7, 0, 1, 10], ['x', 7, 10, 1, 2], ['x', 14, 5, 1, 2], ['#', 14, 7, 1, 10]], 'Y 11 3, Y 11 13, T 18 3, T 18 13, t 19 8, y 17 6'),
  F([['H', 8, 5, 1, 3], ['#', 9, 5, 5, 1], ['#', 8, 11, 5, 1], ['H', 13, 9, 1, 3]], 'P 17 4, P 17 12, A 11 8, p 19 8, a 12 2'),
  F([['#', 5, 3, 2, 1], ['#', 7, 4, 2, 1], ['H', 9, 5, 2, 1], ['o', 10, 8, 2, 1], ['H', 11, 11, 2, 1], ['#', 13, 12, 2, 1], ['#', 15, 13, 2, 1]], 'P 16 4, P 19 9, Y 13 5, Y 9 13, p 19 14, y 13 2'),
  F([['H', 6, 7, 1, 3], ['#', 12, 2, 1, 5], ['#', 13, 6, 3, 1], ['#', 13, 10, 3, 1], ['#', 12, 10, 1, 5]], 'G 14 3, G 14 13, A 19 8, g 20 2, a 9 8'),
  F([['#', 4, 5, 4, 1], ['#', 4, 11, 4, 1], ['H', 11, 2, 1, 5], ['x', 11, 7, 1, 3], ['H', 11, 10, 1, 5], ['#', 16, 5, 1, 2], ['#', 16, 10, 1, 2]], 'G 19 3, G 19 13, P 14 4, P 14 12, p 18 8, g 14 8'),
  F([['o', 10, 0, 1, 5], ['o', 10, 6, 1, 5], ['o', 10, 12, 1, 5], ['#', 5, 3, 3, 1], ['#', 5, 13, 3, 1], ['H', 14, 6, 3, 1], ['H', 14, 10, 3, 1]], 'G 19 2, G 19 14, G 15 8, Y 13 3, Y 13 13, y 19 8'),
  F([['#', 5, 4, 1, 3], ['#', 5, 10, 1, 3], ['#', 9, 6, 4, 1], ['#', 9, 10, 4, 1], ['H', 16, 4, 1, 3], ['H', 16, 10, 1, 3]], 'V 19 5, V 19 11, v 14 8'),
  F([['#', 6, 1, 1, 5], ['#', 7, 5, 3, 1], ['x', 6, 11, 1, 4], ['x', 15, 2, 1, 4], ['#', 12, 11, 3, 1], ['#', 15, 11, 1, 5], ['o', 10, 8, 2, 1]], 'G 19 2, G 19 14, V 12 4, V 17 8, g 10 14, v 13 13'),
  F([['#', 5, 0, 1, 6], ['#', 9, 11, 1, 6], ['o', 9, 3, 1, 2], ['H', 13, 0, 1, 6], ['o', 13, 12, 1, 2], ['#', 17, 11, 1, 6]], 'A 11 3, A 11 13, A 15 3, A 15 13, G 19 3, G 20 14, p 15 8, a 19 8'),
  F([['H', 6, 4, 1, 2], ['H', 6, 11, 1, 2], ['#', 12, 4, 7, 1], ['#', 12, 5, 1, 2], ['x', 12, 7, 1, 3], ['#', 12, 10, 1, 2], ['#', 12, 12, 7, 1]], 'G 17 8, P 15 6, P 15 10, P 20 8, T 15 2, T 15 14, p 9 8, t 20 2'),
  F([['#', 7, 4, 3, 1], ['#', 12, 4, 3, 1], ['H', 7, 5, 1, 2], ['H', 14, 5, 1, 2], ['o', 10, 8, 2, 1], ['H', 7, 10, 1, 2], ['H', 14, 10, 1, 2], ['#', 7, 12, 3, 1], ['#', 12, 12, 3, 1]], 'Y 11 2, Y 11 14, V 18 4, V 18 12, G 19 8, v 12 6, y 12 10'),
  F([['H', 5, 2, 1, 4], ['H', 5, 11, 1, 4], ['#', 8, 5, 6, 1], ['#', 8, 11, 6, 1], ['o', 8, 8, 1, 1], ['x', 10, 8, 2, 1], ['o', 13, 8, 1, 1], ['H', 16, 2, 1, 4], ['H', 16, 11, 1, 4]], 'V 18 3, V 18 13, V 12 3, V 12 13, G 19 6, G 19 10, v 15 8, g 20 8'),
];
const STARTS = [['1', 1, 3], ['2', 1, 13], ['3', 1, 6], ['4', 1, 10]];

function board(strokes) {
  const g = Array.from({ length: H }, () => Array(W).fill('.'));
  for (const [ch, c, r, w, h] of strokes) for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) g[y][x] = ch;
  for (const [ch, c, r] of STARTS) g[r][c] = ch;
  return g;
}
const finish = (g) => ({ map: g.map((r) => r.join('')) });
function drawn({ strokes, foes }) {
  const g = board(strokes);
  for (const f of foes.split(', ')) { const [ch, c, r] = f.split(' '); g[+r][+c] = ch; }
  return finish(g);
}

// --- Einsatz 21 bis 100: bekannte Felder gespiegelt, neue Besetzung ---

const COST = { braun: 1, grau: 1.5, tuerkis: 2, gelb: 2, rosa: 3, gruen: 3.5, violett: 4.5, weiss: 5, schwarz: 6 };
// Jeder zehnte Einsatz ist ein Meilenstein mit fester Besetzung, Rest hinter dem Strich ab 3 Spielern
const MILESTONES = {
  30: 'WWT|WA', 40: 'VVVWW|VG', 50: 'KKA|KT', 60: 'GGWKK|KG', 70: 'WWWPPP|WP', 80: 'KKKVV|KV', 90: 'KKKGGG|KW', 100: 'KKKKWWVG|KKW',
};
function random(seed) { // mulberry32
  let s = seed | 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function crew(n, rnd) {
  if (MILESTONES[n]) return MILESTONES[n].split('|');
  const pool = Object.keys(ENEMY).filter((t) => ENEMY[t].first <= n && (t !== 'braun' || n < 40));
  let left = 11 + (n - 20) * 0.27, big = '';
  while (left > 1 && big.length < 8) {
    // gegen Ende bevorzugt die starken Typen
    const fit = pool.filter((t) => COST[t] <= left + 0.5);
    if (!fit.length) break;
    const k = Math.min(fit.length - 1, Math.floor(rnd() ** (n > 60 ? 0.6 : 0.9) * fit.length));
    big += ENEMY[fit[k]].char; left -= COST[fit[k]];
  }
  const extra = Array.from({ length: n < 60 ? 2 : 3 }, () => ENEMY[pool[Math.floor(rnd() ** 0.7 * pool.length)]].char).join('');
  return [big, extra];
}
function generated(n) {
  const rnd = random(n * 7919), k = n - 21;
  const g = board(FIELDS[(k * 7 + 3) % FIELDS.length].strokes);
  const variant = Math.floor(k / FIELDS.length) % 4 + 1;        // 1: oben/unten, 2: links/rechts, 3: beides, 4: wie gezeichnet
  if (variant === 1 || variant === 3) g.reverse();
  if (variant === 2 || variant === 3) g.forEach((r) => r.reverse());
  const starts = [], cells = [];
  g.forEach((row, r) => row.forEach((ch, c) => { if (ch >= '1' && ch <= '4') starts.push([c, r]); }));
  const free = (c, r) => g[r]?.[c] === '.';
  for (let r = 1; r < H - 1; r++) for (let c = 1; c < W - 1; c++) {
    if (free(c, r) && free(c - 1, r) && free(c + 1, r) && free(c, r - 1) && free(c, r + 1) && starts.every(([x, y]) => Math.hypot(x - c, y - r) >= 8)) cells.push([rnd(), c, r]);
  }
  cells.sort((a, b) => a[0] - b[0]);
  const [big, extra] = crew(n, rnd), taken = [];
  for (const ch of big + extra.toLowerCase()) {
    for (const gap of [4, 3, 2]) {
      const spot = cells.find(([, c, r]) => taken.every(([x, y]) => Math.hypot(x - c, y - r) >= gap));
      if (spot) { taken.push([spot[1], spot[2]]); g[spot[2]][spot[1]] = ch; break; }
    }
  }
  return finish(g);
}

export const FIRST_RUN = FIELDS.length; // so viele Einsätze sind von Anfang an offen
export const MISSIONS = [...FIELDS.map(drawn), ...Array.from({ length: 80 }, (_, i) => generated(21 + i))];

/** Typen aller Feinde eines Einsatzes, mit Wiederholungen. */
export function enemyTypes(index, playerCount) {
  return [...MISSIONS[index].map.join('')]
    .filter((ch) => TYPE_OF[ch.toUpperCase()] && (ch === ch.toUpperCase() || playerCount >= 3))
    .map((ch) => TYPE_OF[ch.toUpperCase()]);
}
