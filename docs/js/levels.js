// Die 100 Einsätze (Bauplan: notizen/SPEC.md). Fertige Karte: 17 Zeilen à 22 Zeichen, dazu die Klotzhöhen.
// . Boden, # Holz, x Kork, o Loch, 1-4 Startplätze der Spieler, B A T Y P G V W K Feindpanzer (types.js).
import { ENEMY, TYPE_OF } from './types.js';

const W = 22, H = 17;

// Feld: Mauern als 'Spalte Zeile Richtung Klötze Höhen' (> nach rechts, v nach unten; Höhen in halben Klötzen, werden wiederholt),
// vier Startplätze 'Spalte,Zeile' und die Feinde 'ZeichenSpalte,Zeile'.
const F = (walls, starts, foes) => ({ walls: walls.split('/').filter(Boolean), starts: starts.split(' '), foes: foes.split(' ') });
const HOLES3 = (c, rows) => rows.map((r) => `${c} ${r} > ooo`).join('/');
const FIELDS = {
  1: F('5 3 v ## 2/5 7 v ## 2/11 3 v ##xx## 2/0 12 > ###################### 2/8 13 > # 2/13 13 > # 2', '2,6 2,9 2,3 0,6', 'B19,6'),
  2: F('4 5 > ########xxxx 222345543222/6 11 > xxxx######## 222345543222', '2,13 2,10 5,14 0,12', 'A19,3'),
  3: F('3 3 > ##xxxxxx 23/11 3 v ###### 3/10 8 v ###### 3/11 13 > xxxxxx## 32', '2,8 2,11 5,9 2,14', 'A5,1 B19,8 A18,15'),
  4: F('7 0 v oooooooooo/7 11 > o/7 13 v oooo/14 0 v oooo/14 5 > o/14 7 v oooooooooo/0 5 > oooooo/9 5 > ooooooooooooo/0 11 > ooooooooooooo/16 11 > oooooo',
    '3,14 1,14 5,14 3,16', 'B11,2 A18,2 A10,8 B18,8'),
  5: F('18 4 v x# 7/19 5 > x 7/2 11 > x 7/3 11 v #x 7', '2,13 2,15 5,14 0,13', 'T14,1 T20,9'),
  6: F('4 3 > #x#x#x######## 43/4 13 > ########x#x#x# 34/10 4 v ooooo/11 8 v ooooo', '2,8 2,11 2,5 0,8', 'A17,4 T19,8 T20,13 A17,15'),
  7: F('0 4 > ###x##### 43/0 10 > ###x##### 43/13 6 > #####x### 43/13 12 > #####x### 43', '2,14 5,14 2,12 5,12', 'T1,1 T19,2 T2,7 T19,15'),
  8: F('3 3 v xxx 3/4 5 v xx###xx 3/3 11 v xxx 3/18 3 v xxx 3/17 5 v xx###xx 3/18 11 v xxx 3/8 3 > xx##xx 3/8 13 > xx##xx 3', '1,8 1,11 1,5 1,14', 'T21,2 Y15,4 Y20,8 Y14,12 T21,14'),
  9: F('0 8 > ####### 2345678/15 8 > ####### 8765432/10 3 v #xxxxx 5/11 3 > # 5/11 8 v xxxxx# 5/10 13 > # 5', '2,13 5,13 2,10 5,10', 'Y3,3 A7,1 A13,5 A19,3 Y19,13 A14,15'),
  10: F('2 2 > #### 3/16 2 > #### 3/2 8 > xxxx 6/16 8 > xxxx 6/2 14 > #### 3/16 14 > #### 3/8 5 > ##x### 6/8 11 > ###x## 6', '1,12 1,15 1,9 4,11', 'P11,1 P20,4'),
  11: F('6 0 v xx##### 3/5 6 v #####xx 3/6 12 > x## 456/13 4 > ##x 654/16 4 v xx##### 3/15 10 v #####xx 3', '2,2 4,3 2,5 4,5', 'T7,0 A14,1 P19,4 P10,8 A3,13 T19,14'),
  12: F('6 12 v ## 4/7 11 v ## 4/8 10 v ## 4/9 9 v ## 4/10 8 v xx 4/11 7 v xx 4/12 6 v ## 4/13 5 v ## 4/14 4 v ## 4/15 3 v ## 4/6 3 > oo/6 4 > oo/14 12 > oo/14 13 > oo',
    '2,7 2,10 2,4 0,7', 'P12,1 G19,4 P10,14 G17,15'),
  13: F('3 3 > ##xx##xx##xx##xx 2233/3 8 > xx##xx##xx##xx## 3322/3 13 > ##xx##xx##xx##xx 2233', '0,8 0,11 0,5 0,14', 'Y8,1 T20,1 T21,8 Y12,10 Y5,15 T20,15'),
  14: F('3 3 v ####### 4/4 3 > ########o#o#o#x#x# 34/4 9 > #### 34/14 7 > #### 43/18 7 v ####### 4/0 13 > #x#x#o#o#o######## 43', '1,15 3,14 3,16 5,15', 'P1,7 G6,6 P15,1 G20,1 G15,10 P20,10'),
  15: F('4 3 v #### 5/5 3 > x#x# 45/4 10 > #x#x 54/8 10 v #### 5/13 3 v #### 5/14 6 > x#x# 45/17 10 v #### 5/13 13 > #x#x 54', '2,14 5,14 2,12 5,12', 'V19,2 V6,5 V19,15'),
  16: F('3 3 v ######## 3/4 10 > x# 23/6 10 v #### 3/7 3 > x#x#x#x# 23/15 3 v #### 3/16 6 > #x 32/18 6 v ######## 3/7 13 > #x#x#x#x 32', '1,15 4,15 1,12 4,12', 'V9,1 G20,1 V13,8 V20,11 G8,11'),
  17: F('8 0 v #####xx 5/4 6 > ###x 2234/13 3 v ##xx 5/14 6 > x####### 43222222/0 10 > #######x 22222234/8 10 v xx## 5/13 10 v xx##### 5/14 10 > x### 4322', '1,13 4,13 1,15 4,15', 'G3,2 G20,3 G1,8 G10,8 G20,9 G19,14'),
  18: F('4 6 > #####xxxx##### 34/4 10 > #####xxxx##### 43/10 0 v ### 2/11 2 v #### 2/10 11 v #### 2/11 14 v ### 2', '2,13 5,13 2,15 5,15', 'T4,2 V14,2 P7,4 G11,8 T19,14 V14,15'),
  19: F('0 3 > #xx##xx##xx##xx##xx 2332/3 8 > xx##xx##xx##xx##xx# 3322/0 13 > #xx##xx##xx##xx##xx 2332', '1,15 3,14 3,16 5,15', 'V1,1 V8,1 V17,1 V9,5 V19,6 V1,8 V20,11 V17,15'),
  20: F('', '2,8 2,11 2,5 2,14', 'W17,6 W19,8'),
  25: F('5 3 v ########### 3/6 3 > #x#x#x#x#x 32/16 3 v ## 3/6 13 > #x#x#x#x#x 32/16 12 v ## 3', '2,8 2,11 2,5 2,14', 'T19,2 G8,8 B11,11 A18,15'),
  30: F('7 4 > # 3/8 4 v ######### 3/7 12 > # 3/13 4 v ######### 3/14 4 > # 3/14 12 > # 3/0 7 > oooooooo/0 8 > oooooooo/0 9 > oooooooo/14 7 > oooooooo/14 8 > oooooooo/14 9 > oooooooo/0 6 > xx 2/3 10 > xx 2/17 6 > xx 2/20 10 > xx 2',
    '1,13 4,13 1,15 4,15', 'W9,1 V5,4 W17,4 G20,2 V19,14'),
  35: F('4 3 v #### 2/5 5 > #####ooo#### 2/17 3 v #### 2/4 7 v ooo/17 7 v ooo/4 10 v #### 2/17 10 v #### 2/5 11 > ####ooo##### 2', '1,13 1,11 1,15 3,15', 'B3,1 P11,2 B8,8 Y12,8 A13,13'),
  40: F('3 3 v ###xxxxx### 4/18 3 v ###xxxxx### 4/4 3 > ###### 4/12 3 > ###### 4/4 13 > ###### 4/12 13 > ###### 4/9 8 > xxxx 2', '5,8 5,10 5,5 7,10', 'Y1,4 W20,1 V16,8 G20,9 Y1,12 W19,15'),
  45: F([2, 6, 10, 14, 18].map((c) => `${c} 3 > oo/${c} 4 > oo/${c} 11 > ## 3/${c} 12 > ## 3`).join('/'), '10,15 13,15 7,15 16,15', 'V2,1 A7,2 P11,1 Y19,1 Y4,9'),
  55: F(`11 3 v xx 3/11 12 v xx 3/0 8 > ################## 3322/${HOLES3(15, [0, 1, 2, 5, 6, 7, 9, 10, 11, 14, 15, 16])}`, '2,13 5,13 2,11 5,11', 'K2,3 B7,5 P20,3 B17,12 T19,14'),
  60: F('3 5 v ## 7/18 5 v ## 7/4 5 > ###o####o##### 7/3 12 v ## 7/18 12 v ## 7/4 13 > #####o####o### 7', '1,15 3,14 3,16 5,15', 'K1,2 W20,1 G11,9 K19,15'),
  65: F('12 0 v ooo##### 3/13 7 > x#x#x#ooo 23/0 9 > ooo#x#x#x 23/9 9 v #####ooo 3', '3,13 6,13 3,15 6,15', 'T3,3 V8,1 P15,2 W18,3 Y18,11 A15,15'),
  70: F('5 3 v ############## 2/6 3 > ########## 2/16 3 v ########### 2/10 13 > ###### 2/10 7 v ###### 432222/11 7 v ### 543/2 1 > o/19 1 > o/2 15 > o/19 15 > o', '2,14 2,11 2,8 2,5', 'K8,1 W15,1 K19,5 K7,10 G13,11 W19,14'),
  80: F('10 0 v xxxoooooooooooxxx 2/11 0 v xxxoooooooooooxxx 2/2 8 > xxxxxxxx 88765432/3 7 > x 8/3 9 > x 8/12 8 > xxxxxxxx 23456788/18 7 > x 8/18 9 > x 8', '2,13 5,13 2,15 5,15', 'W4,2 Y9,4 K14,5 K19,3 Y14,12 W19,14'),
};
// Jeder zehnte Einsatz steht fest, ein paar davon auf einem frühen Feld mit neuer Besetzung.
const again = (n, foes) => ({ ...FIELDS[n], foes: foes.split(' ') });
FIELDS[50] = again(5, 'K20,4 K20,9');
FIELDS[90] = again(4, 'A3,2 A11,2 A18,2 A3,8 A10,8 A18,8 A11,14 A18,14');
FIELDS[100] = again(1, 'B9,2 K14,1 K18,2 G19,6 W16,7 B8,9 K13,10 K17,10');

function build({ walls, starts, foes }) {
  const map = Array.from({ length: H }, () => Array(W).fill('.')), high = Array.from({ length: H }, () => Array(W).fill('0'));
  for (const wall of walls) {
    const [c, r, way, blocks, heights = '0'] = wall.split(' ');
    [...blocks].forEach((ch, i) => {
      const x = +c + (way === '>' ? i : 0), y = +r + (way === 'v' ? i : 0);
      map[y][x] = ch; if (ch !== 'o') high[y][x] = heights[i % heights.length];
    });
  }
  starts.forEach((s, i) => { const [c, r] = s.split(','); map[r][c] = `${i + 1}`; });
  for (const f of foes) { const [c, r] = f.slice(1).split(','); map[r][c] = f[0]; }
  return { map: map.map((r) => r.join('')), high: high.map((r) => r.join('')) };
}

// --- Dazwischen, ab Einsatz 21: ein bekanntes Feld, die Panzer auf dessen Plätzen neu gewürfelt ---

const PLAIN = [2, 3, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19], LATER = [25, 35, 45, 55, 65], SPECIAL = [30, 40, 60, 70, 80];
const RANK = ['braun', 'grau', 'tuerkis', 'gelb', 'rosa', 'gruen', 'violett', 'weiss', 'schwarz'];
const tanksIn = (n) => (n < 34 ? 4 : n < 61 ? 5 : n < 81 ? 6 : n < 91 ? 7 : 8);
function random(seed) { // mulberry32
  let s = seed | 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (list, rnd) => list.map((x) => [rnd(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const far = (list, c, r, d) => list.every(([x, y]) => Math.hypot(x - c, y - r) >= d);

/** Plätze für n Panzer: zuerst die des Feldes, dann freie Stellen mit Abstand, die man vom Start aus erreicht. */
function spots(field, n, rnd) {
  const { map } = build(field), pair = (s) => s.split(',').map(Number), starts = field.starts.map(pair);
  const out = shuffle(field.foes.map((f) => pair(f.slice(1))), rnd).slice(0, n);
  const open = (c, r) => map[r]?.[c] !== undefined && map[r][c] !== '#' && map[r][c] !== 'o';
  const seen = new Set([starts[0].join()]), queue = [starts[0]];
  for (const [c, r] of queue) for (const [x, y] of [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]]) if (open(x, y) && !seen.has(`${x},${y}`)) { seen.add(`${x},${y}`); queue.push([x, y]); }
  const cells = shuffle(queue, rnd).filter(([c, r]) => map[r][c] === '.' && far(starts, c, r, 8));
  for (const gap of [5, 4, 3, 2]) for (const [c, r] of cells) if (out.length < n && far(out, c, r, gap)) out.push([c, r]);
  return out;
}
function generated(n, last) {
  const rnd = random(n * 7919), pool = n === 75 || n === 85 ? SPECIAL : [...PLAIN, ...LATER.filter((k) => k < n), ...(n > 90 ? SPECIAL : [])];
  const pick = shuffle(pool.filter((k) => !last.slice(-6).includes(k) || pool === SPECIAL), rnd)[0];
  last.push(pick);
  // spätere Einsätze greifen öfter zu den starken Panzern, der schwarze bleibt selten
  const types = RANK.filter((t) => ENEMY[t].first < n), bias = 1.25 - n / 140;
  let black = n < 70 ? 1 : 2;
  const foes = spots(FIELDS[pick], tanksIn(n), rnd).map(([c, r]) => {
    let t = types[Math.floor(rnd() ** bias * types.length)];
    if (t === 'schwarz' && black-- <= 0) t = 'violett';
    return `${ENEMY[t].char}${c},${r}`;
  });
  return { ...FIELDS[pick], foes };
}

export const FIRST_RUN = 20; // so viele Einsätze sind von Anfang an offen
const used = [];
export const MISSIONS = Array.from({ length: 100 }, (_, i) => build(FIELDS[i + 1] || generated(i + 1, used)));

/** Klotzhöhen eines Einsatzes in halben Klötzen, Zeile für Zeile; 0 = kein Klotz. */
export const heightsOf = (mission) => Uint8Array.from((mission?.high || []).join('').padEnd(W * H, '0'), Number);

/** Typen aller Feinde eines Einsatzes, mit Wiederholungen. */
export const enemyTypes = (index) => [...MISSIONS[index].map.join('')].filter((ch) => TYPE_OF[ch]).map((ch) => TYPE_OF[ch]);
