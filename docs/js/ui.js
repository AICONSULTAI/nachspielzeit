// DOM-Oberfläche über dem Canvas. Hält keinen Spielzustand, main.js gibt alles herein.
import { drawQR } from './qr.js';

export const NAMES = ['Gelb', 'Himbeer', 'Eisblau', 'Flieder'];
export const COLORS = ['#ffcf33', '#ff4d7d', '#63d2ff', '#b795ff'];

export const ENEMY_NOTES = {
  P: ['Bunker', 'Unten ist er unverwundbar. Schieß erst, wenn er ausgefahren ist.'],
  O: ['Späher', 'Fährt Streife und feuert bei Sichtkontakt. Seine Granaten prallen einmal ab.'],
  D: ['Kreuzer', 'Dreht sich und feuert über Kreuz. Stell dich schräg zwischen zwei Rohre.'],
  K: ['Ramme', 'Keine Kanone: Sie dreht hoch und stürmt geradeaus. Ausweichen, gegen die Mauer laufen lassen.'],
  B: ['Querschläger', 'Schießt über ein oder zwei Mauern. Deckung reicht nicht, bleib in Bewegung.'],
  T: ['Schildpanzer', 'Vorn prallt alles ab. Triff ihn von der Seite, von hinten oder mit einer Mine.'],
  W: ['Salvenpanzer', 'Fünf Granaten im Fächer, dann lange Ladepause. Die Pause gehört dir.'],
  N: ['Nebelpanzer', 'Vernebelt die Sicht und legt Minen. Schalte ihn zuerst aus.'],
  R: ['Koloss', 'Schieß durch die Lücken zwischen den Schildplatten. Eine Mine trifft doppelt.'],
};

export const missionName = (i) => `Einsatz ${i + 1}`;
// kleine Zeichen aus den <symbol> in index.html
const icon = (id, cls) => {
  const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  n.setAttribute('class', cls ? `${id} ${cls}` : id);
  n.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${id}`);
  n.append(use);
  return n;
};

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const range = (p, a, b) => clamp((p - a) / (b - a), 0, 1);
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

// Fenster je Erzählschritt: [erscheint ab, weg bis] in Scroll-Fortschritt p
const BEATS = [[-0.1, 0.31], [0.34, 0.63], [0.67, 0.965]];

export function createUI(on) {
  const sections = Object.fromEntries(['intro', 'lobby', 'hud', 'briefing', 'cleared', 'end', 'pause', 'remote'].map((id) => [id, $(`#${id}`)]));
  const beats = [...document.querySelectorAll('.beat')];
  const hint = $('.scrollhint');

  const show = (id, yes) => {
    const s = sections[id];
    if (s.hidden === !yes) return false;
    s.hidden = !yes;
    return true;
  };

  /* ---------- Vorgeschichte ---------- */
  function intro(p, reduced) {
    beats.forEach((b, i) => {
      const [a, z] = BEATS[i];
      if (reduced) {
        const vis = p >= a && p < z + 0.03;
        b.style.opacity = vis ? '1' : '0';
        b.style.transform = 'none';
        b.setAttribute('aria-hidden', String(!vis));
        return;
      }
      const inn = easeOutCubic(range(p, a, a + 0.07));
      const out = range(p, z - 0.06, z);
      b.style.opacity = String(inn * (1 - out));
      b.style.transform = `translate3d(0, ${(1 - inn) * 28 - out * 20}px, 0)`;
      b.setAttribute('aria-hidden', String(inn * (1 - out) < 0.05));
    });
    hint.style.opacity = String(1 - range(p, 0.01, 0.06));
  }
  $('#skip').addEventListener('click', on.skip);

  /* ---------- Aufstellung ---------- */
  const seatBox = $('.seats');
  const seats = [0, 1, 2, 3].map((i) => {
    const s = el('article', 'seat');
    s.dataset.i = i;
    s.setAttribute('aria-label', `Platz ${i + 1}, ${NAMES[i]}`);
    s.innerHTML = `<span class="seat-num" aria-hidden="true">${i + 1}</span><h2 class="seat-title"></h2>
      <p class="seat-device"></p><p class="seat-keys"></p><p class="seat-how"></p><div class="seat-actions"></div><div class="choices" hidden></div>`;
    seatBox.append(s);
    return s;
  });
  const lifeRow = $('.liferow');
  const lifeValues = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, Infinity];
  const lifeBtns = lifeValues.map((v) => {
    const b = el('button', 'life');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', v === Infinity ? 'unendlich viele Leben' : `${v} Leben`);
    b.append(v === Infinity ? el('b', '', '∞') : icon('i-tank'), el('span', '', v === Infinity ? 'endlos' : String(v)));
    b.addEventListener('click', () => on.lives(v));
    lifeRow.append(b);
    return b;
  });
  // Pfeiltasten in der Lebensreihe (Radiogruppe)
  lifeRow.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    const i = lifeBtns.indexOf(document.activeElement);
    if (!d || i < 0) return;
    e.preventDefault();
    const n = clamp(i + d, 0, lifeBtns.length - 1);
    lifeBtns[n].focus();
    on.lives(lifeValues[n]);
  });
  $('.step-prev').addEventListener('click', () => on.mission(-1));
  $('.step-next').addEventListener('click', () => on.mission(1));
  $('#kickoff').addEventListener('click', on.kickoff);
  $('#ff').addEventListener('click', on.friendlyFire);
  $('#sound').addEventListener('click', on.sound);
  $('#phones').addEventListener('click', on.phones);
  $('#rewatch').addEventListener('click', on.rewatch);

  const seatButton = (label, key, fn, cls = 'btn') => {
    const b = el('button', cls, label);
    b.type = 'button';
    b.dataset.key = key;
    b.addEventListener('click', fn);
    return b;
  };

  function renderSeat(i, m) {
    const s = seats[i];
    const seat = m.seats[i];
    const choosing = m.choosing === i;
    const info = seat && m.labels(seat.device);
    const sig = JSON.stringify([seat, choosing, info, choosing && m.options, m.touchOnly]);
    if (s.dataset.sig === sig) return;
    s.dataset.sig = sig;
    const focusKey = s.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    s.classList.toggle('taken', !!seat);
    s.classList.toggle('choosing', choosing);
    const title = $('.seat-title', s), dev = $('.seat-device', s), keys = $('.seat-keys', s), how = $('.seat-how', s);
    const actions = $('.seat-actions', s), choices = $('.choices', s);
    actions.replaceChildren();
    choices.replaceChildren();
    title.textContent = seat ? NAMES[i] : `Platz ${i + 1} frei`;
    dev.textContent = seat ? (seat.device === 'bot' ? 'KI fährt mit' : info.name) : '';
    keys.textContent = !seat ? ''
      : seat.device === 'bot' ? 'Weicht aus und schießt selbst.'
      : [`${info.move}: fahren`, `${info.fire}: schießen`, `${info.mine}: Mine`].join(', ');
    how.textContent = seat || choosing ? '' : m.touchOnly ? 'Gerät wählen und losfahren' : 'Feuertaste drücken';
    dev.hidden = keys.hidden = !seat;
    how.hidden = !how.textContent;
    choices.hidden = !choosing;
    actions.hidden = choosing;
    if (seat) {
      actions.append(seatButton(seat.device === 'bot' ? 'KI rausnehmen' : 'Platz verlassen', 'leave', () => on.leave(i)));
    } else {
      actions.append(
        seatButton('Gerät wählen', 'choose', () => on.choose(i)),
        seatButton('KI fährt mit', 'bot', () => on.take(i, 'bot')),
      );
    }
    if (choosing) {
      for (const o of m.options) choices.append(seatButton(o.name, `dev-${o.id}`, () => on.take(i, o.id)));
      choices.append(seatButton('Abbrechen', 'cancel', () => on.choose(null)));
    }
    if (focusKey) {
      const next = choosing ? choices.querySelector('button')
        : s.querySelector(`[data-key="${focusKey}"]`) || actions.querySelector('button');
      next?.focus({ preventScroll: true });
    }
  }

  function lobby(m) {
    for (let i = 0; i < 4; i++) renderSeat(i, m);
    lifeValues.forEach((v, i) => {
      const b = lifeBtns[i];
      const sel = v === m.lives;
      b.classList.toggle('lit', m.lives === Infinity || v <= m.lives);
      b.setAttribute('aria-checked', String(sel));
      b.tabIndex = sel ? 0 : -1;
    });
    setText($('.livesay'), m.lives === Infinity ? 'Endlos Nachschub. Niemand fliegt raus.'
      : m.lives === 1 ? '1 Leben für jeden. Ein Treffer, und du bist raus.'
      : `${m.lives} Leben für jeden`);
    setText($('.mission-label'), missionName(m.missionIndex));
    setText($('.mission-name'), m.mission.name);
    $('.step-prev').disabled = m.missionIndex <= 0;
    $('.step-next').disabled = m.missionIndex >= m.reached;
    const humans = m.seats.filter((s) => s && s.device !== 'bot').length;
    $('#kickoff').disabled = !humans;
    setText($('.why'), humans ? '' : m.seats.some(Boolean)
      ? 'Nur KI aufgestellt. Mindestens ein Mensch muss mitfahren.'
      : 'Noch kein Platz besetzt.');
    const ff = $('#ff');
    setText(ff, `Eigenbeschuss ${m.ff ? 'an' : 'aus'}`);
    ff.setAttribute('aria-pressed', String(m.ff));
    const snd = $('#sound');
    setText(snd, `Ton ${m.sound ? 'an' : 'aus'}`);
    snd.setAttribute('aria-pressed', String(m.sound));
  }

  /* ---------- Spielanzeige ---------- */
  const corners = $('.hud-corners');
  const plates = [0, 1, 2, 3].map((i) => {
    const p = el('div', 'plate');
    p.dataset.i = i;
    p.innerHTML = `<div class="plate-top"><span class="plate-num"></span><span class="plate-name">${NAMES[i]}</span></div>
      <div class="plate-lives" aria-hidden="true"></div>
      <div class="plate-ammo" aria-hidden="true"></div>
      <p class="plate-state"></p>`;
    $('.plate-ammo', p).append(...[0, 1, 2, 3].map(() => icon('i-shell')), el('b'), el('b'));
    corners.append(p);
    return p;
  });
  $('.hud-pause').addEventListener('click', on.pause);

  function hud(game, mission, renderer) {
    setText($('.hud-mission b'), missionName(game.missionIndex));
    setText($('.hud-mission span'), mission.name);
    const vw = innerWidth, vh = innerHeight;
    plates.forEach((node, i) => {
      const p = game.players[i];
      node.hidden = !p;
      if (!p) return;
      const endless = !Number.isFinite(p.lives);
      const inFlight = game.shells.reduce((n, b) => n + (b.owner.kind === 'p' && b.owner.id === i ? 1 : 0), 0);
      const respawning = !p.alive && !p.out;
      const sig = `${p.lives}|${p.maxLives}|${inFlight}|${p.minesLeft}|${p.out}|${respawning ? Math.ceil(p.respawnT) : ''}`;
      if (node.dataset.sig !== sig) {
        node.dataset.sig = sig;
        node.classList.toggle('out', p.out);
        node.classList.toggle('down', p.out || respawning);
        $('.plate-num', node).textContent = endless ? '∞' : String(Math.max(0, p.lives));
        const dots = $('.plate-lives', node);
        dots.replaceChildren(...Array.from({ length: endless ? 0 : p.maxLives }, (_, k) => icon('i-tank', k < p.lives ? '' : 'gone')));
        node.querySelectorAll('.plate-ammo .i-shell').forEach((d, k) => d.classList.toggle('gone', k >= 4 - inFlight));
        node.querySelectorAll('.plate-ammo b').forEach((d, k) => d.classList.toggle('gone', k >= p.minesLeft));
        $('.plate-state', node).textContent = p.out ? 'Raus' : respawning ? `Zurück in ${Math.ceil(p.respawnT)}` : '';
        node.setAttribute('aria-label', `${NAMES[i]}: ${endless ? 'unendlich' : p.lives} Leben, ${4 - inFlight} Granaten, ${p.minesLeft} Minen`);
      }
      // Neben das Depot, nach außen, immer im Bild
      const a = renderer.cornerScreen(i) || { x: i % 2 ? vw : 0, y: i > 1 ? vh : 0 };
      const w = node.offsetWidth, h = node.offsetHeight, m = 6;
      const gap = Math.max(14, vw * 0.018);
      const x = clamp(i % 2 ? a.x + gap : a.x - gap - w, m, vw - w - m);
      let y = clamp(a.y - h / 2, i < 2 ? m : vh * 0.62, i < 2 ? vh * 0.38 - h : vh - h - m);
      // Passt die Tafel nicht neben das Feld, rutscht sie an den oberen bzw. unteren Rand
      const squeezed = i % 2 ? a.x + gap + w > vw - m : a.x - gap - w < m;
      if (squeezed) {
        // Hochformat: über bzw. unter das Feld, sonst an den Rand
        const free = Math.max(40, vh * 0.07);
        const below = $('.hud-mission').offsetHeight + 16;
        y = vh > vw ? clamp(i < 2 ? a.y - free - h : a.y + free * 0.4, below, vh - h - m) : i < 2 ? m : vh - h - m;
      }
      node.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    });
  }

  /* ---------- Einblendungen ---------- */
  function briefing(index, mission, newTypes) {
    setText($('.briefing-num'), missionName(index));
    setText($('.briefing-name'), mission.name);
    setText($('.briefing-line'), mission.line || '');
    $('.briefing-new').replaceChildren(...newTypes.map((t) => {
      const li = el('li');
      li.append(el('b', '', `${ENEMY_NOTES[t][0]}: `), ENEMY_NOTES[t][1]);
      return li;
    }));
  }
  // t = Sekunden seit Beginn der Ansage (2.6 s gesamt)
  function briefingFrame(t, reduced) {
    const node = sections.briefing;
    const vis = t >= 0 && t < 2.6;
    node.hidden = !vis;
    if (!vis) return;
    const inn = reduced ? 1 : easeOutCubic(range(t, 0, 0.35));
    const out = reduced ? 0 : range(t, 2.2, 2.6);
    node.style.opacity = String(inn * (1 - out));
    $('.briefing-num').style.transform = reduced ? 'none' : `scale(${1 + (1 - inn) * 0.35}) translateY(${-out * 30}px)`;
  }

  function scoreItem(i, big, small) {
    const li = el('li');
    li.style.setProperty('--c', COLORS[i]);
    li.append(el('b', '', String(big)), `${NAMES[i]}${small ? ` ${small}` : ''}`);
    return li;
  }
  function cleared(data) {
    if (!data) return show('cleared', false);
    setText($('.cleared-title'), `${data.label} geschafft`);
    $('.scorelist').replaceChildren(...data.kills.map(([i, n]) => scoreItem(i, n)));
    setText($('.spare'), data.spare ? 'Nachschub: Jeder bekommt einen Panzer zurück.' : '');
    show('cleared', true);
  }

  function end(data) {
    if (!data) return show('end', false);
    const win = data.kind === 'finale';
    setText($('#end-title'), win ? 'Der Koloss steht still' : 'Alle Panzer verloren');
    setText($('.end-sub'), win ? 'Alle 20 Einsätze geschafft. Die Eiserne Kolonne ist gestoppt.'
      : `Ihr seid bis ${data.label} gekommen: ${data.name}`);
    $('.results tbody').replaceChildren(...data.rows.map((r) => {
      const tr = el('tr');
      const th = el('th', '', NAMES[r.i]);
      th.scope = 'row';
      th.style.setProperty('--c', COLORS[r.i]);
      tr.append(th, el('td', '', String(r.kills)), el('td', '', String(r.deaths)));
      return tr;
    }));
    setText($('#again'), win ? 'Nochmal ab Einsatz 1' : `Nochmal ab ${data.label}`);
    return show('end', true);
  }
  $('#again').addEventListener('click', on.again);
  $('#end-lobby').addEventListener('click', on.toLobby);

  /* ---------- Pause ---------- */
  function pause(data) {
    if (!data) return show('pause', false);
    setText($('#p-sfx'), `Geräusche ${data.sfx ? 'an' : 'aus'}`);
    $('#p-sfx').setAttribute('aria-pressed', String(data.sfx));
    setText($('#p-music'), `Musik ${data.music ? 'an' : 'aus'}`);
    $('#p-music').setAttribute('aria-pressed', String(data.music));
    $('.keys tbody').replaceChildren(...data.seats.map(({ i, label, bot }) => {
      const tr = el('tr');
      const th = el('th', '', `${i + 1} ${NAMES[i]}`);
      th.scope = 'row';
      th.style.setProperty('--c', COLORS[i]);
      th.append(el('small', '', bot ? 'KI' : label.name));
      tr.append(th);
      for (const k of ['move', 'aim', 'fire', 'mine']) tr.append(el('td', '', bot ? (k === 'move' ? 'fährt selbst' : '') : label[k]));
      return tr;
    }));
    return show('pause', true);
  }
  $('#resume').addEventListener('click', on.resume);
  $('#restart').addEventListener('click', on.restart);
  $('#pause-lobby').addEventListener('click', on.toLobby);
  $('#p-sfx').addEventListener('click', on.sfx);
  $('#p-music').addEventListener('click', on.music);

  /* ---------- Handys ---------- */
  function remote(data) {
    if (!data) return show('remote', false);
    const body = $('.remote-body');
    setText($('.remote-status'), data.error ? `${data.error} Spielt stattdessen mit Tastatur, Maus oder Gamepad an diesem Rechner, oder prüft die Internetverbindung und versucht es noch einmal.`
      : data.url ? '' : 'Verbindung wird aufgebaut …');
    body.hidden = !data.url;
    if (data.url) {
      if (body.dataset.url !== data.url) {
        body.dataset.url = data.url;
        try { drawQR($('.qr'), data.url); $('.qr').hidden = false; } catch { $('.qr').hidden = true; }
        setText($('.remote-url'), data.url);
        setText($('.remote-code'), data.code);
      }
      const list = data.pads.map((i) => `Handy ${i + 1}`);
      setText($('.remote-pads'), list.length ? `Verbunden: ${list.join(', ')}. Feuertaste am Handy drücken, um einen Platz zu nehmen.` : 'Noch kein Handy verbunden.');
    }
    return show('remote', true);
  }
  $('#remote-close').addEventListener('click', on.remoteClose);

  return {
    show, intro, lobby, hud, briefing, briefingFrame, cleared, end, pause, remote,
    fatal(text) { const f = $('#fatal'); f.textContent = text; f.hidden = false; },
  };
}
