// DOM-Oberfläche über dem Canvas. Hält keinen Spielzustand, main.js gibt alles herein.
import { drawQR } from './qr.js';
import { CODE_LENGTH } from './remote.js';

export const NAMES = ['Gelb', 'Himbeer', 'Eisblau', 'Flieder'];
export const COLORS = ['#ffc91f', '#ff4fa3', '#2fb4ff', '#a56bff'];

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
// federt kurz über das Ziel hinaus
const easeOutBack = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

// Fenster je Erzählschritt: [erscheint ab, weg bis] in Scroll-Fortschritt p
const BEATS = [[-0.1, 0.31], [0.34, 0.63], [0.67, 0.965]];

export function createUI(on) {
  const sections = Object.fromEntries(['intro', 'lobby', 'hud', 'briefing', 'cleared', 'end', 'pause', 'remote', 'join'].map((id) => [id, $(`#${id}`)]));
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
    b.style.setProperty('--i', String(Math.min(v, 11) - 1));
    b.append(v === Infinity ? icon('i-inf') : icon('i-tank'), el('span', '', v === Infinity ? 'endlos' : String(v)));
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
  // Wer bei einem Gastgeber mitspielt, trennt über denselben Knopf wieder
  let isClient = false;
  $('#join-open').addEventListener('click', () => (isClient ? on.joinLeave?.() : on.joinOpen?.()));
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
    // als Gast lässt sich nur der eigene Platz verlassen
    const locked = !!m.client && m.seat !== i;
    const sig = JSON.stringify([seat, choosing, info, choosing && m.options, m.touchOnly, !!m.client, locked]);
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
    how.textContent = seat || choosing || m.client ? '' : m.touchOnly ? 'Gerät wählen und losfahren' : 'Feuertaste drücken';
    dev.hidden = keys.hidden = !seat;
    how.hidden = !how.textContent;
    choices.hidden = !choosing;
    actions.hidden = choosing || locked;
    s.classList.toggle('me', !!m.client && m.seat === i);
    if (locked) { /* keine Knöpfe */ } else if (seat) {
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
    isClient = !!m.client;
    if (isClient) {
      for (const b of lifeBtns) { b.disabled = true; b.tabIndex = -1; }
      $('.step-prev').disabled = $('.step-next').disabled = true;
    } else for (const b of lifeBtns) b.disabled = false;
    $('#phones').hidden = $('#rewatch').hidden = $('#ff').hidden = isClient;
    setText($('#join-open'), isClient ? 'Verbindung trennen' : 'Mit Code mitspielen');
    const humans = m.seats.filter((s) => s && s.device !== 'bot').length;
    $('#kickoff').disabled = isClient || !humans;
    setText($('.why'), isClient
      ? (NAMES[m.seat] ? `Du bist Platz ${m.seat + 1}, ${NAMES[m.seat]}. Der Gastgeber startet gleich.` : 'Der Gastgeber startet')
      : humans ? '' : m.seats.some(Boolean)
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
    p.setAttribute('role', 'group');
    p.innerHTML = `<div class="plate-badge"><span class="plate-num"></span></div>
      <div class="plate-side"><span class="visually-hidden">${NAMES[i]}</span>
        <div class="plate-shells" aria-hidden="true"></div>
        <div class="plate-mines" aria-hidden="true"><b></b><b></b></div>
        <p class="plate-state"></p>
      </div>`;
    $('.plate-badge', p).append(icon('i-tank'));
    $('.plate-shells', p).append(...[0, 1, 2, 3].map(() => icon('i-shell')));
    corners.append(p);
    return p;
  });
  $('.hud-pause').addEventListener('click', on.pause);

  function hud(game, mission, renderer) {
    setText($('.hud-mission b'), missionName(game.missionIndex));
    setText($('.hud-mission span'), mission.name);
    const vw = innerWidth, vh = innerHeight;
    // Wird mit den Daumen gespielt, bleiben die unteren Ecken frei: alle Tafeln stehen oben
    const touch = !$('#touch').hidden;
    $('.turn-hint').hidden = !(touch && vh > vw);
    plates.forEach((node, i) => {
      const p = game.players[i];
      node.hidden = !p;
      if (!p) return;
      const endless = !Number.isFinite(p.lives);
      const inFlight = game.shells.reduce((n, b) => n + (b.owner.kind === 'p' && b.owner.id === i ? 1 : 0), 0);
      const respawning = !p.alive && !p.out;
      const sig = `${p.lives}|${inFlight}|${p.minesLeft}|${p.out}|${respawning ? Math.ceil(p.respawnT) : ''}`;
      if (node.dataset.sig !== sig) {
        node.dataset.sig = sig;
        node.classList.toggle('out', p.out);
        node.classList.toggle('down', p.out || respawning);
        const num = $('.plate-num', node);
        if (endless) num.replaceChildren(icon('i-inf'));
        else num.textContent = String(Math.max(0, p.lives));
        node.querySelectorAll('.plate-shells svg').forEach((d, k) => d.classList.toggle('gone', k >= 4 - inFlight));
        node.querySelectorAll('.plate-mines b').forEach((d, k) => d.classList.toggle('gone', k >= p.minesLeft));
        $('.plate-state', node).textContent = p.out ? 'Raus' : respawning ? `Zurück in ${Math.ceil(p.respawnT)}` : '';
        node.setAttribute('aria-label', `${NAMES[i]}: ${endless ? 'unendlich' : p.lives} Leben, ${4 - inFlight} Granaten, ${p.minesLeft} Minen`);
      }
      if (touch) {
        const w = node.offsetWidth, m = 6;
        const right = i % 2, inner = i > 1;
        const portrait = vh > vw;
        const step = w + 6;
        const x = portrait ? vw / 2 + ([-2, 1, -1, 0][i]) * step + 3
          : right ? vw - w - m - (inner ? step : 0) : m + (inner ? step : 0);
        const y = portrait ? $('.hud-mission').offsetHeight + 18 : m;
        node.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
        return;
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
    const inn = reduced ? 1 : range(t, 0, 0.4);
    const out = reduced ? 0 : range(t, 2.25, 2.6);
    node.style.opacity = String(Math.min(1, inn * 2.5) * (1 - out));
    // Banner fällt von oben herein und federt nach
    $('.banner', node).style.transform = reduced ? 'none' : `translateY(${(easeOutBack(inn) - 1) * 45 - out * 6}vh)`;
  }

  function scoreItem(i, big, small) {
    const li = el('li');
    li.style.setProperty('--c', COLORS[i]);
    li.style.setProperty('--i', String(i));
    li.append(el('b', '', String(big)), el('span', '', `${NAMES[i]}${small ? ` ${small}` : ''}`));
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
    const most = Math.max(1, ...data.rows.map((r) => r.kills));
    $('.results tbody').replaceChildren(...data.rows.map((r) => {
      const tr = el('tr');
      const th = el('th', '', NAMES[r.i]);
      th.scope = 'row';
      tr.style.setProperty('--c', COLORS[r.i]);
      tr.style.setProperty('--h', String(r.kills / most)); // Höhe der Säule
      tr.style.setProperty('--i', String(r.i));
      tr.setAttribute('role', 'row');
      th.setAttribute('role', 'rowheader');
      const cells = [r.kills, r.deaths].map((n) => {
        const td = el('td', '', String(n));
        td.setAttribute('role', 'cell');
        return td;
      });
      tr.append(th, ...cells);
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
    $('#pause-note').hidden = !data.client;
    setText($('#p-sfx'), `Geräusche ${data.sfx ? 'an' : 'aus'}`);
    $('#p-sfx').setAttribute('aria-pressed', String(data.sfx));
    setText($('#p-music'), `Musik ${data.music ? 'an' : 'aus'}`);
    $('#p-music').setAttribute('aria-pressed', String(data.music));
    $('.keys tbody').replaceChildren(...data.seats.map(({ i, label, bot }) => {
      const tr = el('tr');
      const th = el('th');
      th.scope = 'row';
      th.style.setProperty('--c', COLORS[i]);
      th.append(el('span', 'chip', `${i + 1} ${NAMES[i]}`), el('small', '', bot ? 'KI' : label.name));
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

  /* ---------- Handy oder PC verbinden (Gastgeber) ---------- */
  const qrInto = (canvas, url) => {
    try { drawQR(canvas, url); canvas.hidden = false; } catch { canvas.hidden = true; }
  };
  const padToggle = $('#remote-padtoggle'), padBox = $('#remote-padbox'), copy = $('#remote-copy');
  const showPadBox = (yes) => { padBox.hidden = !yes; padToggle.setAttribute('aria-expanded', String(yes)); };
  padToggle.addEventListener('click', () => showPadBox(padBox.hidden));
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('.remote-body').dataset.url);
      copy.textContent = 'Link kopiert';
    } catch {
      // ohne Zwischenablage: Adresse markieren
      getSelection().selectAllChildren($('.remote-url'));
      copy.textContent = 'Bitte von Hand kopieren';
    }
  });

  // Namen kommen von fremden Geräten: nur als Text einsetzen
  function deviceItem(d, k) {
    const p = typeof d === 'number' ? { slot: d } : d;
    const seat = Number.isInteger(p.seat) && NAMES[p.seat] ? p.seat : null;
    const own = !!p.view && p.view !== 'pad'; // eigenes Bild oder nur Controller
    const name = String(p.name || `${own ? 'Gerät' : 'Handy'} ${(p.slot ?? k) + 1}`).slice(0, 24);
    const li = el('li');
    if (seat != null) li.style.setProperty('--c', COLORS[seat]);
    li.append(el('b', '', name), el('span', '', `${own ? 'eigenes Bild' : 'nur Controller'}${seat != null ? `, Platz ${seat + 1} ${NAMES[seat]}` : ', noch ohne Platz'}`));
    return li;
  }

  function remote(data) {
    if (!data) { showPadBox(false); return show('remote', false); }
    const body = $('.remote-body');
    const status = $('.remote-status');
    setText(status, data.error ? `Die Verbindung klappt nicht: ${data.error} Prüft die Internetverbindung und versucht es noch einmal, oder spielt an diesem Gerät.`
      : data.url ? '' : 'Verbindung wird aufgebaut …');
    status.classList.toggle('bad', !!data.error);
    body.hidden = !data.url || !!data.error;
    if (!body.hidden) {
      if (body.dataset.url !== data.url) {
        body.dataset.url = data.url;
        qrInto($('.qr'), data.url);
        setText($('.remote-url'), data.url);
        copy.textContent = 'Link kopieren';
      }
      setText($('.remote-code'), data.code || '');
      $('.remote-alt').hidden = !data.padUrl;
      if (data.padUrl && body.dataset.pad !== data.padUrl) {
        body.dataset.pad = data.padUrl;
        qrInto($('.qr-pad'), data.padUrl);
        setText($('.remote-padurl'), data.padUrl);
      }
      const list = $('.remote-pads');
      const sig = JSON.stringify(data.pads || []);
      if (list.dataset.sig !== sig) {
        list.dataset.sig = sig;
        list.replaceChildren(...(data.pads?.length ? data.pads.map(deviceItem) : [el('li', 'none', 'Noch kein Gerät verbunden.')]));
      }
    }
    return show('remote', true);
  }
  $('#remote-close').addEventListener('click', on.remoteClose);

  /* ---------- Mit Code mitspielen (Gast) ---------- */
  const joinForm = $('.join-form'), joinCode = $('#join-code');
  joinCode.maxLength = CODE_LENGTH;
  joinCode.addEventListener('input', () => { joinCode.value = joinCode.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  joinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = joinCode.value.trim().toUpperCase();
    if (code.length < joinCode.maxLength) {
      setText($('.join-text'), `Der Code hat ${joinCode.maxLength} Zeichen.`);
      joinCode.focus();
      return;
    }
    on.join?.(code);
  });
  $('#join-again').addEventListener('click', () => on.joinOpen?.());
  $('#join-leave').addEventListener('click', () => on.joinLeave?.());
  let joinState = null;

  function join(data) {
    if (!data) { joinState = null; return show('join', false); }
    const { state } = data;
    const changed = state !== joinState;
    joinState = state;
    const seat = state === 'waiting' && Number.isInteger(data.seat) && NAMES[data.seat] ? data.seat : null;
    joinForm.hidden = state !== 'enter';
    $('#join-again').hidden = state !== 'error';
    setText($('#join-leave'), state === 'waiting' ? 'Verlassen' : state === 'connecting' ? 'Abbrechen' : 'Zurück');
    const text = $('.join-text');
    text.className = `join-text ${state}`;
    if (seat != null) text.style.setProperty('--c', COLORS[seat]);
    else text.style.removeProperty('--c');
    if (state === 'enter') {
      if (changed) joinCode.value = data.code || '';
      if (changed || data.error) setText(text, data.error || '');
    } else {
      setText(text, state === 'connecting' ? 'Verbindung zum Gastgeber wird aufgebaut …'
        : state === 'waiting' ? (seat != null ? `Du bist Platz ${seat + 1}, ${NAMES[seat]}. Der Gastgeber startet gleich.`
          : data.hostSeats?.every(Boolean) ? 'Alle vier Plätze sind besetzt. Sobald einer frei wird, bist du dran.'
          : 'Du bist verbunden. Der Gastgeber startet gleich.')
        : String(data.error || 'Das hat nicht geklappt. Prüfe den Code und die Internetverbindung.'));
    }
    // Plätze beim Gastgeber
    const seatsNow = state === 'waiting' && Array.isArray(data.hostSeats) ? data.hostSeats : [];
    $('.join-seats').replaceChildren(...seatsNow.slice(0, 4).map((s, i) => {
      const li = el('li', `${s ? 'taken' : ''}${i === seat ? ' me' : ''}`, String(i + 1));
      li.style.setProperty('--c', COLORS[i]);
      li.setAttribute('aria-label', `Platz ${i + 1} ${NAMES[i]}: ${i === seat ? 'du' : s ? 'besetzt' : 'frei'}`);
      return li;
    }));
    const opened = show('join', true);
    if (changed) {
      const target = state === 'enter' ? joinCode : state === 'error' ? $('#join-again') : $('#join-leave');
      target.focus({ preventScroll: true });
    }
    return opened;
  }

  return {
    show, intro, lobby, hud, briefing, briefingFrame, cleared, end, pause, remote, join,
    fatal(text) { const f = $('#fatal'); f.textContent = text; f.hidden = false; },
  };
}
