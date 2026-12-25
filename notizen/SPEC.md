# Kettenreaktion – Bauplan (Fassung 3: klassisches Panzerspiel auf dem Holztisch)

Regeln, Gegner und Ablauf folgen dem klassischen Panzer-Minispiel der Wii so eng wie möglich. Eigenes bleibt: Name,
Modelle, Texte, Musik, Zeichnung der Felder. Keine fremden Dateien, Logos, Figuren, Melodien.

Technik: ES-Module ohne Bauschritt, Three.js r170 (`docs/vendor/three`), PeerJS. Alles unter `docs/` (GitHub Pages).
Weggefallen und nirgends mehr zu verwenden: Vorgeschichte (intro), Einsatznamen, Schauplätze (`act`), Depots, Leben je
Spieler, Wiedereinstieg, Rauch, Bunker/Ramme/Schild/Koloss.

## Koordinaten

Feld `W = 22` Spalten × `H = 17` Zeilen (aus `sim.js`). Einheit = Kachel. x nach rechts, y nach unten (im Bild nach vorn).
Winkel in rad, 0 = rechts, wachsend im Uhrzeigersinn (y nach unten). Three: X = x − W/2, Z = y − H/2, Y nach oben.
Panzer-Radius 0,42. Geschoss-Radius 0,12.

## Regeln

- 1 bis 4 Spieler, freie Plätze auf Wunsch KI. Alle zusammen gegen die Feindpanzer.
- Ein Treffer zerstört jeden Panzer, egal wessen Geschoss: Feinde erwischen sich gegenseitig, der eigene Abpraller
  trifft einen selbst. `friendlyFire` (Vorgabe an) regelt nur Treffer zwischen Mitspielern.
- Spieler: höchstens 5 Geschosse in der Luft, 1 Abpraller, 2 Minen. Panzer drehen erst die Wanne, dann fahren sie; vor
  und zurück ist gleich gut.
- Geschosse löschen sich gegenseitig, zünden Minen und fliegen über Löcher. Panzer kommen nicht über Löcher.
- Mine: 10 s Zünder, blinkt in den letzten 3 s rot. Kommt ein Gegner des Legers nahe, geht sie sofort hoch.
  Wirkradius `MINE_R`, trifft alle, auch den Leger. Sprengt Kork.
- Wer getroffen ist, schaut bis zum Ende des Einsatzes zu. Sind alle weg: ein Leben weniger, derselbe Einsatz noch
  einmal, zerstörte Feinde bleiben weg.
- Leben gehören dem Team: 1 bis 10 oder endlos (Vorgabe 3). Nach jedem 5. Einsatz eines dazu.
- 100 Einsätze. Die ersten 20 sind von Hand gezeichnet; wer Einsatz 20 schafft, schaltet 21 bis 100 frei.

## Feindpanzer

| type | Name | Farbe | fährt | Geschosse | Abpraller | Minen | ab |
|---|---|---|---|---|---|---|---|
| `braun` | Braun | `#8a5a34` | steht | 1 | 1 | – | 1 |
| `grau` | Grau | `#74767d` | langsam | 1 | 1 | – | 2 |
| `tuerkis` | Türkis | `#1f8f86` | langsam | 1 Rakete | 0 | – | 5 |
| `gelb` | Gelb | `#e8bf1c` | schnell | 1 | 1 | 4 | 8 |
| `rosa` | Rosa | `#e0578f` | langsam | 3 | 1 | – | 10 |
| `gruen` | Grün | `#3f9b3a` | steht | 2 Raketen | 2 | – | 12 |
| `violett` | Violett | `#7a45b8` | schnell | 5 | 1 | 2 | 15 |
| `weiss` | Weiß | `#f3f1ea` | langsam, unsichtbar | 5 | 1 | 2 | 30 |
| `schwarz` | Schwarz | `#29292f` | sehr schnell | 3 Raketen | 0 | 2 | 50 |

Spieler 1 bis 4: Blau `#2f6fe4`, Rot `#e23a32`, Orange `#ff8a1f`, Hellblau `#35cdec`.

## Spielobjekt (`sim.js`)

```js
game = {
  time, missionIndex, retry,                 // retry: true, wenn der Einsatz wiederholt wird
  phase, phaseT,                             // 'briefing' | 'play' | 'cleared' | 'failed' | 'over' | 'finale'
  settings: { lives, friendlyFire },
  lives,                                     // Team, Zahl oder Infinity, der laufende Versuch zählt mit
  tiles /* Uint8Array(W*H): 0 Boden, 1 Holzblock, 2 Kork (sprengbar), 3 Loch, 4 hoher Holzblock */, tilesVersion,
  players: [4 × null | { id, bot, x, y, dir, aim, vx, vy, alive, minesLeft, kills, deaths }],
  enemies: [{ id, type, x, y, dir, aim, vx, vy, alive }],
  shells: [{ id, x, y, vx, vy, rocket /* bool */, owner: { kind: 'p'|'e', id } }],
  mines: [{ id, x, y, fuse, owner }],        // rot blinken, wenn fuse < 3
  tally: { braun: 3, … },                    // vom Team zerstört, je Typ
}
createGame({ seats, lives, friendlyFire, startMission, seed })   step(game, inputs, dt)   drainEvents(game)
```

`dir` = Wanne, `aim` = Turm. `phaseT` = Sekunden seit Phasenbeginn. Dauern (aus `sim.js`): `BRIEFING = 4` (davon
`BANNER = 2.3` Vollbild-Ansage, danach liegt das Feld frei, alle stehen und dürfen schon zielen), `CLEARED = 2.6`,
`FAILED = 2.4`.

Ereignisse: `missionstart{index,retry}`, `play`, `missionclear{index}`, `missionfail{index,left}`, `lifegain{left}`, `over`,
`finale`, `fire{x,y,angle,owner,rocket}`, `bounce{x,y,n}`, `shellpop{x,y}`, `minedrop{x,y,owner}`, `explode{x,y,r}`,
`corkbreak{c,r}`, `kill{kind:'p'|'e',id,enemyType,x,y,by}`, `vanish{id,x,y}` (weißer Panzer wird unsichtbar, kurz nach `play`).

`levels.js`: `MISSIONS[i] = { map: [17 Zeilen à 22 Zeichen] }`. `enemyTypes(i, playerCount)` → Liste der Typen.

## render.js

`createRenderer(canvas)` → `{ resize, setMode('lobby'|'game'), setLobby({seats:[null|{bot}]}), loadMission(game),
handleEvents(events, game), render(game|null, dt), screenToField(clientX, clientY) → {x,y}, setPointer(seat, {x,y}|null),
setReducedMotion(b), setQuality('auto'|'high'|'low'), dispose }`. Bild siehe `STIL.md`.

- Weißer Panzer: sichtbar bis `vanish` bzw. bis Phase `play` länger als 0,5 s läuft, danach nur Kettenspuren, Geschosse,
  Minen, Rauch am Rohr. In `cleared`, `failed`, `over` wieder sichtbar.
- Abgeschossen: Explosion, dann bleibt ein farbiges **X** auf dem Boden, bis ein neuer Einsatz (`retry` = false) lädt.
- Kettenspuren bleiben auf dem Boden und verschwinden erst beim Laden.
- `setPointer`: gepunktete Linie vom Panzer zum Fadenkreuz in Spielerfarbe, nur in Phase `briefing` und `play`.

## ui.js

`createUI(on)` → `{ show(id, bool), lobby(m), hud(game, renderer), briefing({ index, retry, lives, enemies }),
briefingFrame(t, reduced), cleared(null|{ label, kills:[[seat,n]], bonus }), failed(null|{ left }), end(null|{…}), pause, remote, join,
fatal }`. Exportiert `NAMES`, `COLORS`, `ENEMIES` (type → { name, color }), `missionName(i)`.

`end({ client, kind:'over'|'finale', label, tally, total, rows:[{ i, kills, deaths }] })`: zählt die zerstörten Panzer je Farbe
nacheinander hoch, darunter die Summe und eine Medaille: Bronze ab 20, Silber ab 40, Gold ab 84, Platin ab 160.
`on`: `lives friendlyFire sound sfx music mission choose take leave kickoff phones remoteClose pause resume restart toLobby again
joinOpen join joinLeave`.

## audio.js

`createAudio()` → `{ unlock, setMusic, setSfx, lobby(), handleEvents(events), setEnemies([types der lebenden]), setEngines(n), jingle, stop }`.
Eigene Marschmusik, die sich mit den lebenden Feindtypen Schicht für Schicht aufbaut.

## net.js, remote.js

Der Gastgeber rechnet, Mitspieler zeichnen. Beitritt über `index.html#raum-CODE` (5 Zeichen), `pad.html#CODE` = nur Controller.
Rund 25 Stände je Sekunde über einen Kanal ohne Wiederholung, Ereignisse und Kacheln zuverlässig. Anzeige rund 90 ms hinter
dem Gastgeber, der eigene Turm folgt sofort. Verdeckter Gastgeber-Tab rechnet weiter. Verbindung weg: KI übernimmt, derselbe
Platz kommt zurück. Alles Empfangene wird geprüft.
