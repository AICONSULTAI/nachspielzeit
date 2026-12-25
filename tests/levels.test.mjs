// Prüft js/levels.js gegen die Regeln aus docs/SPEC.md (Abschnitt js/levels.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS } from '../js/levels.js';

const W = 26, H = 15, OBST = new Set(['#', 'X', '~']);
const UPPER = 'PODKBTWNR';
const NAMES = ['Der erste Becher', 'Einlass', 'Drehkreuz', 'Getränkestand', 'Halbe Lampe', 'Wassergraben',
  'Kehrwoche', 'Blinde Kurve', 'Bandenspiel', 'Probealarm', 'Nebel über der Nord', 'Anzeigetafel',
  'Trainingslager', 'Rasensprenger', 'Block C', 'Volles Haus', 'Auswärtsfahrt', 'Zaunfahne', 'Fünf vor Sonne', 'KURATOR'];
const CORNERS = [[1, 1], [1, 24], [13, 1], [13, 24]]; // [row, col] je Spieler 1..4 (Index 0..3)
const cellAt = (m, r, c) => m.map[r][c];
const isObst = (m, r, c) => OBST.has(cellAt(m, r, c));
const inBounds = (r, c) => r >= 0 && r < H && c >= 0 && c < W;
const kind = ch => ch.toUpperCase();

function spawns(m) {
  const out = { players: [null, null, null, null], enemies: [] };
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = cellAt(m, r, c);
    if ('1234'.includes(ch)) out.players[Number(ch) - 1] = [r, c];
    else if (UPPER.includes(ch.toUpperCase()) && ch !== '.') out.enemies.push({ ch, r, c });
  }
  return out;
}

// Sichtlinie: Schritte von 0.1 Zelle von Mittelpunkt zu Mittelpunkt, # und X blockieren.
function lineBlocked(m, r1, c1, r2, c2) {
  const x1 = c1 + 0.5, y1 = r1 + 0.5, x2 = c2 + 0.5, y2 = r2 + 0.5;
  const len = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.ceil(len / 0.1);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t;
    const r = Math.floor(y), c = Math.floor(x);
    if (!inBounds(r, c)) return true;
    const ch = cellAt(m, r, c);
    if (ch === '#' || ch === 'X') return true;
  }
  return false;
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]); // [r,c] in Zellen

test('20 Missionen mit Label, Name, Akt und Zeile in der richtigen Reihenfolge', () => {
  assert.equal(MISSIONS.length, 20);
  MISSIONS.forEach((m, i) => {
    assert.equal(m.label, `90+${i + 1}`, `Label ${i + 1}`);
    assert.equal(m.name, NAMES[i], `Name ${i + 1}`);
    assert.equal(m.act, i < 5 ? 0 : i < 10 ? 1 : i < 15 ? 2 : 3, `Akt ${i + 1}`);
  });
});

test('Zeilen: einen Satz, höchstens 60 Zeichen, kein Ausrufezeichen, kein Emoji, alle verschieden', () => {
  const seen = new Set();
  for (const m of MISSIONS) {
    const n = [...m.line].length;
    assert.ok(n >= 10 && n <= 60, `${m.label} Länge ${n}`);
    assert.ok(!m.line.includes('!'), `${m.label} Ausrufezeichen`);
    assert.ok(/\.$/.test(m.line), `${m.label} endet nicht mit Punkt`);
    assert.equal((m.line.match(/[.?!]/g) || []).length, 1, `${m.label} mehr als ein Satz`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(m.line), `${m.label} Emoji`);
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
    const sp = spawns(m);
    sp.players.forEach((p, i) => {
      const [cr, cc] = CORNERS[i];
      assert.ok(p, `${m.label} Spieler ${i + 1} fehlt`);
      assert.ok(Math.abs(p[0] - cr) <= 2 && Math.abs(p[1] - cc) <= 2, `${m.label} Spieler ${i + 1} zu weit weg`);
    });
  }
});

test('Startplätze: mindestens 3 freie Nachbarn und eine Bande oder Kiste in der Nähe', () => {
  for (const m of MISSIONS) {
    const sp = spawns(m);
    sp.players.forEach((p, i) => {
      const free = [[0, 1], [1, 0], [0, -1], [-1, 0]].filter(([dr, dc]) => {
        const r = p[0] + dr, c = p[1] + dc;
        return inBounds(r, c) && !isObst(m, r, c);
      }).length;
      assert.ok(free >= 3, `${m.label} Spieler ${i + 1}: ${free} freie Nachbarn`);
      let near = false;
      for (let r = p[0] - 3; r <= p[0] + 3 && !near; r++) for (let c = p[1] - 3; c <= p[1] + 3; c++) {
        if (inBounds(r, c) && (cellAt(m, r, c) === '#' || cellAt(m, r, c) === 'X')) { near = true; break; }
      }
      assert.ok(near, `${m.label} Spieler ${i + 1}: keine Wand, Kiste oder Bande in der Nähe`);
    });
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

test('Gegner und Spieler stehen auf Rasen, nicht auf Hindernissen', () => {
  for (const m of MISSIONS) {
    const sp = spawns(m);
    for (const e of sp.enemies) assert.ok(!isObst(m, e.r, e.c), `${m.label} ${e.ch} auf Hindernis`);
    for (const p of sp.players) assert.ok(!isObst(m, p[0], p[1]), `${m.label} Spieler auf Hindernis`);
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

test('Zusammenhang: alle befahrbaren Zellen erreichbar, Ausnahmen nur kistenverschlossene Taschen ohne Spawn', () => {
  for (const m of MISSIONS) {
    const seen = Array.from({ length: H }, () => Array(W).fill(-1));
    const comps = [];
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      if (isObst(m, r, c) || seen[r][c] >= 0) continue;
      const id = comps.length, cells = [];
      const q = [[r, c]]; seen[r][c] = id;
      while (q.length) {
        const [y, x] = q.pop(); cells.push([y, x]);
        for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
          const ny = y + dr, nx = x + dc;
          if (inBounds(ny, nx) && !isObst(m, ny, nx) && seen[ny][nx] < 0) { seen[ny][nx] = id; q.push([ny, nx]); }
        }
      }
      comps.push(cells);
    }
    const spawnCells = [...spawns(m).players, ...spawns(m).enemies.map(e => [e.r, e.c])];
    const main = seen[spawnCells[0][0]][spawnCells[0][1]];
    for (const [r, c] of spawnCells) assert.equal(seen[r][c], main, `${m.label} Spawn bei ${r},${c} nicht im Hauptgebiet`);
    comps.forEach((cells, id) => {
      if (id === main) return;
      assert.ok(cells.length <= 6, `${m.label} Tasche mit ${cells.length} Zellen`);
      for (const [y, x] of cells) for (const [dr, dc] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        const ny = y + dr, nx = x + dc;
        if (inBounds(ny, nx)) assert.equal(cellAt(m, ny, nx), 'X', `${m.label} Tasche nicht nur aus Kisten begrenzt`);
      }
    });
  }
});

test('Gassen: die meisten befahrbaren Zellen liegen in 2x2-Flächen (mindestens 60 Prozent)', () => {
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
    assert.ok(wide / pass >= 0.6, `${m.label} nur ${Math.round(100 * wide / pass)} % in 2x2-Gassen`);
  }
});

test('Luft: 12 bis 24 Prozent der Zellen sind Hindernisse (#, X, ~)', () => {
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
    const lr = mask.every((row, r) => row.every((v, c) => v === row[W - 1 - c]));
    const ud = mask.every((row, r) => row.every((v, c) => v === mask[H - 1 - r][c]));
    if (lr || ud) sym++;
  }
  assert.ok(sym <= 8, `${sym} symmetrische Karten`);
});

test('Gegnertypen: eine Art pro Anfang, Reihenfolge der Einführung', () => {
  const types = MISSIONS.map(m => new Set(spawns(m).enemies.map(e => e.ch.toUpperCase())));
  assert.deepEqual([...types[0]], ['O'], 'Mission 1 nur O');
  assert.deepEqual([...types[1]], ['P'], 'Mission 2 nur P');
  assert.deepEqual([...types[2]], ['D'], 'Mission 3 nur D');
  const first = {};
  types.forEach((set, i) => set.forEach(t => { if (!(t in first)) first[t] = i + 1; }));
  assert.deepEqual(first, { O: 1, P: 2, D: 3, K: 7, B: 9, R: 10, N: 11, T: 12, W: 13 });
});

test('Anzahl Großbuchstaben: 2 in Mission 1, 9 oder 10 in Mission 19, insgesamt steigend', () => {
  const up = MISSIONS.map(m => spawns(m).enemies.filter(e => e.ch !== e.ch.toLowerCase()).length);
  assert.equal(up[0], 2);
  assert.ok(up[18] >= 9 && up[18] <= 10, `Mission 19: ${up[18]}`);
  const avg = a => a.reduce((s, v) => s + v, 0) / a.length;
  assert.ok(avg(up.slice(15, 19)) > avg(up.slice(0, 5)) + 3, `Trend ${up}`);
});

test('KURATOR: genau ein R in Mission 10 und 20, sonst keins, R in der Mitte von 20', () => {
  MISSIONS.forEach((m, i) => {
    const rs = spawns(m).enemies.filter(e => e.ch === 'R');
    assert.equal(rs.length, i === 9 || i === 19 ? 1 : 0, `${m.label} R-Anzahl`);
    if (i === 19) assert.ok(rs[0].r >= 5 && rs[0].r <= 9 && rs[0].c >= 9 && rs[0].c <= 15, 'R nicht in der Mitte');
  });
});

test('Kleinbuchstaben: 1 bis 5 pro Mission, jeweils mit Großbuchstabe derselben Art auf der Karte', () => {
  MISSIONS.forEach(m => {
    const en = spawns(m).enemies;
    const low = en.filter(e => e.ch === e.ch.toLowerCase());
    assert.ok(low.length >= 1 && low.length <= 5, `${m.label}: ${low.length} Kleinbuchstaben`);
    const upTypes = new Set(en.filter(e => e.ch !== e.ch.toLowerCase()).map(e => e.ch));
    for (const e of low) assert.ok(upTypes.has(e.ch.toUpperCase()), `${m.label} ${e.ch} ohne ${e.ch.toUpperCase()}`);
  });
});
