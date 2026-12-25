# Kettenreaktion

Panzerspiel für 1 bis 4 Personen gleichzeitig vor einem Bildschirm. Läuft im Browser, ohne Installation und ohne
Build-Schritt.

Die Eiserne Kolonne ist über Nacht durchgebrochen. Vier Panzer sind übrig und fahren ihr entgegen: 20 Einsätze
durch Wüste, Hafen, Schnee und Festung, mit abprallenden Granaten, Minen und neun Feindtypen. Am Ende steht der
Koloss.

Das Spiel gehört zum Genre der Panzer-Arenen von oben. Name, Fahrzeuge, Gegner, Level, Musik und Texte sind für
dieses Projekt entstanden.

## Starten

```bash
python3 -m http.server 8080
# dann http://localhost:8080 öffnen
```

Jeder andere statische Webserver geht auch. Direkt per Doppelklick auf `index.html` geht es nicht, weil Browser
ES-Module nur über http laden.

## Leben einstellen

In der Aufstellung unten in der Mitte: **Leben pro Panzer**, von 1 bis 10 oder unendlich. So viele Reservepanzer
parken im Depot jedes Spielers. Wer getroffen wird, verliert einen davon und fährt mit dem nächsten weiter. Nach
Einsatz 5, 10 und 15 bekommt jeder einen Reservepanzer zurück.

## Wer ist wer

Rot ist Gefahr: Feindpanzer stehen auf einem roten Kreis, ihre Granaten sind rot. Alles in Gelb, Himbeer, Eisblau
und Flieder gehört den vier Spielern.

## Steuerung

| Gerät | Fahren | Zielen | Schießen | Mine |
|---|---|---|---|---|
| Maus & WASD | W A S D | Maus | linke Taste | rechte Taste oder Leertaste |
| Pfeiltasten | Pfeile | automatisch | Enter | rechte Umschalttaste |
| IJKL | I J K L | automatisch | O | U |
| Gamepad (bis zu 4) | linker Stick | rechter Stick | RT oder A | LT oder B |
| Handy (bis zu 4) | linker Daumen | rechter Daumen | rechten Daumen halten | Minen-Knopf |
| Touch am Gerät | linker Daumen | rechter Daumen | rechten Daumen halten | Minen-Knopf |

Beitreten: in der Aufstellung die Feuertaste des Geräts drücken. Freie Plätze kann die KI übernehmen. Pause:
Escape, P oder Start am Gamepad.

Handys verbinden sich direkt mit dem Spiel (WebRTC). Für die Vermittlung wird der öffentliche PeerJS-Server
genutzt, sonst lädt das Spiel nichts von außen. Dafür muss das Spiel unter einer Adresse laufen, die das Handy
erreicht, also im Netz oder im selben WLAN, nicht unter `localhost`.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `js/sim.js`, `js/ai.js` | Spielregeln, Feindpanzer, KI-Mitspieler. Reine Logik, läuft auch in Node |
| `js/levels.js` | die 20 Einsätze als Textkarten |
| `js/render.js`, `js/render/` | Gelände, Licht, Panzer, Effekte (Three.js) |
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
