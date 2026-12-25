# Kettenreaktion

Buntes Panzerspiel für 1 bis 4 Personen gleichzeitig: vor einem Bildschirm oder jeder am eigenen Handy oder PC.
Läuft im Browser, ohne Installation und ohne Build-Schritt.

**Spielen: https://aiconsultai.github.io/nachspielzeit/**

Die Eiserne Kolonne ist über Nacht durchgebrochen. Vier Panzer sind übrig und fahren ihr entgegen: 20 Einsätze
über Insel, Hafen, Schneeland und Lavaburg, mit abprallenden Granaten, Minen und neun Feindtypen. Am Ende steht der
Koloss.

Das Spiel gehört zum Genre der Panzer-Arenen von oben. Name, Fahrzeuge, Gegner, Level, Musik und Texte sind für
dieses Projekt entstanden.

## Starten

```bash
python3 -m http.server 8080 -d docs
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

## Zusammen am Handy und PC

1. Am Gastgeber-Gerät: **Handy oder PC verbinden**. Es erscheinen ein QR-Code und ein Code.
2. Die anderen scannen den QR-Code oder öffnen das Spiel und tippen auf **Mit Code mitspielen**.
3. Jedes Gerät bekommt einen Platz und zeigt das Spiel mit eigenem Bild. Der Gastgeber startet.

Vor dem Gastgeber-Gerät können weitere Personen sitzen, zusammen bis zu vier. Wer die Verbindung verliert, wird bis zur
Rückkehr von der KI vertreten. **Handy nur als Controller** zeigt auf dem Handy statt des Spiels zwei Daumenfelder.

Die Geräte verbinden sich direkt miteinander (WebRTC). Für die Vermittlung wird der öffentliche PeerJS-Server
genutzt, sonst lädt das Spiel nichts von außen. Dafür muss das Spiel unter einer Adresse laufen, die das Handy
erreicht, also im Netz oder im selben WLAN, nicht unter `localhost`.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `docs/js/sim.js`, `docs/js/ai.js` | Spielregeln, Feindpanzer, KI-Mitspieler. Reine Logik, läuft auch in Node |
| `docs/js/levels.js` | die 20 Einsätze als Textkarten |
| `docs/js/render.js`, `docs/js/render/` | Gelände, Licht, Panzer, Effekte (Three.js) |
| `docs/js/audio.js` | alle Geräusche und die Musik, im Browser erzeugt |
| `docs/js/input.js`, `docs/js/remote.js`, `docs/js/net.js`, `docs/pad.html` | Tastatur, Maus, Gamepad, Touch, andere Geräte |
| `docs/js/ui.js`, `docs/js/main.js`, `docs/index.html`, `docs/css/` | Oberfläche und Spielschleife |
| `notizen/SPEC.md` | Bauplan mit allen Werten |

```bash
node --test tests/*.test.mjs
```

## Fremde Bestandteile

- [Three.js](https://threejs.org) (MIT), `vendor/three`
- [PeerJS](https://peerjs.com) (MIT), `vendor/peerjs.min.js`
- Schriften Lilita One und M PLUS Rounded 1c (SIL Open Font License 1.1), `vendor/fonts`
