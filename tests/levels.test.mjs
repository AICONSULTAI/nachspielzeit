// Prüft js/levels.js gegen die Regeln aus docs/SPEC.md (Abschnitt js/levels.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS } from '../docs/js/levels.js';

const W = 26, H = 15, OBST = new Set(['#', 'X', '~']);
const UPPER = 'PODKBTWNR';
const NAMES = ['Vorposten', 'Hohlweg', 'Kreuzfeuer', 'Munitionslager', 'Halbmond', 'Vier Brücken', 'Rammkurs',
  'Toter Winkel', 'Querschläger', 'Probefahrt', 'Weiße Wand', 'Dickes Blech', 'Salvenfeld', 'Eisgräben', 'Kessel',
  'Vorratshof', 'Zwei Kolonnen', 'Im Zickzack', 'Innerer Ring', 'Koloss'];
const CORNERS = [[1, 1], [1, 24], [13, 1], [13, 24]]; // [row, col] je Spieler 1..4
const cellAt = (m, r, c) => m.map[r][c];
const isObst = (m, r, c) => OBST.has(cellAt(m, r, c));
const inBounds = (r, c) => r >= 0 && r < H && c >= 0 && c < W;
const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];

function spawns(m) {
  const out = { players: [null, null, null, null], enemies: [] };
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = cellAt(m, r, c);
    if ('1234'.includes(ch)) out.players[Number(ch) - 1] = [r, c];
    else if (UPPER.includes(ch.toUpperCase()) && ch !== '.') out.enemies.push({ ch, r, c });
  }
  return out;
}

// Sichtlinie: Schritte von 0.1 Zelle, # und X blockieren.
function lineBlocked(m, r1, c1, r2, c2) {
  const x1 = c1 + 0.5, y1 = r1 + 0.5, x2 = c2 + 0.5, y2 = r2 + 0.5;
  const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 0.1);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const r = Math.floor(y1 + (y2 - y1) * t), c = Math.floor(x1 + (x2 - x1) * t);
    if (!inBounds(r, c)) return true;
    const ch = cellAt(m, r, c);
    if (ch === '#' || ch === 'X') return true;
  }
  return false;
}

// Entfernungen (Schritte) von einem Feld aus, Hindernisse blockieren
function distFrom(grid, sr, sc) {
  const d = Array.from({ length: H }, () => Array(W).fill(-1));
  const q = [[sr, sc]]; d[sr][sc] = 0;
  for (let k = 0; k < q.length; k++) {
    const [r, c] = q[k];
    for (const [dr, dc] of DIRS) {
      const nr = r + dr, nc = c + dc;
      if (inBounds(nr, nc) && d[nr][nc] < 0 && !OBST.has(grid[nr][nc])) { d[nr][nc] = d[r][c] + 1; q.push([nr, nc]); }
    }
  }
  return d;
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const gridOf = m => m.map.map(row => [...row]);
// Eckmuster in Spiegelung auf die linke obere Ecke gebracht
function cornerPattern(m, k) {
  const [cr, cc] = CORNERS[k];
  let s = '';
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) {
    const rr = cr === 1 ? r : H - 1 - r, cx = cc === 1 ? c : W - 1 - c;
    s += cellAt(m, rr, cx) === '#' ? '#' : '.';
  }
  return s;
}

test('20 Einsätze mit Label, Name, Akt und Zeile in der richtigen Reihenfolge', () => {
  assert.equal(MISSIONS.length, 20);
  MISSIONS.forEach((m, i) => {
    assert.equal(m.label, `Einsatz ${i + 1}`, `Label ${i + 1}`);
    assert.equal(m.name, NAMES[i], `Name ${i + 1}`);
    assert.equal(m.act, i < 5 ? 0 : i < 10 ? 1 : i < 15 ? 2 : 3, `Akt ${i + 1}`);
  });
});

test('Zeilen: ein bis drei kurze Sätze, höchstens 60 Zeichen, kein Ausrufezeichen, kein Emoji, keine Stadionwörter, alle verschieden', () => {
  const seen = new Set();
  const banned = /\b(Stadion|Bier|Ball|Tor|Fan|Fans|Derby|Halbzeit|Flutlicht|Platzwart|Tribüne|Rasen)\b/u;
  for (const m of MISSIONS) {
    const n = [...m.line].length;
    assert.ok(n >= 10 && n <= 60, `${m.label} Länge ${n}`);
    assert.ok(!m.line.includes('!'), `${m.label} Ausrufezeichen`);
    assert.ok(/\.$/.test(m.line), `${m.label} endet nicht mit Punkt`);
    assert.ok((m.line.match(/[.?!]/g) || []).length <= 3, `${m.label} mehr als drei Sätze`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(m.line), `${m.label} Emoji`);
    assert.ok(!banned.test(m.line), `${m.label} Stadionwort`);
    assert.ok(!seen.has(m.line), `${m.label} doppelt`);
    seen.add(m.line);
  }
});

test('Karten: 15 Zeilen à 26 Zeichen, nur erlaubte Zeichen', () => {
  const allowed = new Set('.#X~1234PODKBTWNRpodkbtwnr');
  for (const m of MISSIONS) {
    assert.equal(m.map.length, H, `${m.label} Zeilen`);
    m.map.forEach((row, r) => {
      assert.equal(row.length, W, `${m.label} Zeile ${r} Länge`);
      for (const ch of row) assert.ok(allowed.has(ch), `${m.label} Zeichen ${JSON.stringify(ch)}`);
    });
  }
});

test('Jeder Startplatz 1-4 genau einmal, nahe der Ecke', () => {
  for (const m of MISSIONS) {
    const all = m.map.join('');
    for (const d of '1234') assert.equal(all.split(d).length - 1, 1, `${m.label} Startplatz ${d}`);
    spawns(m).players.forEach((p, i) => {
      const [cr, cc] = CORNERS[i];
      assert.ok(p, `${m.label} Spieler ${i + 1} fehlt`);
      assert.ok(Math.abs(p[0] - cr) <= 2 && Math.abs(p[1] - cc) <= 2, `${m.label} Spieler ${i + 1} zu weit weg`);
    });
  }
});

test('Startplätze: mindestens 3 freie Nachbarn und eine Mauer oder Kiste in der Nähe', () => {
  for (const m of MISSIONS) {
    spawns(m).players.forEach((p, i) => {
      const free = DIRS.filter(([dr, dc]) => {
        const r = p[0] + dr, c = p[1] + dc;
        return inBounds(r, c) && !isObst(m, r, c);
      }).length;
      assert.ok(free >= 3, `${m.label} Spieler ${i + 1}: ${free} freie Nachbarn`);
      let near = false;
      for (let r = p[0] - 3; r <= p[0] + 3 && !near; r++) for (let c = p[1] - 3; c <= p[1] + 3; c++) {
        if (inBounds(r, c) && (cellAt(m, r, c) === '#' || cellAt(m, r, c) === 'X')) { near = true; break; }
      }
      assert.ok(near, `${m.label} Spieler ${i + 1}: keine Mauer oder Kiste in der Nähe`);
    });
  }
});

test('Ausgang: jeder Startplatz hat mindestens einen 2 Zellen breiten Ausgang', () => {
  // Erreichbare Felder im Quadrat mit Radius 3 um den Start; zwei nebeneinander liegende
  // erreichbare Felder auf dem Rand des Quadrats = Ausgang mit Breite 2.
  for (const m of MISSIONS) {
    const g = gridOf(m);
    spawns(m).players.forEach(([sr, sc], i) => {
      const d = distFrom(g, sr, sc);
      const inBox = (r, c) => inBounds(r, c) && Math.max(Math.abs(r - sr), Math.abs(c - sc)) <= 3 && d[r][c] >= 0;
      const ring = (r, c) => inBounds(r, c) && Math.max(Math.abs(r - sr), Math.abs(c - sc)) === 3;
      // Weg innerhalb des Quadrats: nur Felder, die von innen erreichbar sind
      const reach = Array.from({ length: H }, () => Array(W).fill(false));
      const q = [[sr, sc]]; reach[sr][sc] = true;
      for (let k = 0; k < q.length; k++) {
        const [r, c] = q[k];
        for (const [dr, dc] of DIRS) {
          const nr = r + dr, nc = c + dc;
          if (!inBounds(nr, nc) || reach[nr][nc] || OBST.has(g[nr][nc])) continue;
          if (Math.max(Math.abs(nr - sr), Math.abs(nc - sc)) > 3) continue;
          reach[nr][nc] = true; q.push([nr, nc]);
        }
      }
      let ok = false;
      for (let r = 0; r < H && !ok; r++) for (let c = 0; c < W && !ok; c++) {
        if (!ring(r, c) || !reach[r][c]) continue;
        for (const [dr, dc] of DIRS) {
          const nr = r + dr, nc = c + dc;
          if (ring(nr, nc) && reach[nr][nc]) ok = true;
        }
      }
      assert.ok(ok, `${m.label} Spieler ${i + 1}: kein 2 Zellen breiter Ausgang`);
      void inBox;
    });
  }
});

test('Eckformen: mindestens 8 verschiedene Deckungen, und die vier Ecken sind meist verschieden', () => {
  const patterns = new Set();
  let allSame = 0;
  for (const m of MISSIONS) {
    const ps = [0, 1, 2, 3].map(k => cornerPattern(m, k));
    ps.forEach(p => patterns.add(p));
    if (ps.every(p => p === ps[0])) allSame++;
  }
  assert.ok(patterns.size >= 8, `nur ${patterns.size} verschiedene Deckungen`);
  assert.ok(allSame <= 4, `${allSame} Karten mit vier gleichen Ecken`);
});

test('Mauern überwiegen: mehr # als X insgesamt', () => {
  let walls = 0, crates = 0;
  for (const m of MISSIONS) for (const ch of m.map.join('')) { if (ch === '#') walls++; if (ch === 'X') crates++; }
  assert.ok(walls > crates * 2, `${walls} Mauern, ${crates} Kisten`);
});

test('Abkürzungen: jede Karte hat mindestens 2 Kisten, die beim Sprengen eine kürzere Strecke öffnen', () => {
  for (const m of MISSIONS) {
    const g = gridOf(m);
    const starts = spawns(m).players;
    const base = starts.map(([r, c]) => distFrom(g, r, c));
    let cnt = 0;
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      if (g[r][c] !== 'X') continue;
      g[r][c] = '.';
      const opens = starts.some(([sr, sc], k) => {
        const d = distFrom(g, sr, sc);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          if (base[k][y][x] > 0 && d[y][x] >= 0 && base[k][y][x] - d[y][x] >= 2) return true;
        }
        return false;
      });
      g[r][c] = 'X';
      if (opens) cnt++;
    }
    assert.ok(cnt >= 2, `${m.label}: ${cnt} Abkürzungen`);
  }
});

test('Gänge: die meisten befahrbaren Felder liegen in 2x2-Flächen (mindestens 60 Prozent)', () => {
  for (const m of MISSIONS) {
    let pass = 0, wide = 0;
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      if (isObst(m, r, c)) continue;
      pass++;
      const blocks = [[0, 0], [0, -1], [-1, 0], [-1, -1]].some(([dr, dc]) => {
        for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
          const yy = r + dr + y, xx = c + dc + x;
          if (!inBounds(yy, xx) || isObst(m, yy, xx)) return false;
        }
        return true;
      });
      if (blocks) wide++;
    }
    assert.ok(wide / pass >= 0.6, `${m.label} nur ${Math.round(100 * wide / pass)} % in 2x2-Gängen`);
  }
});

test('Spieler und Gegner stehen auf Boden, nicht auf Hindernissen', () => {
  for (const m of MISSIONS) {
    const sp = spawns(m);
    for (const e of sp.enemies) assert.ok(!isObst(m, e.r, e.c), `${m.label} ${e.ch} auf Hindernis`);
    for (const p of sp.players) assert.ok(!isObst(m, p[0], p[1]), `${m.label} Spieler auf Hindernis`);
  }
});

test('Abstand: jeder Gegner mindestens 6 Zellen von jeder Ecke', () => {
  for (const m of MISSIONS) {
    const sp = spawns(m);
    for (const e of sp.enemies) for (const p of sp.players) {
      assert.ok(dist([e.r, e.c], p) >= 6, `${m.label} ${e.ch} bei ${e.r},${e.c} zu nah an Spieler bei ${p}`);
    }
  }
});

test('Sichtlinie: P, O, T, W (auch klein) sehen keinen Startplatz', () => {
  for (const m of MISSIONS) {
    const sp = spawns(m);
    for (const e of sp.enemies) {
      if (!'POTW'.includes(e.ch.toUpperCase())) continue;
      sp.players.forEach((p, i) => {
        assert.ok(lineBlocked(m, e.r, e.c, p[0], p[1]), `${m.label} ${e.ch} bei ${e.r},${e.c} sieht Spieler ${i + 1}`);
      });
    }
  }
});

test('Zusammenhang: alle befahrbaren Felder erreichbar, Ausnahmen nur kistenverschlossene Taschen ohne Spawn', () => {
  for (const m of MISSIONS) {
    const seen = Array.from({ length: H }, () => Array(W).fill(-1));
    const comps = [];
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      if (isObst(m, r, c) || seen[r][c] >= 0) continue;
      const id = comps.length, cells = [];
      const q = [[r, c]]; seen[r][c] = id;
      while (q.length) {
        const [y, x] = q.pop(); cells.push([y, x]);
        for (const [dr, dc] of DIRS) {
          const ny = y + dr, nx = x + dc;
          if (inBounds(ny, nx) && !isObst(m, ny, nx) && seen[ny][nx] < 0) { seen[ny][nx] = id; q.push([ny, nx]); }
        }
      }
      comps.push(cells);
    }
    const sp = spawns(m);
    const spawnCells = [...sp.players, ...sp.enemies.map(e => [e.r, e.c])];
    const main = seen[spawnCells[0][0]][spawnCells[0][1]];
    for (const [r, c] of spawnCells) assert.equal(seen[r][c], main, `${m.label} Spawn bei ${r},${c} nicht im Hauptgebiet`);
    comps.forEach((cells, id) => {
      if (id === main) return;
      assert.ok(cells.length <= 6, `${m.label} Tasche mit ${cells.length} Feldern`);
      for (const [y, x] of cells) for (const [dr, dc] of DIRS) {
        const ny = y + dr, nx = x + dc;
        if (inBounds(ny, nx)) assert.equal(cellAt(m, ny, nx), 'X', `${m.label} Tasche nicht nur aus Kisten begrenzt`);
      }
    });
  }
});

test('Luft: 12 bis 24 Prozent der Felder sind Hindernisse (#, X, ~)', () => {
  for (const m of MISSIONS) {
    let n = 0;
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (isObst(m, r, c)) n++;
    const p = n / (W * H);
    assert.ok(p >= 0.12 && p <= 0.24, `${m.label} ${Math.round(100 * p)} % Hindernisse`);
  }
});

test('Spiegelsymmetrie: höchstens 8 von 20 Karten sind spiegelsymmetrisch', () => {
  let sym = 0;
  for (const m of MISSIONS) {
    const mask = m.map.map(row => [...row].map(ch => (OBST.has(ch) ? 1 : 0)));
    const lr = mask.every(row => row.every((v, c) => v === row[W - 1 - c]));
    const ud = mask.every((row, r) => row.every((v, c) => v === mask[H - 1 - r][c]));
    if (lr || ud) sym++;
  }
  assert.ok(sym <= 8, `${sym} symmetrische Karten`);
});

test('Sonderkarten: Einsatz 6 hat einen Graben als Ring mit vier Brücken, Einsatz 14 Gräben, Einsatz 18 drei Wälle', () => {
  const m6 = MISSIONS[5].map, m14 = MISSIONS[13].map, m18 = MISSIONS[17].map;
  // Ring: oben und unten je zwei Brücken (Lücken in Spalte 12-13), links und rechts je zwei (Zeilen 6-7)
  for (const c of [8, 17]) for (const r of [4, 5, 8, 9, 10]) assert.equal(m6[r][c], '~', `Einsatz 6 Ring bei ${r},${c}`);
  for (const r of [3, 11]) for (const c of [8, 9, 10, 11, 14, 15, 16, 17]) assert.equal(m6[r][c], '~', `Einsatz 6 Graben ${r},${c}`);
  assert.equal(m6[3][12], '.', 'Einsatz 6 Brücke oben fehlt');
  assert.equal(m6[11][13], '.', 'Einsatz 6 Brücke unten fehlt');
  assert.ok(m14.join('').includes('~'), 'Einsatz 14 ohne Gräben');
  // Zickzack: Wälle in den Zeilen 3, 7, 11 mit abwechselnden Lücken links und rechts
  const runs = [3, 7, 11].map(r => m18[r]);
  assert.ok(runs[0].slice(0, 20).split('').every(ch => ch !== '.'), 'Zickzack Wand oben');
  assert.ok(runs[1].slice(5, 22).split('').every(ch => ch !== '.'), 'Zickzack Wand Mitte');
  assert.ok(runs[2].slice(0, 20).split('').every(ch => ch !== '.'), 'Zickzack Wand unten');
  assert.ok(runs[0].slice(22).split('').some(ch => ch === '.') && runs[1].slice(0, 3).split('').some(ch => ch === '.') && runs[2].slice(22).split('').some(ch => ch === '.'), 'Zickzack Lücken wechseln nicht');
});

test('Gegnertypen: eine Art pro Anfang, Reihenfolge der Einführung', () => {
  const types = MISSIONS.map(m => new Set(spawns(m).enemies.map(e => e.ch.toUpperCase())));
  assert.deepEqual([...types[0]], ['O'], 'Einsatz 1 nur O');
  assert.deepEqual([...types[1]], ['P'], 'Einsatz 2 nur P');
  assert.deepEqual([...types[2]], ['D'], 'Einsatz 3 nur D');
  const first = {};
  types.forEach((set, i) => set.forEach(t => { if (!(t in first)) first[t] = i + 1; }));
  assert.deepEqual(first, { O: 1, P: 2, D: 3, K: 7, B: 9, R: 10, N: 11, T: 12, W: 13 });
});

test('Anzahl Großbuchstaben: 2 in Einsatz 1, 9 oder 10 in Einsatz 19, insgesamt steigend', () => {
  const up = MISSIONS.map(m => spawns(m).enemies.filter(e => e.ch !== e.ch.toLowerCase()).length);
  assert.equal(up[0], 2);
  assert.ok(up[18] >= 9 && up[18] <= 10, `Einsatz 19: ${up[18]}`);
  const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
  assert.ok(avg(up.slice(15, 19)) > avg(up.slice(0, 5)) + 3, `Trend ${up}`);
});

test('KOLOSS: genau ein R in Einsatz 10 und 20, sonst keins, R in der Mitte von 20', () => {
  MISSIONS.forEach((m, i) => {
    const rs = spawns(m).enemies.filter(e => e.ch === 'R');
    assert.equal(rs.length, i === 9 || i === 19 ? 1 : 0, `${m.label} R-Anzahl`);
    if (i === 19) assert.ok(rs[0].r >= 5 && rs[0].r <= 9 && rs[0].c >= 9 && rs[0].c <= 15, 'R nicht in der Mitte');
  });
});

test('Kleinbuchstaben: 1 bis 5 pro Einsatz, jeweils mit Großbuchstabe derselben Art auf der Karte', () => {
  MISSIONS.forEach(m => {
    const en = spawns(m).enemies;
    const low = en.filter(e => e.ch === e.ch.toLowerCase());
    assert.ok(low.length >= 1 && low.length <= 5, `${m.label}: ${low.length} Kleinbuchstaben`);
    const upTypes = new Set(en.filter(e => e.ch !== e.ch.toLowerCase()).map(e => e.ch));
    for (const e of low) assert.ok(upTypes.has(e.ch.toUpperCase()), `${m.label} ${e.ch} ohne ${e.ch.toUpperCase()}`);
  });
});
