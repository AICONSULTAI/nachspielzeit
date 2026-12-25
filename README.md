# Nachspielzeit

Couch-Koop-Panzerspiel für 1 bis 4 Personen vor einem Bildschirm. Läuft im Browser, ohne Installation und
ohne Build-Schritt.

Kurz nach Mitternacht, das Derby ist vorbei, das Flutlicht brennt noch. Die neue Nachtautomatik KURATOR räumt
alles vom Platz, was nicht Rasen ist, also auch die vier Platzwarte. Die holen sich mit ihren Raupen den Rasen
zurück: 20 Missionen, gezählt als Nachspielzeit von 90+1 bis 90+20. Bis zur letzten wird es über dem Stadion
Morgen.

Nachspielzeit ist ein eigenständiges Spiel. Name, Welt, Fahrzeuge, Gegner, Level, Musik und Texte sind für
dieses Projekt entstanden.

## Starten

```bash
python3 -m http.server 8080
# dann http://localhost:8080 öffnen
```

Jeder andere statische Webserver geht auch. Direkt per Doppelklick auf `index.html` geht es nicht, weil Browser
ES-Module nur über http laden.

## Leben einstellen

In der Aufstellung unten in der Mitte: **Lampen pro Mast**. Jede Lampe ist ein Leben, einstellbar von 1 bis 10
oder unendlich. Wer getroffen wird, verliert eine Lampe am eigenen Flutlichtmast. Nach Mission 5, 10 und 15
bekommt jeder eine Ersatzlampe.

## Steuerung

| Gerät | Fahren | Zielen | Schießen | Rauchtopf |
|---|---|---|---|---|
| Maus & WASD | W A S D | Maus | linke Taste | rechte Taste oder Leertaste |
| Pfeiltasten | Pfeile | automatisch | Enter | rechte Umschalttaste |
| IJKL | I J K L | automatisch | O | U |
| Gamepad (bis zu 4) | linker Stick | rechter Stick | RT oder A | LT oder B |
| Handy (bis zu 4) | linker Daumen | rechter Daumen | rechten Daumen halten | Topf-Knopf |
| Touch am Gerät | linker Daumen | rechter Daumen | rechten Daumen halten | Topf-Knopf |

Beitreten: in der Aufstellung die Feuertaste des Geräts drücken. Freie Plätze kann die KI übernehmen.

Handys verbinden sich direkt mit dem Spiel (WebRTC). Für die Vermittlung wird der öffentliche PeerJS-Server
genutzt, sonst lädt das Spiel nichts von außen. Dafür muss das Spiel unter einer Adresse laufen, die das Handy
erreicht, also im Netz oder im selben WLAN, nicht unter `localhost`.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `js/sim.js`, `js/ai.js` | Spielregeln, Gegner, KI-Mitspieler. Reine Logik, läuft auch in Node |
| `js/levels.js` | die 20 Missionen als Textkarten |
| `js/render.js`, `js/render/` | Stadion, Licht, Fahrzeuge, Effekte (Three.js) |
| `js/audio.js` | alle Geräusche und die Musik, im Browser erzeugt |
| `js/input.js`, `js/remote.js`, `pad.html` | Tastatur, Maus, Gamepad, Touch, Handys |
| `js/ui.js`, `js/main.js`, `index.html`, `css/` | Oberfläche und Spielschleife |
| `docs/SPEC.md` | Bauplan mit allen Werten |

```bash
node --test tests/*.test.mjs
```

## Fremde Bestandteile

- [Three.js](https://threejs.org) (MIT), `vendor/three`
- [PeerJS](https://peerjs.com) (MIT), `vendor/peerjs.min.js`
- Schriften Saira Stencil One und Sofia Sans Condensed (SIL Open Font License 1.1), `vendor/fonts`
