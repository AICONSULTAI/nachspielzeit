# Kettenreaktion

Panzerspiel auf dem Holztisch für 1 bis 4 Personen gleichzeitig: vor einem Bildschirm oder jeder am eigenen Handy oder
PC. Läuft im Browser, ohne Installation und ohne Build-Schritt.

**Spielen: https://aiconsultai.github.io/nachspielzeit/**

Ein Treffer, und der Panzer ist weg. Geschosse prallen einmal ab, Minen sprengen Kork, neun Panzerfarben kämpfen jede
auf ihre Art. 100 Einsätze, die ersten 20 sind von Anfang an offen, der Rest nach Einsatz 20.

Regeln, Ablauf und Aufbau der Felder sind dem Panzer-Minispiel aus Wii Play eng nachempfunden: Mauern, Feindpanzer und
Reihenfolge der festen Einsätze richten sich danach, die Startplätze sind auf vier Personen erweitert. Das Projekt hat mit
Nintendo nichts zu tun und enthält keine Dateien daraus: Name, Modelle, Oberflächen, Musik und Texte sind für dieses
Projekt entstanden.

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
| Violett | 15 | der schnellste unter den ersten 20, fünf Geschosse, Minen |
| Weiß | 20 | wird unsichtbar, verrät sich nur durch Kettenspuren und Schüsse |
| Schwarz | 50 | am schnellsten, drei Raketen, weicht aus |

Taucht eine Farbe zum ersten Mal auf, sagt die Ansage vor dem Einsatz in einem Satz, was sie kann.

## Minen und besondere Raketen

Jeder kann zwei Minen gleichzeitig liegen haben. Die gelben Scheiben neben der eigenen Farbe (am Handy im Minen-Knopf) zeigen,
wie viele noch übrig sind.

Zwei Raketen lassen sich freischalten, eine eigene Zutat dieses Spiels. Danach fällt je Einsatz höchstens eine Kiste aufs Feld.
Wer darüberfährt, hat sie geladen, und die nächsten Schüsse sind Raketen.

| Kiste | frei nach Einsatz | Inhalt |
|---|---|---|
| Rot | 5 | 3 Raketen, doppelt so schnell, ohne Abpraller (Waffe von Türkis) |
| Grün | 12 | 2 Prallraketen, doppelt so schnell, zwei Abpraller (Waffe von Grün) |

## Steuerung

| Gerät | Fahren | Zielen | Schießen | Mine |
|---|---|---|---|---|
| Maus & WASD | W A S D | Maus | linke Taste | rechte Taste oder Leertaste |
| Pfeiltasten | Pfeile | automatisch | Enter | rechte Umschalttaste |
| IJKL | I J K L | automatisch | O | U |
| Gamepad (bis zu 4) | linker Stick | rechter Stick | RT oder A | LT oder B |
| Handy und Tablet | linker Daumen | Zielrad rechts drehen | loslassen, oder antippen | Minen-Knopf |
| Handy nur als Controller | linker Daumen | rechter Daumen | loslassen, oder antippen | Minen-Knopf |

Am Handy liegt rechts neben dem Feld das Zielrad, der Daumen verdeckt also nichts. Drehen richtet den Turm in alle
Richtungen aus, die Ziellinie reicht dabei bis zur nächsten Wand. Loslassen schießt, zurück zur Mitte gezogen fällt kein
Schuss, und ein Tipp irgendwo aufs Rad schießt noch einmal in dieselbe Richtung.
Steht ein Feind frei und fast genau in der Linie, rastet das Rohr auf ihm ein. Ein Tipp aufs Feld schießt weiterhin dorthin.

Android-Handys vibrieren bei Treffern, beim eigenen Verlust, bei Minen in der Nähe und ganz kurz bei jedem Schuss. Schalter in
der Pause. Browser am iPhone können nicht vibrieren.

Beitreten: in der Aufstellung die Feuertaste des Geräts drücken. Freie Plätze kann die KI übernehmen. Pause:
Escape, P oder Start am Gamepad.

## Zusammen am Handy und PC

1. Eine Person tippt am Handy auf **Spiel eröffnen**, am PC auf **Freunde einladen**, und schickt den Link weiter.
2. Wer den Link öffnet, sitzt sofort auf einem freien Platz. QR-Code und Code zum Eintippen gehen auch.
3. Alle tippen auf **Bereit**, der Gastgeber startet. Jedes Gerät zeigt das ganze Feld.

Hochkant gehaltene Handys zeigen das Spiel gedreht, auch bei gesperrter Bildschirmdrehung. Legt der Gastgeber sein Handy
kurz weg, wartet das Spiel auf ihn.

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
| `docs/js/predict.js` | eigener Panzer reagiert bei Mitspielern sofort, ohne auf den Gastgeber zu warten |
| `docs/js/buzz.js` | Vibration am Handy |
| `docs/js/ui.js`, `docs/js/main.js`, `docs/index.html`, `docs/css/` | Oberfläche und Spielschleife |
| `notizen/SPEC.md` | Bauplan mit allen Werten |

```bash
node --test tests/*.test.mjs
```

Vor jedem Veröffentlichen `node werkzeug/stempel.mjs`: Die Startseite nennt dann den Stand jeder Datei, sonst mischen Browser alte
und neue Programmteile aus ihrem Zwischenspeicher. Ein Test wacht darüber.

## Fremde Bestandteile

- [Three.js](https://threejs.org) (MIT), `vendor/three`
- [PeerJS](https://peerjs.com) (MIT), `vendor/peerjs.min.js`
- Schriften Lilita One und M PLUS Rounded 1c (SIL Open Font License 1.1), `vendor/fonts`
