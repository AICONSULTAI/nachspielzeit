// DOM-Oberfläche über dem Canvas. Hält keinen Spielzustand, main.js gibt alles herein.
import { drawQR } from './qr.js';
import { CODE_LENGTH } from './remote.js';
import { ROCKETS } from './types.js';

export const NAMES = ['Blau', 'Rot', 'Orange', 'Hellblau'];
export const COLORS = ['#2f6fe4', '#e23a32', '#ff8a1f', '#35cdec'];
// Schrift auf der Spielerfarbe: Weiß auf Blau und Rot (auf Rot nur groß verwenden), sonst Tinte
const ON_COLOR = ['#fff', '#fff', '#2b1d10', '#2b1d10'];

// news: Satz in der Ansage, wenn der Typ zum ersten Mal auftaucht
export const ENEMIES = {
  braun: { name: 'Braun', color: '#8a5a34', news: 'Braun steht still und zielt schlecht' },
  grau: { name: 'Grau', color: '#74767d', news: 'Neu: Grau fährt, aber langsam' },
  tuerkis: { name: 'Türkis', color: '#1f8f86', news: 'Neu: Türkis schießt schnelle Raketen' },
  gelb: { name: 'Gelb', color: '#e8bf1c', news: 'Neu: Gelb legt Minen' },
  rosa: { name: 'Rosa', color: '#e0578f', news: 'Neu: Rosa schießt drei Kugeln kurz hintereinander' },
  gruen: { name: 'Grün', color: '#3f9b3a', news: 'Neu: Grüne Raketen prallen zweimal ab' },
  violett: { name: 'Violett', color: '#7a45b8', news: 'Neu: Violett ist schnell, schießt viel und legt Minen' },
  weiss: { name: 'Weiß', color: '#f3f1ea', news: 'Neu: Weiß wird unsichtbar' },
  schwarz: { name: 'Schwarz', color: '#29292f', news: 'Neu: Schwarz rast, mit Raketen und Minen' },
};

export const missionName = (i) => `Einsatz ${i + 1}`;
// Medaillen nach zerstörten Panzern, höchste zuerst
// Raketenkiste: beim Freischalten, vor dem nächsten Einsatz
const BOX_TEXT = {
  rakete: ['Raketen freigeschaltet', `Rote Kiste holen: ${ROCKETS.rakete.shots} schnelle Raketen`],
  prall: ['Prallraketen freigeschaltet', `Grüne Kiste holen: ${ROCKETS.prall.shots} Raketen, die abprallen`],
};
const MEDALS = [[125, 'platin', 'Platin'], [84, 'gold', 'Gold'], [32, 'silber', 'Silber'], [11, 'bronze', 'Bronze']];

// kleine Zeichen aus den <symbol> in index.html
const icon = (id, color) => {
  const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  n.setAttribute('class', id);
  n.setAttribute('aria-hidden', 'true');
  if (color) n.style.setProperty('--body', color);
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${id}`);
  n.append(use);
  return n;
};

const rocket = (kind) => { const n = icon('i-rocket'); n.classList.add(kind); return n; };

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
const livesText = (n) => (Number.isFinite(n) ? String(Math.max(0, n)) : '∞');

export function createUI(on) {
  const sections = Object.fromEntries(['home', 'lobby', 'hud', 'briefing', 'ready', 'cleared', 'failed', 'end', 'pause', 'remote', 'join'].map((id) => [id, $(`#${id}`)]));
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const show = (id, yes) => {
    const s = sections[id];
    if (!s || s.hidden === !yes) return false;
    s.hidden = !yes;
    if (id === 'hud' && !yes) { lastPhase = null; hideGo(); }
    return true;
  };

  /* ---------- Aufstellung ---------- */
  const seatBox = $('.seats');
  const seats = [0, 1, 2, 3].map((i) => {
    const s = el('article', 'seat');
    s.dataset.i = i;
    s.setAttribute('aria-label', `Platz ${i + 1}, ${NAMES[i]}`);
    s.style.setProperty('--c', COLORS[i]);
    s.innerHTML = `<header class="seat-head"><h2 class="seat-title">${NAMES[i]}</h2><span class="seat-num">Platz ${i + 1}</span></header>
      <p class="seat-device"></p><p class="seat-keys"></p><div class="seat-actions"></div><div class="choices" hidden></div>`;
    $('.seat-head', s).prepend(icon('i-tank', COLORS[i]));
    seatBox.append(s);
    return s;
  });
  const lifeRow = $('.liferow');
  const lifeValues = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, Infinity];
  const lifeBtns = lifeValues.map((v) => {
    const b = el('button', 'life', v === Infinity ? '' : String(v));
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', v === Infinity ? 'endlos viele Leben' : `${v} Leben`);
    if (v === Infinity) b.append(icon('i-inf'), el('span', 'life-word', 'endlos'));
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
  // am Handy: dieselbe Wahl als schmaler Wähler
  let livesNow = 3;
  for (const [sel, d] of [['.life-less', -1], ['.life-more', 1]]) {
    $(sel).addEventListener('click', () => on.lives(lifeValues[clamp(lifeValues.indexOf(livesNow) + d, 0, lifeValues.length - 1)]));
  }
  // Start-Einsatz: gedrückt halten zählt weiter, immer schneller
  let holdTimer = 0, held = false;
  const stopHold = () => { clearTimeout(holdTimer); holdTimer = 0; };
  for (const [sel, d] of [['.step-prev', -1], ['.step-next', 1]]) {
    const b = $(sel);
    b.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      stopHold();
      held = false;
      let wait = 140;
      const tick = () => {
        if (b.disabled) return stopHold();
        held = true;
        on.mission(d);
        wait = Math.max(45, wait * 0.9);
        holdTimer = setTimeout(tick, wait);
      };
      holdTimer = setTimeout(tick, 420);
    });
    // Der Klick nach dem Halten zählt nicht noch einmal (Tastatur: detail 0)
    b.addEventListener('click', (e) => { if (!(held && e.detail > 0)) on.mission(d); held = false; });
    b.addEventListener('pointerleave', stopHold);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, stopHold);
  $('#kickoff').addEventListener('click', on.kickoff);
  $('#ff').addEventListener('click', on.friendlyFire);
  $('#sound').addEventListener('click', on.sound);
  $('#phones').addEventListener('click', on.phones);
  $('#qr-open').addEventListener('click', on.phones);
  $('#share').addEventListener('click', on.share);
  $('#home-open').addEventListener('click', on.homeOpen);
  $('#home-join').addEventListener('click', () => on.joinOpen());
  $('#home-solo').addEventListener('click', on.homeSolo);
  $('#home-back').addEventListener('click', on.homeBack);
  // Wer bei einem Gastgeber mitspielt, trennt über denselben Knopf wieder
  let isClient = false;
  $('#join-open').addEventListener('click', () => (isClient ? on.joinLeave?.() : on.joinOpen?.()));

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
    const mine = m.client ? m.seat === i : m.phone && seat?.device === 'touch';
    const sig = JSON.stringify([seat, choosing, info, choosing && m.options, m.touchOnly, !!m.client, locked, m.phone, mine]);
    if (s.dataset.sig === sig) return;
    s.dataset.sig = sig;
    const focusKey = s.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    s.classList.toggle('taken', !!seat);
    s.classList.toggle('choosing', choosing);
    const dev = $('.seat-device', s), keys = $('.seat-keys', s);
    const actions = $('.seat-actions', s), choices = $('.choices', s);
    actions.replaceChildren();
    choices.replaceChildren();
    dev.textContent = seat ? (mine ? 'Du' : seat.device === 'bot' ? 'KI fährt mit' : info.name)
      : m.client || choosing || m.phone ? 'Noch frei' : m.touchOnly ? 'Frei: Gerät wählen' : 'Frei: Feuertaste drücken';
    if (seat?.ready) dev.append(' ', el('span', 'ready-mark', 'bereit'));
    keys.textContent = !seat ? ''
      : seat.device === 'bot' ? 'Weicht aus und schießt selbst.'
      : [`${info.move}: fahren`, `${info.fire}: schießen`, `${info.mine}: Mine`].join(', ');
    keys.hidden = !seat;
    choices.hidden = !choosing;
    actions.hidden = locked;
    s.classList.toggle('me', !!mine);
    if (locked || (m.phone && mine)) { actions.hidden = true; } else if (m.phone) {
      actions.append(seat ? seatButton(seat.device === 'bot' ? 'KI raus' : 'Entfernen', 'leave', () => on.leave(i)) : seatButton('KI dazu', 'bot', () => on.take(i, 'bot')));
    } else if (seat) {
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
    setText($('.livesay'), m.lives === Infinity ? 'Endlos: Ihr versucht es, so oft ihr wollt.'
      : 'Sind alle getroffen, kostet das ein Leben. Nach jedem 5. Einsatz gibt es eines dazu.');
    setText($('.mission-label'), missionName(m.missionIndex));
    $('.step-prev').disabled = m.missionIndex <= 0;
    $('.step-next').disabled = m.missionIndex >= m.reached;
    isClient = !!m.client;
    sections.lobby.classList.toggle('guest', isClient);
    livesNow = m.lives;
    setText($('.life-label'), m.lives === Infinity ? 'endlos' : `${m.lives} Leben`);
    $('.life-less').disabled = isClient || m.lives === 1;
    $('.life-more').disabled = isClient || m.lives === Infinity;
    if (isClient) {
      for (const b of lifeBtns) { b.disabled = true; b.tabIndex = -1; }
      $('.step-prev').disabled = $('.step-next').disabled = true;
    } else for (const b of lifeBtns) b.disabled = false;
    $('#ff').hidden = isClient;
    invite(m);
    setText($('#join-open'), isClient ? 'Verbindung trennen' : 'Mit Code mitspielen');
    $('#join-open').hidden = !!m.phone && !isClient;
    $('#home-back').hidden = !m.phone || isClient;
    const humans = m.seats.filter((s) => s && s.device !== 'bot').length;
    const wait = m.seats.map((s, i) => (s?.view && !s.ready ? NAMES[i] : null)).filter(Boolean);
    $('#kickoff').disabled = isClient ? m.seat === null : !humans;
    $('#kickoff').classList.toggle('done', isClient && !!m.ready);
    setText($('#kickoff'), isClient ? (m.ready ? 'Du bist bereit' : 'Bereit') : 'Losfahren');
    setText($('.why'), isClient
      ? (m.away ? 'Der Gastgeber ist kurz weg. Warte, bis er zurück ist.'
        : NAMES[m.seat] ? `Du fährst den Panzer in ${NAMES[m.seat]}. Der Gastgeber startet.` : 'Der Gastgeber startet')
      : humans ? (wait.length ? `Noch nicht bereit: ${wait.join(', ')}` : '') : m.seats.some(Boolean)
      ? 'Nur KI aufgestellt. Mindestens ein Mensch muss mitfahren.'
      : 'Noch kein Platz besetzt.');
    const ff = $('#ff');
    setText(ff, `Treffer untereinander ${m.ff ? 'an' : 'aus'}`);
    ff.setAttribute('aria-pressed', String(m.ff));
    const snd = $('#sound');
    setText(snd, `Ton ${m.sound ? 'an' : 'aus'}`);
    snd.setAttribute('aria-pressed', String(m.sound));
  }

  // Raum: zu, wird geöffnet, offen (Code und Link) oder Fehler
  function invite(m) {
    const box = $('.invite'), r = m.room || {};
    box.hidden = isClient;
    box.classList.toggle('bad', !!r.error);
    setText($('.invite-text'), r.error ? `Der Raum ließ sich nicht öffnen: ${r.error}`
      : r.code ? (m.seats.every(Boolean) ? 'Alle vier Plätze sind besetzt.' : 'Schick den Link an deine Freunde. Wer ihn öffnet, sitzt sofort mit am Tisch.')
        : r.opening ? 'Der Raum wird geöffnet …' : 'Bis zu vier Leute, jeder am eigenen Handy oder PC.');
    $('.invite-code').hidden = $('#share').hidden = $('#qr-open').hidden = !r.code;
    setText($('.invite-code'), r.code || '');
    $('#phones').hidden = !!r.code || !!r.opening;
    setText($('#phones'), r.error ? 'Noch einmal versuchen' : 'Freunde einladen');
    setText($('#share'), r.shared || (m.canShare ? 'Link teilen' : 'Link kopieren'));
  }

  /* ---------- Spielanzeige: eine schmale Leiste ---------- */
  const bar = $('.hud-bar');
  $('.hud-team', bar).prepend(icon('i-tank'));
  const dots = [0, 1, 2, 3].map((i) => {
    const d = el('li');
    d.style.setProperty('--c', COLORS[i]);
    d.append(el('i'), el('b'), el('span', 'ammo'));
    $('.hud-players').append(d);
    return d;
  });
  $('.hud-pause').addEventListener('click', on.pause);

  let lastPhase = null, goTimer = 0;
  const ready = $('.ready-word');
  function hideGo() {
    clearTimeout(goTimer);
    goTimer = 0;
    show('ready', false);
  }
  function word(text) {
    setText(ready, text);
    show('ready', true);
  }

  // Vorrat eines Platzes: gelbe Scheiben sind Minen, dahinter die geladenen Raketen
  function ammo(box, mines, load, rounds) {
    box.replaceChildren(...[0, 1].map((i) => el('span', i < mines ? 'mine' : 'mine out')), ...Array.from({ length: rounds }, () => rocket(load)));
  }

  /** here(i): sitzt auf Platz i ein Mensch, der auf dieses Bild schaut? */
  function hud(game, here) {
    // Wird mit den Daumen gespielt, steht die Leiste oben
    const top = !$('#touch').hidden || matchMedia('(pointer: coarse)').matches;
    sections.hud.classList.toggle('top', top);

    if (lastPhase === 'briefing' && game.phase === 'play') {
      word('Los!');
      goTimer = setTimeout(hideGo, 600);
    } else if (goTimer && game.phase !== 'play') hideGo();
    lastPhase = game.phase;

    const m = $('.hud-mission'), narrow = document.body.dataset.bar === 'corners', label = `${narrow}${game.missionIndex}`;
    if (m.dataset.sig !== label) { // neben dem Brett ist es schmal: Wort klein über der Zahl
      m.dataset.sig = label;
      if (narrow) m.replaceChildren(el('small', '', 'Einsatz'), String(game.missionIndex + 1));
      else m.textContent = missionName(game.missionIndex);
    }
    const lives = game.lives ?? game.settings?.lives;
    setText($('.hud-team b'), `× ${livesText(lives)}`);
    $('.hud-team').setAttribute('aria-label', Number.isFinite(lives) ? `${lives} Leben` : 'endlos viele Leben');
    const foes = game.enemies.reduce((n, e) => n + (e.alive ? 1 : 0), 0);
    setText($('.hud-foes b'), String(foes));
    dots.forEach((d, i) => {
      const p = game.players[i];
      d.hidden = !p;
      if (!p) return;
      const own = here(i), rounds = (own && p.rounds) || 0;
      const sig = `${p.kills}|${p.alive}|${own ? p.minesLeft : ''}|${rounds}${p.load}`;
      if (d.dataset.sig === sig) return;
      d.dataset.sig = sig;
      d.classList.toggle('down', !p.alive);
      setText($('b', d), String(p.kills));
      $('.ammo', d).hidden = !own || !p.alive;
      if (own) ammo($('.ammo', d), p.minesLeft, p.load, rounds);
      if (own && $('.nsz-mine')) $('.nsz-mine').dataset.left = p.minesLeft;
      d.setAttribute('aria-label', `${NAMES[i]}: ${p.kills} Abschüsse${p.alive ? '' : ', getroffen'}${own ? `, ${p.minesLeft} Minen, ${rounds} Raketen` : ''}`);
    });
  }

  /* ---------- Ansage vor dem Einsatz ---------- */
  $('.briefing-team').prepend(icon('i-tank', '#fffaf0'));
  function briefing({ index, lives, enemies, foe, box, keys }) {
    hideGo();
    const hint = $('.keys-hint'), news = $('.briefing-new');
    hint.hidden = !keys.length;
    hint.replaceChildren(...keys.flatMap(([key, what]) => [el('b', '', key), ` ${what} `]));
    news.hidden = !foe && !box;
    if (foe) news.replaceChildren(icon('i-tank', ENEMIES[foe].color), ENEMIES[foe].news);
    else if (box) news.replaceChildren(rocket(box), BOX_TEXT[box][1]);
    setText($('.briefing-num'), missionName(index));
    const count = Array.isArray(enemies) ? enemies.length : enemies;
    setText($('.briefing-foes'), `Feindpanzer: ${count}`);
    setText($('.briefing-team b'), `× ${livesText(lives)}`);
  }
  // t = Sekunden seit Phasenbeginn, -1 = ausblenden. 2,3 s vollflächig, dann frei; ab 3 s "Achtung"
  function briefingFrame(t, reduced) {
    const node = sections.briefing;
    const full = t >= 0 && t < 2.65;
    node.hidden = !full;
    if (full) {
      node.style.opacity = String(1 - clamp((t - 2.3) / 0.35, 0, 1));
      const inn = reduced ? 1 : clamp(t / 0.3, 0, 1);
      $('.band', node).style.transform = inn < 1 ? `translateX(${-100 * (1 - inn) ** 3}%)` : 'none';
    }
    if (t >= 3) word('Achtung');
    else if (!goTimer) show('ready', false);
  }

  /* ---------- Zwischenstände ---------- */
  const playerItem = (i, n) => {
    const li = el('li');
    li.style.setProperty('--c', COLORS[i]);
    li.append(icon('i-tank', COLORS[i]), el('span', '', NAMES[i]), el('b', '', String(n)));
    li.setAttribute('aria-label', `${NAMES[i]}: ${n} Abschüsse`);
    return li;
  };
  function cleared(data) {
    if (!data) return show('cleared', false);
    hideGo();
    $('#cleared .scorelist').replaceChildren(...data.kills.map(([i, n]) => playerItem(i, n)));
    $('.spare').hidden = !data.bonus;
    const kind = data.news?.at(-1), won = $('.unlocked');
    won.hidden = !kind;
    if (kind) won.replaceChildren(rocket(kind), BOX_TEXT[kind][0]);
    return show('cleared', true);
  }
  $('.failed-team').prepend(icon('i-tank', '#fffaf0'));
  function failed(data) {
    if (!data) return show('failed', false);
    hideGo();
    setText($('.failed-team b'), `× ${livesText(data.left)}`);
    return show('failed', true);
  }

  /* ---------- Auszählung am Ende ---------- */
  let countFrame = 0;
  const medalFor = (n) => MEDALS.find(([min]) => n >= min);
  function setMedal(total) {
    const box = $('.medal'), m = medalFor(total);
    box.dataset.tier = m ? m[1] : 'keine';
    setText($('.medal-name'), m ? `${m[2]}medaille` : 'Bronze gibt es ab 11');
  }

  function end(data) {
    cancelAnimationFrame(countFrame);
    if (!data) return show('end', false);
    hideGo();
    const win = data.kind === 'finale';
    // unlocked: der erste Durchgang ist geschafft, danach geht es weiter
    const more = win && !!data.unlocked;
    setText($('#end-title'), more ? `${data.label} geschafft!` : win ? 'Alle Einsätze geschafft!' : 'Keine Panzer mehr');
    setText($('.end-sub'), more ? 'Ab jetzt sind die Einsätze 21 bis 100 frei.' : win ? 'Das Spielbrett gehört euch.' : `Ihr seid bis ${data.label} gekommen.`);
    const tally = data.tally || {};
    const rows = Object.entries(ENEMIES).filter(([type]) => tally[type] > 0).map(([type, e]) => {
      const li = el('li');
      const n = el('b', '', '0');
      li.append(icon('i-tank', e.color), el('span', 'visually-hidden', `${e.name}: `), n);
      li.title = e.name;
      return { li, n, max: tally[type] };
    });
    const total = data.total ?? rows.reduce((a, r) => a + r.max, 0);
    $('.tally').replaceChildren(...rows.map((r) => r.li));
    $('.tally-none').hidden = rows.length > 0;
    $('.results').replaceChildren(...data.rows.map((r) => playerItem(r.i, r.kills)));
    setText($('#again'), more ? 'Weiter mit Einsatz 21' : win ? 'Nochmal ab Einsatz 1' : `Nochmal ab ${data.label}`);
    setMedal(total);
    const sum = $('.sum b'), medal = $('.medal');

    const finish = () => {
      for (const r of rows) { r.li.classList.remove('wait'); setText(r.n, String(r.max)); }
      setText(sum, String(total));
      medal.classList.remove('wait');
    };
    if (reducedMotion.matches) finish();
    else {
      for (const r of rows) { r.li.classList.add('wait'); }
      medal.classList.add('wait');
      setText(sum, '0');
      // eine Farbe nach der anderen, zusammen höchstens rund fünf Sekunden
      const spans = rows.map((r) => Math.min(550, 140 + r.max * 60));
      let start = 0;
      const step = (now) => {
        start ||= now + 250;
        let t = now - start, done = 0;
        for (let k = 0; k < rows.length; k++) {
          const r = rows[k], p = clamp(t / (spans[k] * 0.8), 0, 1);
          if (t >= 0) r.li.classList.remove('wait');
          const v = Math.round(r.max * p);
          setText(r.n, String(v));
          done += v;
          t -= spans[k];
        }
        setText(sum, String(done));
        if (t < 150) countFrame = requestAnimationFrame(step);
        else finish();
      };
      countFrame = requestAnimationFrame(step);
    }
    return show('end', true);
  }
  $('#again').addEventListener('click', on.again);
  $('#end-lobby').addEventListener('click', on.toLobby);

  /* ---------- Pause ---------- */
  function pause(data) {
    if (!data) return show('pause', false);
    $('#pause-note').hidden = !data.client;
    setText($('#pause-note'), data.away ? 'Der Gastgeber ist kurz weg. Sobald er zurück ist, geht es weiter.'
      : 'Die Pause gilt für alle. Hat der Gastgeber angehalten, geht es erst bei ihm weiter.');
    setText($('#p-sfx'), `Geräusche ${data.sfx ? 'an' : 'aus'}`);
    $('#p-sfx').setAttribute('aria-pressed', String(data.sfx));
    setText($('#p-music'), `Musik ${data.music ? 'an' : 'aus'}`);
    $('#p-music').setAttribute('aria-pressed', String(data.music));
    $('#p-vibe').hidden = data.vibe === null;
    setText($('#p-vibe'), `Vibration ${data.vibe ? 'an' : 'aus'}`);
    $('#p-vibe').setAttribute('aria-pressed', String(!!data.vibe));
    $('.keys tbody').replaceChildren(...data.seats.map(({ i, label, bot }) => {
      const tr = el('tr');
      const th = el('th');
      th.scope = 'row';
      th.style.setProperty('--c', COLORS[i]);
      th.append(el('span', 'chip', NAMES[i]), el('small', '', bot ? 'KI' : label.name));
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
  $('#p-vibe').addEventListener('click', on.vibe);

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
    if (seat != null) { text.style.setProperty('--c', COLORS[seat]); text.style.setProperty('--on', ON_COLOR[seat]); }
    else { text.style.removeProperty('--c'); text.style.removeProperty('--on'); }
    if (state === 'enter') {
      if (changed) joinCode.value = data.code || '';
      if (changed || data.error) setText(text, data.error || '');
    } else {
      setText(text, state === 'connecting' ? (data.away ? 'Der Gastgeber ist kurz weg. Sobald er zurück ist, geht es weiter.'
        : data.again ? 'Die Verbindung ist unterbrochen. Sie wird wieder aufgebaut …' : 'Verbindung zum Gastgeber wird aufgebaut …')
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
      li.style.setProperty('--on', ON_COLOR[i]);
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
    show, lobby, hud, briefing, briefingFrame, cleared, failed, end, pause, remote, join,
    fatal(text) { const f = $('#fatal'); f.textContent = text; f.hidden = false; },
  };
}
