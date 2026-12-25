// Kleiner QR-Erzeuger: Byte-Modus, Fehlerkorrektur M, Version 1 bis 10 (bis 213 Byte).
// Liefert eine Matrix aus 0/1 (ohne Ruhezone).

// je Version: [Korrekturbytes pro Block, Blöcke A, Datenbytes A, Blöcke B, Datenbytes B]
const BLOCKS = [
  [10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43],
  [16, 4, 27], [18, 4, 31], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44],
];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => (r * c) % 2 + (r * c) % 3 === 0,
  (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0,
];

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function ecBytes(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array(gen.length + 1).fill(0);
    gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); });
    gen = next;
  }
  const rem = new Array(n).fill(0);
  for (const d of data) {
    const f = d ^ rem.shift();
    rem.push(0);
    for (let j = 0; j < n; j++) rem[j] ^= mul(gen[j + 1], f);
  }
  return rem;
}

function bch(value, poly, bits) {
  let d = value << bits;
  const top = 31 - Math.clz32(poly);
  while (d && 31 - Math.clz32(d) >= top) d ^= poly << (31 - Math.clz32(d) - top);
  return (value << bits) | d;
}

export function qrMatrix(text) {
  const bytes = new TextEncoder().encode(text);
  let v = 0, cap = 0;
  for (; v < 10; v++) {
    const [, a, da, b = 0, db = 0] = BLOCKS[v];
    cap = a * da + b * db;
    if (bytes.length + (v + 1 >= 10 ? 3 : 2) <= cap) break;
  }
  if (v === 10) throw new Error('Text zu lang für den QR-Code');
  const version = v + 1;

  const bits = [];
  const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  put(4, 4); put(bytes.length, version >= 10 ? 16 : 8);
  bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, cap * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let i = 0; data.length < cap; i++) data.push(i % 2 ? 0x11 : 0xec);

  const [ecn, a, da, b = 0, db = 0] = BLOCKS[v];
  const blocks = [];
  let off = 0;
  for (let i = 0; i < a + b; i++) {
    const len = i < a ? da : db;
    const d = data.slice(off, off + len);
    off += len;
    blocks.push({ d, e: ecBytes(d, ecn) });
  }
  const stream = [];
  for (let i = 0; i < Math.max(da, db); i++) for (const bl of blocks) if (i < bl.d.length) stream.push(bl.d[i]);
  for (let i = 0; i < ecn; i++) for (const bl of blocks) stream.push(bl.e[i]);

  const size = 17 + 4 * version;
  const m = Array.from({ length: size }, () => new Array(size).fill(0));
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (r, c, val) => { m[r][c] = val ? 1 : 0; fixed[r][c] = true; };
  for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const rr = r0 + r, cc = c0 + c;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      const d = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      set(rr, cc, d !== 2 && d !== 4);
    }
  }
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const al = ALIGN[v];
  for (const r of al) for (const c of al) {
    const last = al[al.length - 1];
    if ((r === 6 && (c === 6 || c === last)) || (c === 6 && r === last)) continue; // Suchmuster
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
  }

  const format = (mask) => {
    const f = bch(mask, 0x537, 10) ^ 0x5412; // Ebene M = 00
    const bit = (i) => (f >> i) & 1;
    for (let i = 0; i <= 5; i++) set(i, 8, bit(i));
    set(7, 8, bit(6)); set(8, 8, bit(7)); set(8, 7, bit(8));
    for (let i = 9; i < 15; i++) set(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) set(8, size - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) set(size - 15 + i, 8, bit(i));
    set(size - 8, 8, 1);
  };
  format(0);
  if (version >= 7) {
    const info = bch(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const bit = (info >> i) & 1, x = size - 11 + (i % 3), y = Math.floor(i / 3);
      set(y, x, bit); set(x, y, bit);
    }
  }

  let k = 0, up = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const r = up ? size - 1 - i : i;
      for (const c of [right, right - 1]) {
        if (fixed[r][c]) continue;
        m[r][c] = k < stream.length * 8 ? (stream[k >> 3] >> (7 - (k & 7))) & 1 : 0;
        k++;
      }
    }
    up = !up;
  }

  const flip = (mask) => {
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (!fixed[r][c] && MASKS[mask](r, c)) m[r][c] ^= 1;
  };
  const penalty = () => {
    let p = 0, dark = 0;
    for (let dir = 0; dir < 2; dir++) {
      for (let i = 0; i < size; i++) {
        let line = '';
        for (let j = 0; j < size; j++) line += dir ? m[j][i] : m[i][j];
        for (const run of line.match(/0+|1+/g)) if (run.length >= 5) p += run.length - 2;
        const padded = `0000${line}0000`;
        for (let j = 0; j + 11 <= padded.length; j++) {
          const s = padded.substr(j, 11);
          if (s === '10111010000' || s === '00001011101') p += 40;
        }
      }
    }
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      dark += m[r][c];
      if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) p += 3;
    }
    return p + Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
  };
  let best = 0, bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    format(mask); flip(mask);
    const s = penalty();
    flip(mask);
    if (s < bestScore) { bestScore = s; best = mask; }
  }
  format(best); flip(best);
  return m;
}

export function drawQR(canvas, text, scale = 8) {
  const m = qrMatrix(text), quiet = 4, n = m.length + quiet * 2;
  canvas.width = canvas.height = n * scale;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#282a26';
  m.forEach((row, r) => row.forEach((v, c) => { if (v) g.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale); }));
}
