# Kettenreaktion – Bauplan (Fassung 3: klassisches Panzerspiel auf dem Holztisch)

Regeln, Gegner, Felder und Ablauf folgen dem klassischen Panzer-Minispiel der Wii so eng wie möglich. Eigenes bleibt:
Name, Modelle, Oberflächen, Texte, Musik, die Startplätze für vier. Keine fremden Dateien, Logos, Figuren, Melodien.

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
- Tempo in Feldern je Sekunde (`types.js`): Spieler 2,35, Grau, Rosa und Weiß 1,45, Türkis 1,2, Gelb 2,3, Violett 2,6,
  Schwarz 3. Geschoss 4,6, Rakete 9,2.
- Raketenkiste (`ROCKETS` in `types.js`): `rakete` ist frei nach Einsatz 5, `prall` nach 12. Höchstens eine Kiste je Durchgang,
  4 bis 9 s nach dem Start, nur wo Spieler ohne Sprengen hinkommen und kein Klotz sie verdeckt. Drüberfahren lädt 3 bzw. 2
  Raketen, sie zählen als Geschosse in der Luft. Getroffen oder neuer Einsatz: weg. Die KI holt sie nicht gezielt.
- Geschosse löschen sich gegenseitig, zünden Minen und fliegen über Löcher. Panzer kommen nicht über Löcher.
- Mine: 10 s Zünder, blinkt in den letzten 3 s rot. Kommt ein Gegner des Legers nahe, geht sie sofort hoch.
  Wirkradius `MINE_R`, trifft alle, auch den Leger. Sprengt Kork.
- Wer getroffen ist, schaut bis zum Ende des Einsatzes zu. Sind alle weg: ein Leben weniger, derselbe Einsatz noch
  einmal, zerstörte Feinde bleiben weg.
- Leben gehören dem Team: 1 bis 10 oder endlos (Vorgabe 3). Nach jedem 5. Einsatz eines dazu.
- 100 Einsätze. Fest gezeichnet sind 1 bis 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90 und 100, die übrigen
  entstehen nach demselben Schema. Wer Einsatz 20 schafft, schaltet 21 bis 100 frei. Die Zahl der Feinde hängt nicht
  von der Zahl der Spieler ab: 11 bis Einsatz 5, 32 bis 10, 84 bis 20, 125 bis 30, 540 bis 100.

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
| `weiss` | Weiß | `#f3f1ea` | langsam, unsichtbar | 5 | 1 | 2 | 20 |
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
  players: [4 × null | { id, bot, x, y, dir, aim, vx, vy, alive, minesLeft, kills, deaths, load, rounds }],
  enemies: [{ id, type, x, y, dir, aim, vx, vy, alive }],
  shells: [{ id, x, y, vx, vy, rocket /* bool */, owner: { kind: 'p'|'e', id } }],
  mines: [{ id, x, y, fuse, owner }],        // rot blinken, wenn fuse < 3
  box: null | { id, x, y, kind: 'rakete'|'prall', age }, arsenal, // Kiste; so viele Raketenarten sind frei (0 bis 2)
  tally: { braun: 3, … },                    // vom Team zerstört, je Typ
}
createGame({ seats, lives, friendlyFire, startMission, seed, arsenal })   step(game, inputs, dt)   drainEvents(game)
```

`dir` = Wanne, `aim` = Turm. `phaseT` = Sekunden seit Phasenbeginn. Dauern (aus `sim.js`): `BRIEFING = 4` (davon
`BANNER = 2.3` Vollbild-Ansage, danach liegt das Feld frei, alle stehen und dürfen schon zielen), `CLEARED = 2.6`,
`FAILED = 2.4`.

Ereignisse: `missionstart{index,retry}`, `play`, `missionclear{index}`, `missionfail{index,left}`, `lifegain{left}`, `over`,
`finale`, `fire{x,y,angle,owner,rocket}`, `bounce{x,y,n}`, `shellpop{x,y}`, `minedrop{x,y,owner}`, `explode{x,y,r}`,
`corkbreak{c,r}`, `kill{kind:'p'|'e',id,enemyType,x,y,by}`, `vanish{id,x,y}` (weißer Panzer wird unsichtbar, kurz nach `play`),
`boxdrop{x,y,rocket}`, `boxtake{x,y,id,rocket}`, `unlock{rocket}` (mit `missionclear`).

`levels.js`: `MISSIONS[i] = { map: [17 Zeilen à 22 Zeichen], high: [Klotzhöhen in halben Klötzen] }`. `heightsOf(mission)`,
`enemyTypes(i)` → Liste der Typen.

## render.js

`createRenderer(canvas)` → `{ resize, setMode('lobby'|'game'), setLobby({seats:[null|{bot}]}), loadMission(game),
handleEvents(events, game), render(game|null, dt), screenToField(x, y) → {x,y} (Pixel der Bühne), setPointer(seat, {x,y}|null),
setReducedMotion(b), setQuality('auto'|'high'|'low'), dispose }`. Bild siehe `STIL.md`.

- Weißer Panzer: sichtbar bis `vanish` bzw. bis Phase `play` länger als 0,5 s läuft, danach nur Kettenspuren, Geschosse,
  Minen, Rauch am Rohr. In `cleared`, `failed`, `over` wieder sichtbar.
- Abgeschossen: Explosion, dann bleibt ein farbiges **X** auf dem Boden, bis ein neuer Einsatz (`retry` = false) lädt.
- Kettenspuren bleiben auf dem Boden und verschwinden erst beim Laden.
- `setPointer`: gepunktete Linie vom Panzer zum Fadenkreuz in Spielerfarbe, nur in Phase `briefing` und `play`.

## ui.js

`createUI(on)` → `{ show(id, bool), lobby(m), hud(game, here(i)), briefing({ index, lives, enemies, foe, box, keys }),
briefingFrame(t, reduced), cleared(null|{ label, kills:[[seat,n]], bonus, news }), failed(null|{ left }), end(null|{…}), pause, remote, join,
fatal }`. Exportiert `NAMES`, `COLORS`, `ENEMIES` (type → { name, color, news }), `missionName(i)`.

`end({ client, kind:'over'|'finale', label, tally, total, rows:[{ i, kills, deaths }] })`: zählt die zerstörten Panzer je Farbe
nacheinander hoch, darunter die Summe und eine Medaille: Bronze ab 11, Silber ab 32, Gold ab 84, Platin ab 125.
`on`: `lives friendlyFire sound sfx music mission choose take leave kickoff phones remoteClose pause resume restart toLobby again
joinOpen join joinLeave`.

## audio.js

`createAudio()` → `{ unlock, setMusic, setSfx, lobby(), handleEvents(events), setEnemies([types der lebenden]), setEngines(n), jingle, stop, sleep(b), running }`.
Eigener Marsch in d-Moll, 32 Takte (`SONG`, `THEME`): Thema, Antwort, heller Mittelteil in F-Dur, Thema. Thema, Trommel und Bass
laufen ab Einsatz 1 immer, jeder lebende Feindtyp bringt seine Stimme dazu. Bleibt von mehreren Feinden einer übrig, spielt nur
noch eine Klarinette über Herzschlag und Ticken. Das Thema liegt zwischen 260 und 1000 Hz, damit Handylautsprecher es wiedergeben.

`unlock()` bei jeder Berührung, bis `running` wahr ist: Am Handy gilt erst das Loslassen als Geste, und nach Anruf oder
App-Wechsel hält das System den Ton an.

## net.js, remote.js

Der Gastgeber rechnet, Mitspieler zeichnen. Beitritt über `index.html#raum-CODE` (5 Zeichen), `pad.html#CODE` = nur Controller.
Rund 30 Stände je Sekunde und alle Eingaben über einen Kanal ohne Wiederholung, Ereignisse und Kacheln zuverlässig. Fremde
Panzer laufen je nach Leitung 55 bis 240 ms hinter dem Gastgeber (`INTERP_MIN`, `INTERP_MAX`). Verbindung weg: KI übernimmt,
derselbe Platz kommt zurück. Alles Empfangene wird geprüft.

- Eingaben tragen eine Nummer `n` und Zähler `fc`, `mc` für Schuss und Mine. Der Gastgeber zählt den Unterschied, so geht
  kein Druck verloren, wenn ein Paket fehlt, und keiner zählt doppelt. Stände quittieren mit `a: [[n, Alter in ms]]`.
- Lobby: `ready` je Platz, `away`, wenn der Gastgeber sein Handy weglegt. Dann warten die Gäste bis zu 3 Minuten.

## predict.js

Der Mitspieler rechnet den eigenen Panzer und die eigenen Schüsse mit denselben Funktionen wie der Gastgeber
(`steerPlayer`, `muzzlePoint` aus `sim.js`) voraus. Kommt ein Stand, wird er mit der eigenen Stellung von damals verglichen und
die Abweichung weich nachgezogen, höchstens `LEAD_MAX = 350` ms weit. Geisterschüsse gehen in die Schüsse des Gastgebers über.
Geschosse nahe am eigenen Panzer erscheinen in der Gegenwart, weit entfernte mit der Verzögerung der übrigen Anzeige.

## Handy

- `#stage` ist die Bühne. Hochkant im Spiel wird sie per CSS um 90° gedreht (`.turned`), `toStage()` rechnet Berührungen um.
  Größen richten sich nach der Bühne (`@container stage`, `cqw`, `cqh`), nicht nach dem Fenster.
- `[data-bar="corners"]`: Anzeige links am Rand, Pause rechts oben, rechts unten Zielrad und Mine neben dem Feld
  (`placeThumbs`). Das Feld nutzt die ganze Höhe.
- Finger: Ziehen links fährt, der Stick folgt dem Daumen. Zielrad: auf dem Rad gilt die Richtung von der Mitte aus, daneben
  der Weg des Daumens. Loslassen schießt, zurück zum Anker nicht, kurzer Tipp (unter 16 px Weg) schießt geradeaus und dreht nie, `assistAim` rastet bis gut 4 Grad auf freie Feinde ein, der Turm bleibt
  danach stehen. `tilt` gleicht die schräge Sicht aus: Ziellinie und Daumen laufen auf dem Schirm gleich. Beim Abheben gilt die
  Richtung von 50 ms davor. Tipp aufs Feld schießt dorthin, halten und ziehen zielt. `pad.html` folgt denselben Regeln.
- Vibration (`buzz.js`): Schuss 18 ms, Mine nah und Kiste mittel, Treffer 70-40-110, Verlust 180-60-260. Ein schwächeres Zeichen
  schneidet ein stärkeres nicht ab. `prefs.vibe`. Der Controller bekommt `hits` im Zustand und nutzt dieselben Muster.
