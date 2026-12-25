// 2D-Platzhalter für js/render.js (nur für Oberflächen-Tests)
export function createRenderer(canvas) {
  const g = canvas.getContext('2d');
  let mode = 'intro', intro = 0, lobby = { seats: [], lamps: 3 };
  const col = ['#ffcf33', '#ff4d7d', '#63d2ff', '#b795ff'];
  const view = () => {
    const W = canvas.width, H = canvas.height, s = Math.min(W / 32, H / 20);
    return { W, H, s, ox: W / 2 - 13 * s, oy: H / 2 - 7.5 * s };
  };
  const api = {
    resize() { canvas.width = innerWidth; canvas.height = innerHeight; },
    setMode(m) { mode = m; }, setIntro(p) { intro = p; }, setLobby(l) { lobby = l; },
    loadMission() {}, handleEvents() {},
    render(game) {
      const { W, H, s, ox, oy } = view();
      g.fillStyle = '#10233b'; g.fillRect(0, 0, W, H);
      const z = mode === 'intro' ? 1.6 - 0.6 * intro : 1;
      g.save(); g.translate(W / 2, H / 2); g.scale(z, z); g.translate(-W / 2, -H / 2);
      g.fillStyle = '#b4472f'; g.fillRect(ox - s, oy - s, 28 * s, 17 * s);
      for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#267a50' : '#2f8f5b'; g.fillRect(ox + i * 2 * s, oy, 2 * s, 15 * s); }
      g.strokeStyle = '#f3f6ee'; g.lineWidth = 2; g.beginPath(); g.arc(W / 2, H / 2, 3 * s, 0, 7); g.moveTo(W / 2, oy); g.lineTo(W / 2, oy + 15 * s); g.stroke();
      if (game) {
        for (const e of game.enemies) { if (!e.alive) continue; g.fillStyle = '#2b3038'; g.beginPath(); g.arc(ox + e.x * s, oy + e.y * s, e.r * s, 0, 7); g.fill(); }
        game.players.forEach((p, i) => { if (!p || !p.alive) return; g.fillStyle = col[i]; g.beginPath(); g.arc(ox + p.x * s, oy + p.y * s, 0.42 * s, 0, 7); g.fill(); });
        g.fillStyle = '#fff'; for (const b of game.balls) { g.beginPath(); g.arc(ox + b.x * s, oy + b.y * s, 0.12 * s, 0, 7); g.fill(); }
      }
      for (let i = 0; i < 4; i++) { const c = api.cornerScreen(i); g.fillStyle = '#dff1ff'; g.fillRect(c.x - 5, c.y - 30, 10, 30); }
      g.restore();
    },
    screenToField(x, y) { const { s, ox, oy } = view(); return { x: (x - ox) / s, y: (y - oy) / s }; },
    cornerScreen(i) { const { s, ox, oy } = view(); return { x: ox + (i % 2 ? 27.3 : -1.3) * s, y: oy + (i > 1 ? 15.6 : -0.6) * s }; },
    setReducedMotion() {}, setQuality() {}, dispose() {},
  };
  return api;
}
