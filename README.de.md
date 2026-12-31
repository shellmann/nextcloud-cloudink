<img src="img/logo.svg" alt="" width="128">

# Cloudink – dein Tagebuch in Nextcloud

[![License](https://img.shields.io/github/license/shellmann/nextcloud-cloudink)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/shellmann/nextcloud-cloudink/ci.yml?branch=main&label=ci)](https://github.com/shellmann/nextcloud-cloudink/actions/workflows/ci.yml)

[English version](README.md)

![Die Heute-Seite von Cloudink: Stimmung, Eintrag, Termine und frühere Jahre](screenshots/today.png)

| Liste | Kalender |
| --- | --- |
| ![Liste](screenshots/journal.png) | ![Kalender](screenshots/calendar.png) |

| Statistik | Karte |
| --- | --- |
| ![Statistik](screenshots/statistics.png) | ![Karte](screenshots/map.png) |

Außerdem: [Ein Tag im Jahr](screenshots/one-day-a-year.png) und [die Einführung](screenshots/tour.png). Die Screenshots zeigen erfundene Daten.

Ein Eintrag pro Tag, Stimmung 1–5 mit einem Wort, Frage des Tages, Vorlagen, Eintragsliste, Kalender mit Fotos, Fotoübersicht, Suche, „An diesem Tag“, [„Ein Tag im Jahr“](https://www.suhrkamp.de/buch/christa-wolf-ein-tag-im-jahr-t-9783518460078) (nach Christa Wolf), Stimmungskurve und Statistik, tägliche
Erinnerung, Fotos, Export und Import, Fokusmodus und Einstellungen. Dazu Aktivitäten, eigene
Vorlagen und Fragen des Tages, Fotos und Sprachnotizen am Tag, [Kalender](https://apps.nextcloud.com/apps/calendar)termine und Gesehenes aus [MovieDB](https://apps.nextcloud.com/apps/moviedb) sowie (auf
Wunsch) Ort, Wetter und Karte.
Geschrieben wird mit dem Editor von Nextcloud Text (Markdown); ohne die Text-App gibt es ein
einfaches Textfeld. Link-Vorschauen holt Nextcloud bei Bedarf von der verlinkten Seite.
Fröhliches Design mit neutralem Grund, Himbeerkoralle und Sonnengelb (hell und dunkel), Schriften gebündelt.

**Externe Anfragen** gibt es nur, wenn man sie einschaltet (anfangs aus): Das Wetter holt der Server
bei open-meteo.com (Koordinaten auf zwei Nachkommastellen gerundet, plus Datum), die Kartenbilder
lädt der Browser von openstreetmap.org. Ist die Karte an, fragt der Server dort auch nach dem Ortsteil
oder Stadtteil (Position auf etwa 100 m gerundet).

Unterstützt wird nur die neueste Nextcloud-Version (derzeit 35).

## Datenschutz und PIN-Sperre

Einträge sind **nicht Ende-zu-Ende-verschlüsselt**: Der Server und wer ihn verwaltet, kann sie lesen.
Einstellungen › Datenschutz sagt das und zeigt, ob die Dateiverschlüsselung von Nextcloud an ist.
Sie betrifft Dateien, nicht die Datenbank. Für Festplatte, Datenbank und Sicherungen steht dort
„Unbekannt“, bis du als Administrator etwas angibst. Cloudink prüft diese Angaben nicht:

```bash
occ config:app:set cloudink protection_disk --value=encrypted
occ config:app:set cloudink protection_database --value=not-encrypted
occ config:app:set cloudink protection_backups --value=encrypted
```

Mit dem Editor von Nextcloud Text ruft dein Server eine verlinkte Seite ab, um eine Vorschau zu zeigen:
bei einem Link, der allein in einer Zeile steht, und wenn du auf einen Link klickst.
Cloudink hat dafür keinen Schalter; `occ config:system:set reference_opengraph --value=false --type=boolean`
schaltet die Vorschauen von Webseiten für den ganzen Server ab.

Dort kann jede Person eine **PIN-Sperre** einschalten (4 bis 12 Ziffern). Sie verdeckt die Seite beim
Öffnen von Cloudink und nach 1 bis 60 Minuten ohne Eingabe. Sie verschlüsselt nichts und schützt
keine Daten vor dem Server, seiner Administration oder anderen mit technischem Zugriff; Fotos und
Sprachnotizen bleiben in „Dateien“ sichtbar. Gespeichert wird nur ein Hash der PIN, die Versuche zählt
der Server. Eine vergessene PIN hebt man auf dem Sperrbildschirm mit dem Nextcloud-Passwort auf, oder
die Administration mit:

```bash
occ user:setting <user> cloudink lock_pin --delete
```

Noch nicht gespeicherter Text und noch nicht hochgeladene Sprachnotizen liegen im Browser. Beim
Abmelden von Nextcloud werden sie in der Regel gelöscht.

## Sprachen

Englisch (Quelltexte) und Deutsch. In Cloudink wählt man keine Sprache: Die App folgt den
Nextcloud-Einstellungen unter „Persönliche Einstellungen“. „Sprache“ bestimmt die Texte,
„Regionale Einstellungen“ die Datumsformate, Zahlen und den ersten Wochentag. Wer eine andere
Sprache eingestellt hat, sieht Englisch oder, wenn der Browser Deutsch wünscht, Deutsch.
Auch „Deutsch (Förmlich: Sie)“ zeigt Deutsch, allerdings per Du. Selbst geschriebene Vorlagen,
Fragen, Aktivitäten und Einträge bleiben, wie sie sind.

## Installieren

Cloudink ist im [Nextcloud App Store](https://apps.nextcloud.com/apps/cloudink): in Nextcloud
**Apps** öffnen und danach suchen, oder `occ app:install cloudink`. Nötig sind Nextcloud 35 und
PHP 8.3 oder neuer.

Wer stattdessen aus dem Quelltext installiert, braucht zum Bauen außerdem Node.js 26.

```bash
git clone https://github.com/shellmann/nextcloud-cloudink.git cloudink   # im Apps-Verzeichnis
cd cloudink
npm ci
npm run build           # Übersetzungen + Bundle nach js/
```

Danach die App einschalten: `occ app:enable cloudink`.

Nach einem Update von Hand `occ upgrade` ausführen und dann PHP oder den Webserver neu starten (bei
Docker: den Container). Bis dahin läuft womöglich noch der alte Code, und neue Adressen antworten
mit 404.

## Entwickeln

Eine Nextcloud 35 betreiben, in deren Apps-Verzeichnis dieser Ordner als `cloudink` liegt. Nach neuen
Routen PHP neu starten, sonst antwortet Nextcloud mit 404. Nach Frontend-Änderungen `npm run build`
(oder `npm run watch`). Nextcloud hängt keine Build-Version an das Skript; im Browser hart neu laden.

## Erinnerung

Ein Hintergrundjob (`ReminderJob`) schickt die tägliche Benachrichtigung. Er braucht auf dem Server
den System-Cron (alle 5 Minuten); im Modus „AJAX“ kommt sie nur, wenn jemand Nextcloud benutzt.
Zum Testen: `occ background-job:list`, dann `occ background-job:execute <id> --force-execute`.

## Fotos

Fotos erscheinen beim Tag, an dem sie aufgenommen wurden (unter „Außerdem an diesem Tag“), und in
späteren Jahren unter „An diesem Tag“. Zwei Quellen, in den Einstellungen wählbar:

- **[Memories](https://apps.nextcloud.com/apps/memories)**, wenn installiert (voreingestellt). Der
  Browser fragt Memories selbst (`/apps/memories/api/days/{Tage}`), Cloudink liest keine Tabellen.
  Diese Adresse nutzt Memories für die eigene Oberfläche; zugesagt ist sie nicht. Antwortet Memories
  nicht (auch: noch kein Foto-Ordner darin eingestellt) oder anders als erwartet, greift die Ordnersuche,
  und ein Hinweis sagt das. Gefragt wird zuerst nach der Liste der Tage, dann je Jahr nach höchstens
  50 Dateien. Liste, Kalender und Fotoübersicht fragen je zehn Tage des Tagebuchs auf einmal und zeigen
  nur Tage, die einen Eintrag oder Anhang haben.
- **Ein gewählter Ordner.** Das Aufnahmedatum liefert die Fotos-App von Nextcloud; ohne sie bleibt
  die Liste leer. Für Bilder, die schon vor der Fotos-App da waren:
  `occ files:scan --all --generate-metadata`.

Ein Link auf einen bestimmten Tag in Memories fehlt mit Absicht: `#day/…` sprang in 11.1.5 meist
nicht zum Tag. Verlinkt ist Memories' Seite „An diesem Tag“.

## Anhänge, Kalender, MovieDB, Ort

- Fotos und Sprachnotizen liegen als normale Dateien in `Cloudink/JJJJ/JJJJ-MM-TT/` (Ordner
  wählbar). Gelöschtes landet im Papierkorb. Ein Tag, der nur Anhänge hat, zählt nicht als Schreibtag.
  Nach einem Ordnerwechsel bleiben ältere Dateien im alten Ordner und werden weiter angezeigt.
- Eine Sprachnotiz liegt nach der Aufnahme im Browser (IndexedDB), bis der Server sie hat.
- Aufnehmen und Standort bestimmen erlaubt der Browser nur über https (oder auf localhost).
- Kalendertermine kommen über die öffentlichen Kalender-Schnittstellen von Nextcloud
  (`lib/Day/CalendarDay.php`): eigene und geteilte Kalender, Abonnements und von anderen Servern
  geteilte Kalender. **Einschränkung:** In abonnierten Kalendern und Kalendern anderer Server wird eine
  Uhrzeit ohne Zeitzone als UTC gelesen; der Termin kann dann zu anderer Stunde oder am Nachbartag stehen.
- MovieDB: der Browser fragt die App selbst (`GET /apps/moviedb/api/watched/{Datum}`, ab MovieDB 1.16).
  Cloudink liest keine Tabellen anderer Apps. Ältere Versionen: es erscheinen keine Filme.

## Export und Import

„Als Markdown herunterladen“ liefert ein ZIP mit einer Datei je Tag (`2026/2026-12-21.md`; Datum,
Stimmung, Aktivitäten, Ort und Wetter im Kopf) und einer `settings.json` mit Aktivitäten, eigenen
Vorlagen und eigenen Fragen des Tages. Anhänge sind nicht dabei, sie liegen schon als Dateien in der Nextcloud. Ein PDF entsteht
über den Druckdialog des Browsers.

Der Import liest dieselbe ZIP-Datei (auch Markdown-Dateien ohne Kopf, wenn sie wie das Datum heißen;
ihr Text bleibt, wie er ist), höchstens 20 MB. Er zeigt erst eine Vorschau und überschreibt oder löscht nie etwas: vorhandene Tage
bleiben, wie sie sind, oder bekommen den importierten Text darunter.

## Prüfen

```bash
npm run lint
npm test                # Vitest
npm run test:php        # PHP-Prüfungen, ohne Nextcloud
node tests/integration/run.mjs   # braucht Docker: baut eine eigene, leere Nextcloud auf Port 8082 auf
```

## Aufbau

- `lib/` – PHP: Tabelle `cloudink_entries`, `EntryService` (Speichern, Serie, An diesem Tag), `PhotoService`,
  `AttachmentService`, `WeatherService`, `ImportService`, `Day/` (Kalender, MovieDB), REST-Controller
- `src/` – Vue 3, Pinia, Vue Router; Ansichten Heute/Tag, Kalender, An diesem Tag, Ein Tag im Jahr, Statistik, Karte, Suche, Einstellungen;
  die Auswertungen stehen als reine Funktionen in `src/utils/stats.js`
- `l10n/de-source.json` – deutsche Texte; `npm run l10n` erzeugt `de.*` und `de_DE.*`

## Lizenz

AGPL-3.0-or-later, siehe [LICENSE](LICENSE). Das Logo baut auf dem Nextcloud-Logo auf, siehe [NOTICE](NOTICE).
