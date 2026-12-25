# Kettenreaktion

Panzerspiel auf dem Holztisch für 1 bis 4 Personen gleichzeitig: vor einem Bildschirm oder jeder am eigenen Handy oder
PC. Läuft im Browser, ohne Installation und ohne Build-Schritt.

**Spielen: https://aiconsultai.github.io/nachspielzeit/**

Ein Treffer, und der Panzer ist weg. Geschosse prallen einmal ab, Minen sprengen Kork, neun Panzerfarben kämpfen jede
auf ihre Art. 100 Einsätze, die ersten 20 sind von Anfang an offen, der Rest nach Einsatz 20.

Regeln und Ablauf folgen dem klassischen Panzer-Minispiel aus Wii Play. Das Projekt hat mit Nintendo nichts zu tun und
enthält kein Material daraus: Name, Modelle, Felder, Musik und Texte sind für dieses Projekt entstanden.

## Starten

```bash
python3 -m http.server 8080 -d docs
# dann http://localhost:8080 öffnen
```

Jeder andere statische Webserver geht auch. Direkt per Doppelklick auf `index.html` geht es nicht, weil Browser
ES-Module nur über http laden.

## Leben einstellen

In der Aufstellung: 1 bis 10 oder endlos, für das ganze Team. Wer getroffen ist, schaut bis zum Ende des Einsatzes zu.
Erst wenn alle getroffen sind, kostet es ein Leben, und derselbe Einsatz beginnt neu. Schon zerstörte Feinde bleiben weg.
Nach jedem fünften Einsatz gibt es ein Leben dazu.

## Die Feindpanzer

| Farbe | ab Einsatz | Verhalten |
|---|---|---|
| Braun | 1 | steht, schießt selten |
| Grau | 2 | fährt langsam, ein Geschoss |
| Türkis | 5 | hält Abstand, schnelle Rakete ohne Abpraller |
| Gelb | 8 | schnell, legt bis zu vier Minen |
| Rosa | 10 | sucht euch, drei Geschosse |
| Grün | 12 | steht, Raketen mit zwei Abprallern um die Ecke |
| Violett | 15 | schnell, fünf Geschosse, Minen |
| Weiß | 30 | wird unsichtbar, verrät sich nur durch Kettenspuren und Schüsse |
| Schwarz | 50 | am schnellsten, drei Raketen, weicht aus |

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
| `docs/js/types.js`, `docs/js/levels.js` | Werte der Feindpanzer, die 100 Einsätze |
| `docs/js/render.js`, `docs/js/render/` | Brett, Klötze, Licht, Panzer, Effekte (Three.js) |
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
