// 2D-Platzhalter für js/render.js (nur für Oberflächen-Tests): Sand, Panzer, Depots
export function createRenderer(canvas) {
  const g = canvas.getContext('2d');
  let mode = 'intro', intro = 0, lobby = { seats: [], lives: 3 };
  const col = ['#ffcf33', '#ff4d7d', '#63d2ff', '#b795ff'];
  const view = () => {
    const W = canvas.width, H = canvas.height, s = Math.min(W / 30, H / 20);
    return { W, H, s, ox: W / 2 - 13 * s, oy: H / 2 - 7.5 * s };
  };
  const tank = (x, y, s, color, dir, aim) => {
    g.save(); g.translate(x, y); g.rotate(dir);
    g.fillStyle = '#22241f'; g.fillRect(-0.48 * s, -0.42 * s, 0.96 * s, 0.22 * s); g.fillRect(-0.48 * s, 0.2 * s, 0.96 * s, 0.22 * s);
    g.fillStyle = color; g.fillRect(-0.4 * s, -0.26 * s, 0.8 * s, 0.52 * s);
    g.rotate(aim - dir); g.fillStyle = color; g.strokeStyle = '#22241f'; g.lineWidth = 0.05 * s;
    g.fillRect(0, -0.07 * s, 0.65 * s, 0.14 * s); g.beginPath(); g.arc(0, 0, 0.22 * s, 0, 7); g.fill(); g.stroke();
    g.restore();
  };
  const api = {
    resize() { canvas.width = innerWidth; canvas.height = innerHeight; },
    setMode(m) { mode = m; }, setIntro(p) { intro = p; }, setLobby(l) { lobby = l; },
    loadMission() {}, handleEvents() {},
    render(game) {
      const { W, H, s, ox, oy } = view();
      g.fillStyle = '#8f7448'; g.fillRect(0, 0, W, H);
      const z = mode === 'intro' ? 1.6 - 0.6 * intro : 1;
      g.save(); g.translate(W / 2, H / 2); g.scale(z, z); g.translate(-W / 2, -H / 2);
      g.fillStyle = '#d9b978'; g.fillRect(ox, oy, 26 * s, 15 * s);
      g.fillStyle = '#c9a866'; for (let i = 0; i < 90; i++) g.fillRect(ox + ((i * 7.3) % 25.6) * s, oy + ((i * 3.7) % 14.7) * s, 0.35 * s, 0.1 * s);
      g.fillStyle = '#9c8a68'; for (const [x, y, w, h] of [[5, 3, 4, 1], [17, 11, 4, 1], [12, 5, 1, 5]]) g.fillRect(ox + x * s, oy + y * s, w * s, h * s);
      if (mode !== 'game') { g.fillStyle = 'rgba(70,52,30,.75)'; g.font = `400 ${2.2 * s}px "Saira Stencil One"`; g.textAlign = 'center'; g.fillText('KETTENREAKTION', W / 2, oy + 4.6 * s); }
      if (game) {
        for (const e of game.enemies) if (e.alive) tank(ox + e.x * s, oy + e.y * s, s * e.r / 0.42, '#3a414a', e.dir, e.aim);
        game.players.forEach((p, i) => { if (p && p.alive) tank(ox + p.x * s, oy + p.y * s, s, col[i], p.dir, p.aim); });
        g.fillStyle = '#22241f'; for (const b of game.shells) { g.beginPath(); g.arc(ox + b.x * s, oy + b.y * s, 0.14 * s, 0, 7); g.fill(); }
      }
      // Depots oben und unten
      for (let i = 0; i < 4; i++) {
        const n = Math.min(10, Number.isFinite(lobby.lives) ? lobby.lives : 10);
        for (let k = 0; k < n; k++) tank(ox + (i % 2 ? 25.6 - k * 0.8 : 0.4 + k * 0.8) * s, oy + (i > 1 ? 15.8 : -0.8) * s, s * 0.6, col[i], i > 1 ? -1.57 : 1.57, i > 1 ? -1.57 : 1.57);
      }
      g.restore();
    },
    screenToField(x, y) { const { s, ox, oy } = view(); return { x: (x - ox) / s, y: (y - oy) / s }; },
    cornerScreen(i) { const { s, ox, oy } = view(); return { x: ox + (i % 2 ? 26.2 : -0.2) * s, y: oy + (i > 1 ? 15.8 : -0.8) * s }; },
    setReducedMotion() {}, setQuality() {}, dispose() {},
  };
  return api;
}
