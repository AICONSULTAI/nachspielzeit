# Kettenreaktion – Bauplan

Panzerspiel für 1 bis 4 Personen gleichzeitig vor einem Bildschirm. Von oben gesehene Arenen, abprallende
Granaten, Minen, Einsatz für Einsatz stärkere Feindpanzer. Name, Look, Gegner, Level, Musik und Texte sind für
dieses Spiel erfunden. Nichts aus anderen Spielen nachbauen: keine Holzklötze, kein Spielzeugtisch, keine
fremden Level, keine fremden Melodien.

## Die Idee

Die Eiserne Kolonne ist über Nacht durchgebrochen. Vier Panzer sind übrig und fahren ihr entgegen: 20 Einsätze
durch Wüste, Hafen, Schnee und Festung. Am Ende steht der Koloss.

**Signatur: Leben sind Reservepanzer.** Am oberen und unteren Rand hat jeder Spieler ein Depot. Dort parken so
viele kleine Panzer in seiner Farbe, wie Leben eingestellt sind (1 bis 10 oder unendlich). Wer getroffen wird,
verliert einen Reservepanzer: Er rollt aus dem Depot, und der Stellplatz bleibt leer.

**Titel:** Ketten wie Panzerketten, Reaktion wie Minen, die sich gegenseitig zünden.

## Technik

- Reine ES-Module, kein Build, kein Framework, nicht minifiziert. Läuft über jeden statischen Server.
- Importmap in `index.html`: `"three"` → `./vendor/three/three.module.min.js`. Addons liegen unter
  `./vendor/three/postprocessing/*.js`.
- Keine externen Requests (Ausnahme: PeerJS-Vermittlung, nur wenn jemand Handys als Controller zuschaltet).
- Muss auch in einem iframe mit `sandbox` laufen: kein alert/confirm/prompt, `localStorage` und
  `navigator.getGamepads()` immer in try/catch.
- Spieltexte Deutsch mit echten Umlauten. Code-Bezeichner Englisch, Kommentare knapp auf Deutsch.

## Koordinaten

Feld `W = 26` mal `H = 15` Zellen, Einheit = 1 Zelle. `x` nach rechts 0..26, `y` nach unten 0..15 (im
Renderer: x → X, y → Z, Ursprung Feldmitte, also `X = x - 13`, `Z = y - 7.5`). Winkel in Radiant,
0 = nach rechts, positiv = im Uhrzeigersinn auf dem Schirm (also `atan2(dy, dx)` mit y nach unten).
Der Feldrand ist eine Wand. Zelle (c, r) hat ihre Mitte bei (c + 0.5, r + 0.5).

Ecken und Depots: 0 = oben links, 1 = oben rechts, 2 = unten links, 3 = unten rechts.

## js/levels.js

```js
export const MISSIONS = [ { label:'Einsatz 1', name:'Vorposten', line:'…', act:0, map:[15 Strings à 26 Zeichen] }, … ] // 20 Stück
```

Zeichen: `.` Boden · `#` Mauer (feste Wand, Granaten prallen ab) · `X` Kistenstapel (feste Wand, durch
Minen-Explosion zerstörbar) · `~` Graben (Panzer kommen nicht durch, Granaten fliegen drüber) ·
`1 2 3 4` Startplatz der Spieler (nahe der jeweiligen Ecke) · Gegner `P O D K B T W N R` (siehe unten);
**kleingeschriebene** Gegnerbuchstaben erscheinen nur ab 3 Spielern.
`act`: 0 = Wüste (Einsatz 1–5), 1 = Hafen bei Nacht (6–10), 2 = Schnee (11–15), 3 = Festung (16–20).

## Fahrzeuge und Regeln

| Was | Werte |
|---|---|
| Spielerpanzer | Radius 0.42, Tempo 3.2, Rumpf dreht zur Fahrtrichtung, Turm frei |
| Granate (Geschoss) | Radius 0.12, Tempo 7, prallt 1× ab, dann weg; höchstens 4 eigene Granaten unterwegs, 0.22 s Pause |
| Mine (Mine) | höchstens 2 liegend, nach 0.8 s scharf, zündet nach 7 s, bei Granatentreffer sofort, oder wenn ein Gegner näher als 1.1 kommt; Radius 2.1; Kettenreaktion; zerstört `X` |
| Treffer | Ein Treffer = raus. Granate gegen Granate: beide weg. Eigene Granaten treffen auch einen selbst (nach dem ersten Abpraller) |
| Leben (Reservepanzer) | einstellbar 1 bis 10 oder unendlich, pro Spieler. Treffer = ein Reservepanzer weg, nach 2.5 s Wiedereinstieg am eigenen Depot mit 2 s Schutz. Kein Reservepanzer mehr = raus |
| Ersatzpanzer | nach Mission 5, 10, 15 bekommt jeder einen Reservepanzer zurück (höchstens bis zum Startwert), auch wer schon raus ist |
| Vorbei | alle raus → `over`. Mission 20 geschafft → `finale` |
| Teambeschuss | Option, Standard aus: Granaten von Mitspielern fliegen durch, Explosionen schaden nicht |

Gegner (Radius 0.42, ein Treffer, wenn nicht anders gesagt; eigene Granaten der Gegner treffen Gegner nicht):

| Zeichen | id | Name | Verhalten |
|---|---|---|---|
| P | `bunker` | Bunker | steht fest, fährt aus dem Boden aus (2.6 s oben, 1.8 s unten). Unten unverwundbar, Granaten rollen drüber. Zielt direkt, Granate Tempo 5, 0 Abpraller |
| O | `spaeher` | Späher | fährt Streife (1.6), schießt bei Sichtlinie, Granate 5.5, 1 Abpraller, Pause 1.8 s |
| D | `kreuzer` | Kreuzer | langsam (0.9), dreht sich dauernd, schießt alle 2.4 s vier Granaten über Kreuz |
| K | `ramme` | Ramme | keine Kanone. Sieht sie jemanden: 0.6 s Hochdrehen (`alert`), dann Sturm geradeaus mit 6.0; Berührung = Treffer. Rammt sie eine Wand: 1.2 s benommen. Frisst Minen ungestraft auf |
| B | `querschlaeger` | Querschläger | langsam (1.2), rechnet Schüsse über 1–2 Mauern, Granate 6.5, 2 Abpraller, Pause 2.6 s |
| T | `schild` | Schildpanzer | trägt vorn einen Schild (120°), Granaten prallen daran ab. Dreht sich langsam (1.3 rad/s) zum nächsten Spieler, Tempo 1.0. Nur von hinten, seitlich oder per Mine zu treffen. Schießt alle 2.8 s |
| W | `salve` | Salvenpanzer | Salve aus 5 Granatenn im Fächer (0.12 s Abstand), danach 3.5 s Pause, Tempo 1.3 |
| N | `nebler` | Nebelpanzer | legt Rauch (Radius 3, 6 s), in dem Gegner schwer zu sehen sind, und Minen; Tempo 2.0, weicht aus |
| R | `koloss` | Koloss | Endgegner, Radius 1.3, HP 10 + 4 je Spieler (Mission 10: die Hälfte). Drei rotierende Schildplatten (je 80°), Treffer nur durch die Lücken oder per Mine (2 HP). Phasen bei 66 % und 33 %: ruft je 2 Späher. Angriffe im Wechsel: Ring aus 12 Granatenn mit Lücke, gezielte Dreiersalve |

Kein Gegner schießt in den ersten 1.5 s einer Mission. Spieler sollen Schüsse kommen sehen: Vor jedem Schuss
0.25 s Ansage über `e.windup` (0..1).

## js/sim.js (reine Logik, kein DOM, läuft in Node)

```js
export const W = 26, H = 15, PLAYER_R = 0.42, SHELL_R = 0.12, MINE_R = 2.1;
export function createGame({ seats, lives, friendlyFire, startMission = 0, seed = 1 }) // seats: Array(4) aus null | { bot: boolean }
export function startMission(game, index)   // baut Feld auf, phase = 'briefing'
export function step(game, inputs, dt)      // inputs: Array(4) aus Input | null; dt fest 1/60
export function drainEvents(game)           // gibt Ereignisse seit letztem Aufruf zurück und leert sie
```

`lives`: 1..10 oder `Infinity`.

```js
Input  = { mx, my,          // -1..1, Fahrtrichtung
           aim,             // Winkel in rad oder null
           autoAim,         // true: Turm folgt dem nächsten sichtbaren Gegner, sonst Fahrtrichtung
           fire, mine }      // gehalten? Mine nur auf Flanke
game = {
  time, missionIndex, phase, phaseT,   // phase: 'briefing' (2.6 s) → 'play' → 'cleared' (2.4 s) → nächste Mission | 'finale'; oder 'over'
  settings: { lives, friendlyFire },
  tiles,      // Uint8Array(W*H): 0 Boden, 1 Mauer, 2 Kiste, 3 Graben; tileAt(game,c,r) exportieren
  players: [ null | { id, bot, x, y, dir, aim, vx, vy, alive, out, lives, maxLives, respawnT, protectT, shots, minesLeft, kills, deaths } ], // Länge 4
  enemies: [ { id, type, x, y, dir, aim, alive, hp, maxHp, r, windup, up /*poller 0..1*/, charging, stunned, shieldAngle, panels /*Winkel[] beim kurator*/ } ],
  shells:   [ { id, x, y, vx, vy, bounces, owner: { kind:'p'|'e', id }, type } ],
  mines:    [ { id, x, y, owner, fuse, armed } ],
  smokes:  [ { id, x, y, r, t, life } ],
}
```

`step` in Phase `briefing`: nichts bewegt sich, Türme dürfen zielen. `cleared` → startet selbst die nächste
Mission. In `over`/`finale` passiert nichts mehr.

Ereignisse: `{ type, … }`
`missionstart {index}` · `play` · `fire {x,y,angle,owner}` · `bounce {x,y}` · `shellpop {x,y}` · `shield {x,y}` ·
`minedrop {x,y,owner}` · `explode {x,y,r}` · `cratebreak {c,r}` · `kill {kind:'p'|'e', id, enemyType, x, y, by}` ·
`lifelost {player, left}` · `lifegain {player, left}` · `playerout {player}` · `respawn {player,x,y}` ·
`alert {id,x,y}` · `smoke {x,y,r}` · `bosshit {id,hp,maxHp,x,y}` · `bossphase {id,phase}` · `missionclear {index}` · `over` · `finale`

## js/ai.js

`enemyThink(game, enemy, dt, api)` und `botInput(game, playerId, dt) → Input` (Bots spielen fair mit: weichen
Granatenn aus, schießen bei Sichtlinie, fahren nicht in eigene Minen).
`api = { fire(enemy, angle, {speed,bounces}), dropMine(enemy), dropSmoke(enemy), rng(), lineOfSight(x1,y1,x2,y2), blockedForVehicle(x,y,r) }`.

## js/render.js

```js
export function createRenderer(canvas) → {
  resize(),                       // liest Elementgröße, setzt Pixelratio
  setMode('intro'|'lobby'|'game'),
  setIntro(p),                    // 0..1, Kameraflug über die Kolonne in die Arena, reine Funktion von p
  setLobby({ seats:[null|{bot}]×4, lives }),   // Depots zeigen so viele Reservepanzer wie eingestellt; besetzter Platz = Panzer fährt ein
  loadMission(game),              // baut Banden, Kisten, Gräben, Licht für act/missionIndex
  handleEvents(events, game),     // Funken, Explosion, Reservepanzer rollt aus, Kamerawackeln …
  render(game | null, dt),        // zeichnet; verwaltet Meshes je id selbst
  screenToField(clientX, clientY) → { x, y },
  cornerScreen(i) → { x, y },     // CSS-Pixel am äußeren Ende von Depot i, für die HUD-Anker
  setReducedMotion(bool), setQuality('high'|'low'|'auto'), dispose()
}
```

### Bild

Gilt: `notizen/STIL.md`. Vier Schauplätze: Insel (Wiese im Sand, Meer), Hafen (heller Tag), Schneeland, Lavaburg.
Glatte Flächen, runde Blöcke, Panzer mit Augen (Spieler freundlich, Feinde mit Brauen, Kuppel in der Typfarbe).
Rot nur für Gefahr: Feindkreise und Feindgranaten. Getroffene Panzer hüpfen und verpuffen in etwa 0,5 s.

## js/audio.js

```js
export function createAudio() → { unlock(), setMusic(on), setSfx(on), setAct(n), setIntensity(0..1), handleEvents(events), lobby(), stop(), jingle('clear'|'over'|'finale') }
```
Alles per WebAudio synthetisiert, eigene Komposition.

## js/input.js

```js
export const DEVICES = { mouse, arrows, ijkl, pad0..pad3, touch, phone0..phone3, bot }
export function createInput({ screenToField, getPlayer }) → { poll(), read(deviceId, playerId) → Input, onJoin(cb(deviceId)), onPause(cb), labels(deviceId) → { name, move, aim, fire, mine }, attachRemote(remote) }
```

- `mouse`: WASD, Maus zielt, linke Taste schießt, rechte Taste oder Leertaste legt Mine.
- `arrows`: Pfeiltasten, Enter schießt, rechte Umschalttaste legt Mine, `autoAim`.
- `ijkl`: IJKL, O schießt, U legt Mine, `autoAim`.
- `padN`: linker Stick fährt, rechter Stick zielt (losgelassen: `autoAim`), RT oder A schießt, LT oder B legt Mine, Start = Pause.
- `touch`: linker Daumen fährt, rechter Daumen zielt und schießt, eigener Minen-Knopf.

Beitreten im Lobby-Bildschirm: Feuertaste des jeweiligen Geräts.

## js/remote.js und pad.html (Handy als Controller)

`createRemote({ onChange }) → { open() → Promise<{ code, url }>, close(), pads: [ null | { id, connected, input } ×4 ] }`
Host-Peer-ID `kettenreaktion-<CODE>`, Code 5 Zeichen ohne 0/O/1/I. `pad.html#CODE` zeigt zwei Daumenflächen und den
Minen-Knopf, sendet 30×/s Eingaben, bekommt `{ seat, color, lives, alive }` zurück und färbt sich entsprechend.

## js/net.js (Mitspielen mit eigenem Bild)

- Der Gastgeber rechnet, Mitspieler zeichnen. Beitritt über `index.html#raum-CODE` oder den Code (5 Zeichen).
  Höchstens vier Geräte, Controller mitgezählt. Ist alles belegt, weicht eine KI.
- Etwa 25 Stände je Sekunde über einen Kanal ohne Wiederholung, Ereignisse und Kacheln über den zuverlässigen Kanal.
  Anzeige rund 90 ms hinter dem Gastgeber, der eigene Turm folgt sofort.
- Gastgeber-Tab verdeckt: Die Simulation läuft weiter, solange Mitspieler verbunden sind.
- Mitspieler weg: Die KI übernimmt, dieselbe Sitzung bekommt den Platz zurück. Wer während eines laufenden Spiels neu
  dazukommt, schaut bis zur nächsten Aufstellung zu.
- Alles Empfangene wird geprüft (Typ, Bereich, Größe, Rate) und nur als Text angezeigt.

## js/ui.js, js/main.js, index.html, css/style.css

DOM-Oberfläche über dem Canvas: Intro-Film (scrollen), Lobby, HUD, Einblendungen, Pause, Ende.
