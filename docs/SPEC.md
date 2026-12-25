# Nachspielzeit – Bauplan

Eigenständiges Couch-Koop-Panzerspiel für 1 bis 4 Personen vor einem Bildschirm. Alles hier (Name, Welt,
Figuren, Gegner, Level, Musik, Texte) ist für dieses Spiel erfunden. Nichts aus anderen Spielen nachbauen:
keine Holzklötze, kein Spielzeugtisch, keine fremden Level, keine fremden Melodien.

## Die Idee

Stadion am Lindenbruch, kurz nach Mitternacht. Das Derby ist vorbei, das Flutlicht brennt noch. Die neue
Nachtautomatik KURATOR räumt alles vom Platz, was nicht Rasen ist, also auch die vier Platzwarte. Die holen
sich mit ihren Raupen den Rasen zurück: 20 Missionen, gezählt als Nachspielzeit von 90+1 bis 90+20. Bis zur
letzten wird es über dem Stadion Morgen.

**Signatur: Leben sind Flutlichtlampen.** In jeder Ecke steht ein Mast. Jeder Mast gehört einem Spieler. So
viele Leben eingestellt sind, so viele Lampen hängen am Mast. Wer getroffen wird, verliert eine Lampe: Sie
geht am Mast wirklich aus, und das Licht aus dieser Ecke wird schwächer. Weil vier Masten leuchten, wirft
jedes Objekt vier Schatten, wie bei echtem Flutlicht.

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

Ecken und Masten: 0 = oben links, 1 = oben rechts, 2 = unten links, 3 = unten rechts.

## js/levels.js

```js
export const MISSIONS = [ { label:'90+1', name:'Der erste Becher', line:'…', act:0, map:[15 Strings à 26 Zeichen] }, … ] // 20 Stück
```

Zeichen: `.` Rasen · `#` Bande (feste Wand, Bälle prallen ab) · `X` Kistenstapel (feste Wand, durch
Rauchtopf-Explosion zerstörbar) · `~` Wassergraben (Raupen kommen nicht durch, Bälle fliegen drüber) ·
`1 2 3 4` Startplatz der Spieler (nahe der jeweiligen Ecke) · Gegner `P O D K B T W N R` (siehe unten);
**kleingeschriebene** Gegnerbuchstaben erscheinen nur ab 3 Spielern.
`act`: 0 = Mitternacht (Mission 1–5), 1 = tiefe Nacht (6–10), 2 = Regen und Nebel (11–15), 3 = Dämmerung (16–20).

## Fahrzeuge und Regeln

| Was | Werte |
|---|---|
| Spieler-Raupe | Radius 0.42, Tempo 3.2, Rumpf dreht zur Fahrtrichtung, Turm frei |
| Ball (Geschoss) | Radius 0.12, Tempo 7, prallt 1× ab, dann weg; höchstens 4 eigene Bälle unterwegs, 0.22 s Pause |
| Rauchtopf (Mine) | höchstens 2 liegend, nach 0.8 s scharf, zündet nach 7 s, bei Balltreffer sofort, oder wenn ein Gegner näher als 1.1 kommt; Radius 2.1; Kettenreaktion; zerstört `X` |
| Treffer | Ein Treffer = raus. Ball gegen Ball: beide weg. Eigene Bälle treffen auch einen selbst (nach dem ersten Abpraller) |
| Leben (Lampen) | einstellbar 1 bis 10 oder unendlich, pro Spieler. Treffer = eine Lampe aus, nach 2.5 s Wiedereinstieg am eigenen Mast mit 2 s Schutz. Keine Lampe mehr = Mast dunkel, raus |
| Ersatzlampe | nach Mission 5, 10, 15 bekommt jeder eine Lampe zurück (höchstens bis zum Startwert), auch wer schon raus ist |
| Vorbei | alle Masten dunkel → `over`. Mission 20 geschafft → `finale` |
| Teambeschuss | Option, Standard aus: Bälle von Mitspielern fliegen durch, Explosionen schaden nicht |

Gegner (Radius 0.42, ein Treffer, wenn nicht anders gesagt; eigene Bälle der Gegner treffen Gegner nicht):

| Zeichen | id | Name | Verhalten |
|---|---|---|---|
| P | `poller` | Poller | steht fest, fährt aus dem Boden aus (2.6 s oben, 1.8 s unten). Unten unverwundbar, Bälle rollen drüber. Zielt direkt, Ball Tempo 5, 0 Abpraller |
| O | `ordner` | Ordner | fährt Streife (1.6), schießt bei Sichtlinie, Ball 5.5, 1 Abpraller, Pause 1.8 s |
| D | `drehkreuz` | Drehkreuz | langsam (0.9), dreht sich dauernd, schießt alle 2.4 s vier Bälle über Kreuz |
| K | `kehrer` | Kehrmaschine | keine Kanone. Sieht sie jemanden: 0.6 s Hochdrehen (`alert`), dann Sturm geradeaus mit 6.0; Berührung = Treffer. Rammt sie eine Wand: 1.2 s benommen. Frisst Rauchtöpfe ungestraft auf |
| B | `bande` | Bandenspieler | langsam (1.2), rechnet Schüsse über 1–2 Banden, Ball 6.5, 2 Abpraller, Pause 2.6 s |
| T | `tafel` | Anzeigetafel | trägt vorn einen Schild (120°), Bälle prallen daran ab. Dreht sich langsam (1.3 rad/s) zum nächsten Spieler, Tempo 1.0. Nur von hinten, seitlich oder per Rauchtopf zu treffen. Schießt alle 2.8 s |
| W | `werfer` | Ballmaschine | Salve aus 5 Bällen im Fächer (0.12 s Abstand), danach 3.5 s Pause, Tempo 1.3 |
| N | `nebler` | Nebler | legt Rauch (Radius 3, 6 s), in dem Gegner schwer zu sehen sind, und Rauchtöpfe; Tempo 2.0, weicht aus |
| R | `kurator` | KURATOR | Endgegner, Radius 1.3, HP 10 + 4 je Spieler (Mission 10: die Hälfte). Drei rotierende Schildplatten (je 80°), Treffer nur durch die Lücken oder per Rauchtopf (2 HP). Phasen bei 66 % und 33 %: ruft je 2 Ordner. Angriffe im Wechsel: Ring aus 12 Bällen mit Lücke, gezielte Dreiersalve |

Kein Gegner schießt in den ersten 1.5 s einer Mission. Spieler sollen Schüsse kommen sehen: Vor jedem Schuss
0.25 s Ansage über `e.windup` (0..1).

## js/sim.js (reine Logik, kein DOM, läuft in Node)

```js
export const W = 26, H = 15, PLAYER_R = 0.42, BALL_R = 0.12, POT_R = 2.1;
export function createGame({ seats, lamps, friendlyFire, startMission = 0, seed = 1 }) // seats: Array(4) aus null | { bot: boolean }
export function startMission(game, index)   // baut Feld auf, phase = 'briefing'
export function step(game, inputs, dt)      // inputs: Array(4) aus Input | null; dt fest 1/60
export function drainEvents(game)           // gibt Ereignisse seit letztem Aufruf zurück und leert sie
```

`lamps`: 1..10 oder `Infinity`.

```js
Input  = { mx, my,          // -1..1, Fahrtrichtung
           aim,             // Winkel in rad oder null
           autoAim,         // true: Turm folgt dem nächsten sichtbaren Gegner, sonst Fahrtrichtung
           fire, pot }      // gehalten? Rauchtopf nur auf Flanke
game = {
  time, missionIndex, phase, phaseT,   // phase: 'briefing' (2.6 s) → 'play' → 'cleared' (2.4 s) → nächste Mission | 'finale'; oder 'over'
  settings: { lamps, friendlyFire },
  tiles,      // Uint8Array(W*H): 0 Rasen, 1 Bande, 2 Kiste, 3 Graben; tileAt(game,c,r) exportieren
  players: [ null | { id, bot, x, y, dir, aim, vx, vy, alive, out, lamps, maxLamps, respawnT, protectT, shots, potsLeft, kills, deaths } ], // Länge 4
  enemies: [ { id, type, x, y, dir, aim, alive, hp, maxHp, r, windup, up /*poller 0..1*/, charging, stunned, shieldAngle, panels /*Winkel[] beim kurator*/ } ],
  balls:   [ { id, x, y, vx, vy, bounces, owner: { kind:'p'|'e', id }, type } ],
  pots:    [ { id, x, y, owner, fuse, armed } ],
  smokes:  [ { id, x, y, r, t, life } ],
}
```

`step` in Phase `briefing`: nichts bewegt sich, Türme dürfen zielen. `cleared` → startet selbst die nächste
Mission. In `over`/`finale` passiert nichts mehr.

Ereignisse: `{ type, … }`
`missionstart {index}` · `play` · `fire {x,y,angle,owner}` · `bounce {x,y}` · `ballpop {x,y}` · `shield {x,y}` ·
`potdrop {x,y,owner}` · `explode {x,y,r}` · `cratebreak {c,r}` · `kill {kind:'p'|'e', id, enemyType, x, y, by}` ·
`lampout {player, left}` · `lampon {player, left}` · `playerout {player}` · `respawn {player,x,y}` ·
`alert {id,x,y}` · `smoke {x,y,r}` · `bosshit {id,hp,maxHp,x,y}` · `bossphase {id,phase}` · `missionclear {index}` · `over` · `finale`

## js/ai.js

`enemyThink(game, enemy, dt, api)` und `botInput(game, playerId, dt) → Input` (Bots spielen fair mit: weichen
Bällen aus, schießen bei Sichtlinie, fahren nicht in eigene Rauchtöpfe).
`api = { fire(enemy, angle, {speed,bounces}), dropPot(enemy), dropSmoke(enemy), rng(), lineOfSight(x1,y1,x2,y2), blockedForVehicle(x,y,r) }`.

## js/render.js

```js
export function createRenderer(canvas) → {
  resize(),                       // liest Elementgröße, setzt Pixelratio
  setMode('intro'|'lobby'|'game'),
  setIntro(p),                    // 0..1, Kamerafahrt vom Stadiondach auf den Rasen, reine Funktion von p
  setLobby({ seats:[null|{bot}]×4, lamps }),   // Masten hängen so viele Lampen wie eingestellt; besetzter Platz = Mast an, Raupe fährt ein
  loadMission(game),              // baut Banden, Kisten, Gräben, Licht für act/missionIndex
  handleEvents(events, game),     // Funken, Explosion, Lampe aus, Kamerawackeln …
  render(game | null, dt),        // zeichnet; verwaltet Meshes je id selbst
  screenToField(clientX, clientY) → { x, y },
  cornerScreen(i) → { x, y },     // CSS-Pixel der Mastfüße, für die HUD-Anker
  setReducedMotion(bool), setQuality('high'|'low'|'auto'), dispose()
}
```

### Bild

Echtes 3D, Kamera schräg von oben (etwa 58° geneigt, wenig Perspektive), ganzes Feld plus Masten immer sichtbar.

| Rolle | Farbe |
|---|---|
| Rasen, zwei Mähstreifen | `#2f8f5b` / `#267a50` (unter kühlem Licht) |
| Tartanbahn rund ums Feld | `#b4472f` mit weißen Bahnlinien |
| Nacht, Hintergrund, UI-Grund | `#10233b` |
| Kreide, Schrift | `#f3f6ee` |
| Flutlicht | `#dff1ff`, morgens `#ffc58a` |
| Gegner | Graphit `#2b3038` mit Leuchtband je Typ |
| Spieler | 0 Signalgelb `#ffcf33`, 1 Himbeer `#ff4d7d`, 2 Eisblau `#63d2ff`, 3 Flieder `#b795ff` |

Spieler sind bunt lackiert, Gegner dunkel: Freund und Feind erkennt man sofort. Jeder Gegnertyp hat eine eigene
Silhouette. Die Spieler-Raupen sind Platzwart-Maschinen mit Ballkanone, jede mit eigenem Heckgerät:
0 Mähwerk, 1 Walze, 2 Kreidewagen, 3 Schlauchtrommel. Banden sind LED-Werbebanden mit erfundenen Sprüchen,
Kisten sind gestapelte Getränkekisten, Gräben sind Wasser mit Spiegelung. Rundherum Tribünen mit leeren Sitzen.

Licht: vier SpotLights von den Masten mit Schatten, Stärke folgt den verbliebenen Lampen (nie ganz null, damit
man immer genug sieht). Akt 0 klare Nacht, 1 tiefer und blauer, 2 Regen mit Pfützen und Dunst, 3 Dämmerung bis
warmes Morgenlicht in Mission 20. Bloom nur auf Lampen, Bällen und Explosionen.

## js/audio.js

```js
export function createAudio() → { unlock(), setMusic(on), setSfx(on), setAct(n), setIntensity(0..1), handleEvents(events), lobby(), stop(), jingle('clear'|'over'|'finale') }
```
Alles per WebAudio synthetisiert, eigene Komposition.

## js/input.js

```js
export const DEVICES = { mouse, arrows, ijkl, pad0..pad3, touch, phone0..phone3, bot }
export function createInput({ screenToField, getPlayer }) → { poll(), read(deviceId, playerId) → Input, onJoin(cb(deviceId)), onPause(cb), labels(deviceId) → { name, move, aim, fire, pot }, attachRemote(remote) }
```

- `mouse`: WASD, Maus zielt, linke Taste schießt, rechte Taste oder Leertaste legt Rauchtopf.
- `arrows`: Pfeiltasten, Enter schießt, rechte Umschalttaste legt Topf, `autoAim`.
- `ijkl`: IJKL, O schießt, U legt Topf, `autoAim`.
- `padN`: linker Stick fährt, rechter Stick zielt (losgelassen: `autoAim`), RT oder A schießt, LT oder B legt Topf, Start = Pause.
- `touch`: linker Daumen fährt, rechter Daumen zielt und schießt, eigener Topf-Knopf.

Beitreten im Lobby-Bildschirm: Feuertaste des jeweiligen Geräts.

## js/remote.js und pad.html (Handy als Controller)

`createRemote({ onChange }) → { open() → Promise<{ code, url }>, close(), pads: [ null | { id, connected, input } ×4 ] }`
Host-Peer-ID `nachspielzeit-<CODE>`, Code 5 Zeichen ohne 0/O/1/I. `pad.html#CODE` zeigt zwei Daumenflächen und den
Topf-Knopf, sendet 30×/s Eingaben, bekommt `{ seat, color, lamps, alive }` zurück und färbt sich entsprechend.

## js/ui.js, js/main.js, index.html, css/style.css

DOM-Oberfläche über dem Canvas: Intro-Film (scrollen), Lobby, HUD, Einblendungen, Pause, Ende.
