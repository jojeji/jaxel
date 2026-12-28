# Changelog

Alle nennenswerten Änderungen an diesem Projekt werden in dieser Datei
dokumentiert. Das Format folgt [Keep a Changelog](https://keepachangelog.com/de/1.1.0/),
die Versionierung folgt [SemVer](https://semver.org/lang/de/) (vor 1.0.0 gilt:
Minor = Funktionsstand geändert, Patch = nur Korrekturen).

Gepflegt wird GROB (Nutzersicht, kein technisches Bug-Protokoll — Details stehen in
`docs/status.md` und der Git-Historie). Laufende Arbeit sammelt sich unter *Unreleased*;
eine Version wird erst beim PO-Kommando „Release" geschnitten.

## [Unreleased]

### Sicherheit

- Rust-Bibliothek `zbus` (nur Linux) aktualisiert: Eine fehlerhafte Nachricht eines anderen
  Programms konnte die Verbindung zwischen zwei Jaxel-Starts lahmlegen (RUSTSEC-2026-0724).

## [0.16.0] - 2026-12-25

### Behoben

- Beim Wechsel zwischen Tabs und zwischen Baum und Quelltext bleibt die Scrollposition des Baums
  erhalten. Bisher sprang der Baum an den Anfang.
- „Weiter“ und „Zurück“ in der Suche sprangen bei normalem Klicktempo immer wieder auf die ersten
  Treffer. Jetzt geht es zuverlässig von Treffer zu Treffer.
- Nach einer Änderung am Dokument bleibt die Suche an ihrer Stelle, statt bei Treffer 1 zu beginnen.
- „Nur im ausgewählten Unterbaum“ verengt sich beim Springen nicht mehr auf den Treffer selbst.

### Geändert

- Jeder Tab behält seine eigene Suche (Suchbegriff, Optionen, Treffer, Filter) und seine Auswahl.
- Die Trefferliste reagiert in großen Dateien deutlich schneller.

### Sicherheit

- Aus Base64 dekodierte Dateien (etwa PDFs) sind im Temp-Ordner nur noch für den eigenen Benutzer
  lesbar. Jaxel löscht sie beim Start, sobald sie älter als 24 Stunden sind.
- Die Oberfläche darf nur noch mitgelieferten Code ausführen (Content-Security-Policy).
- Rust-Bibliotheken mit bekannten Sicherheitsmeldungen aktualisiert.
- Tauri (das Grundgerüst der Desktop-App) auf 2.13 und React auf 19 aktualisiert.

## [0.15.1] - 2026-12-24

### Geändert

- Jaxel steht jetzt unter der MIT-Lizenz (`LICENSE`); vorher war keine Lizenz festgelegt.
- Entwicklungswerkzeuge aktualisiert (vite 8, vitest 5, @vitejs/plugin-react 6); `npm audit` meldet
  keine Sicherheitslücken mehr. Für die Entwicklung ist jetzt Node.js 22 nötig.

## [0.15.0] - 2026-12-11

### Geändert

- Der Einstellungsdialog ist neu gestaltet: feste Kopfzeile mit Schließen-X, Kategorien links
  (Darstellung, Baum, Speichern, Suche, Dateien & Start), scrollbarer Inhalt rechts; Theme-Kacheln mit
  Farbvorschau, Schalter statt Häkchen, kürzere Beschreibungen. Er passt jetzt auch in das kleinste
  Fenster (800 × 500); bei sehr schmalen Fenstern wird die Kategorie-Liste zur Tab-Leiste.
- In den dunklen Themes ist der Schleier hinter Dialogen dunkler, sodass sich der Einstellungsdialog
  besser vom Hintergrund abhebt.

### Behoben

- Einstellungsdialog und andere Dialoge wurden in kleinen Fenstern abgeschnitten (Schließen-Button
  nicht erreichbar); sie sind jetzt höchstens so hoch wie das Fenster und scrollen.

## [0.14.0] - 2026-12-10

### Behoben

- Die Kindanzahl „(3)“ einer Zeile mit langen, umbrechenden Attributen (z. B. XRechnung-Wurzel mit
  mehreren `xmlns:*`) wurde Zeichen für Zeichen umgebrochen. Sie steht jetzt direkt hinter dem
  Namen und bleibt immer einzeilig.

### Geändert

- Der Baum-Einzug folgt der Einstellung „Einrückung“ (1–8 Zeichen, Tabulator = 4) in
  Zeichenbreiten der Editor-Schrift statt fest 16 px; er skaliert mit der Schriftgröße.

### Hinzugefügt

- Einstellung „Zeilennummern im Baum anzeigen“ (Standard aus, auch im Menü „Ansicht“): Spalte mit
  der Dateizeile, in der der Knoten beginnt (XML, JSON, JSONL). Neue/geänderte Knoten zeigen
  bis zum Speichern keine Nummer.

## [0.13.0] - 2026-12-09

### Geändert

- Standard: Dateien werden so gespeichert, wie sie geöffnet wurden. JSON wird nun wie XML
  minimal-invasiv gespeichert — unveränderte Teile (eigenwilliges Layout, Inline-Arrays,
  Zeilenenden, Schluss-Zeilenumbruch) bleiben byte-genau, minifiziertes JSON bleibt kompakt;
  ohne Änderung gespeichert ist die Datei byte-identisch. Die Einstellung „Einrückung“ gilt nur
  noch für neue Dokumente, Konvertierung, Dateien ohne erkennbare Einrückung (XML) und das
  Formatieren.

### Hinzugefügt

- Das Format wird beim Öffnen am Inhalt erkannt: XML, JSON, sonst JSONL (mindestens 2 gültige
  Zeilen und 80 % der Zeilen). Eine `mongod.log` öffnet damit schreibgeschützt als JSONL, mit
  Hinweis. Der Öffnen-Dialog bietet zusätzlich `.log`, `.txt` und „All files“ an.
- Einstellung „Beim Speichern formatieren (Pretty-Print)“ (Standard aus): Speichern schreibt die
  ganze Datei mit der eingestellten Einrückung, auch ohne inhaltliche Änderung.
- Befehl „Dokument formatieren“ (Bearbeiten-Menü, `Strg+Alt+F`): formatiert das Dokument einmalig,
  rückgängig machbar; gespeichert wird danach die formatierte Fassung.

## [0.12.0] - 2026-12-08

### Hinzugefügt

- JSONL-/NDJSON-Dateien (`.jsonl`, `.ndjson`, z. B. MongoDB-Logs) lassen sich nur ansehen: ein
  Datensatz je Zeile im Baum, mit Suche, Filter, Fokus, Quelltext und Kopieren. Defekte Zeilen
  erscheinen als Fehlerzeile mit Hinweis „Zur ersten springen“; die Datei ist schreibgeschützt.
- Einstellung „Einrückung“ (1–8 Leerzeichen oder Tabulator, Standard 2) für neue und geänderte
  Knoten, neue Dokumente und die XML↔JSON-Konvertierung. Die in einer Datei erkannte Einrückung
  hat Vorrang; unveränderte Teile werden nie umformatiert.

## [0.11.0] - 2026-11-05

### Hinzugefügt

- Einstellung „Fenster maximiert starten“ (Programmstart); `F11` schaltet den Vollbildmodus an/aus.
- Zoom der Editor-Schrift mit `Strg`+Mausrad, `Strg+0` setzt auf Standard zurück.
- „Bezeichner kopieren“ (`Strg+Alt+C`, Bearbeiten- und Kontextmenü): kopiert den Namen der
  ausgewählten Knoten wie im Baum angezeigt (XML inkl. Präfix, JSON-Schlüssel), einen pro Zeile.

## [0.10.1] - 2026-10-22

### Hinzugefügt

- Portable Windows-App: Eine neben `jaxel-portable.exe` entpackte WebView2-„Fixed Version“-Runtime
  wird beim Start automatisch verwendet, so läuft Jaxel auch ohne installierte Runtime.

## [0.10.0] - 2026-10-02

### Hinzugefügt

- „Aus Zwischenablage“ (Menü Datei, Startscreen, `Strg+Shift+V`; ohne offenes Dokument auch
  `Strg+V`) öffnet ein XML- oder JSON-Dokument aus der Zwischenablage als neuen Tab.
- Quelltextansicht: `Strg+U` (oder Toolbar, Menü Ansicht) zeigt den aktuellen Stand eines Tabs als
  Text, mit Zeilennummern und Färbung, schreibgeschützt; sie springt zum ausgewählten Knoten.

### Geändert

- Ein Dokument aus der Zwischenablage oder aus der Base64-Vorschau gilt bis zum ersten Speichern
  als ungespeichert, damit es beim Schließen nicht ohne Nachfrage verloren geht.
- Die Zwischenablage wird über das Tauri-Plugin gelesen (zuverlässiger unter Linux).

## [0.9.0] - 2026-09-25

### Hinzugefügt

- Das Eigenschaften-Panel zeigt den direkten Knotenwert und bietet eine Schaltfläche zum Kopieren.
- `+` und `++` in der Toolbar legen schnell ein Geschwister- bzw. Kindelement an.

### Geändert

- Mehrere ausgewählte Geschwister werden beim Duplizieren als geordneter Block hinter der Auswahl
  eingefügt.
- Ein Klick öffnet zugeklappte Baumknoten; offene Knoten werden über den Pfeil zugeklappt.
- Ein Doppelklick auf die freie Zeilenfläche startet die Werteingabe bei leeren Blattelementen.

### Behoben

- Löschen (oder Einkommentieren, Duplizieren), Speichern, Rückgängig und erneut Speichern schrieb
  eine kaputte XML-Datei. Der wiederhergestellte Knoten wird jetzt korrekt geschrieben.
- Den Text eines auskommentierten Teilbaums zu bearbeiten ging beim übernächsten Speichern und
  beim Einkommentieren verloren; die Suche fand den neuen Text nicht.
- Wer nach dem Speichern im selben Attributfeld weitertippte, bekam keinen „ungespeichert“-Stand,
  und Schließen fragte nicht nach. Ebenso galt eine Änderung während eines laufenden Speicherns
  als gespeichert.
- JSON: Gleichnamige verschachtelte Objekte (`{"data":{"data":[1,2]}}`) wurden beim Speichern und
  Konvertieren zu Arrays, eine Ebene ging verloren. Leere Arrays auf oberster Ebene bleiben `[]`.
- Ein Kind unter einem Knoten mit Text ließ beim Speichern den Text (XML) bzw. das Kind (JSON)
  verschwinden. Solche Knoten nehmen jetzt keine Kinder mehr an.
- Dateien ohne Kodierungsangabe, die nicht UTF-8 sind (Latin-1/Windows-1252), verloren beim
  Speichern alle Umlaute. Sie werden jetzt als Windows-1252 gelesen und geschrieben.
- Eine externe Änderung an einer Datei in einem Hintergrund-Tab wird beim Wechsel auf den Tab
  gemeldet, statt beim Speichern überschrieben zu werden.
- Rückgängig nach dem Entfernen eines Attributs stellt dessen alte Position wieder her.
- „Alle ersetzen“ im Namensbereich benennt keine Kommentare und kein erfundenes `$root` mehr um.
- Ein Kommentartext, der auf „-“ endet, wird abgelehnt (beim Bearbeiten und bei „Alle ersetzen“).
  Bisher entstand `<!--text--->`, was kein gültiges XML ist.
- XML-Dateien, die `encoding="utf-16"` angeben, tatsächlich aber UTF-8 sind (so schreibt sie z. B.
  .NET), öffnen wieder korrekt statt als Zeichensalat.
- „Speichern unter“ als JSON schreibt immer UTF-8. Bisher übernahm die JSON-Datei die Kodierung
  der XML-Quelle (z. B. ISO-8859-1); beim Wiederöffnen wurden Umlaute zu „�“.
- XML: Ungültige Element- oder Attributnamen (z. B. mit Leerzeichen oder einer Ziffer am Anfang)
  werden beim Umbenennen, beim Anlegen von Attributen und bei „Alle ersetzen“ abgelehnt. Bisher
  entstand eine Datei, die sich nicht mehr öffnen ließ.
- JSON: Wer in einen Zahlen-, Wahrheits- oder null-Wert Text eintippt (oder ihn per „Alle
  ersetzen“ ändert), bekommt einen String. Bisher wurde der Text unverändert als Zahl geschrieben
  (`"n": 42 items`), und die Datei ließ sich nicht wieder öffnen.
- Unbekannte Entity-Referenzen (z. B. `&nbsp;` oder DTD-Entities) wurden beim Speichern zu
  `&amp;nbsp;` und verloren damit ihre Bedeutung — auch wenn nur ein benachbarter Knoten
  bearbeitet wurde. Sie bleiben jetzt erhalten.
- Auf Englisch erscheinen keine deutschen Texte mehr: neue Dokumente heißen „Untitled-1“,
  Fehlermeldungen aus dem Programmkern (Ordner öffnen, Base64, Logdatei) und aus dem
  VS-Code-Modus sind übersetzt.
- VS-Code-Modus: Jaxel meldet Inhalt, Änderungsstand und Speicherbestätigung immer für das von
  VS Code geöffnete Dokument. „Als neuen Tab öffnen“ (Base64-Vorschau) wird dort nicht mehr
  angeboten — es hätte ein zweites, unerreichbares Dokument erzeugt, dessen Inhalt beim Speichern
  an VS Code gegangen wäre. Jaxel prüft dort auch nicht mehr selbst auf externe Änderungen.
- Ein Tastenkürzel genau in dem Moment, in dem ein Dialog erscheint, wirkte noch dahinter.
- Eine hinter einem anderen Dialog vorgemerkte Frage „Datei wurde extern geändert“ erschien nach
  dem Schließen und Wiederöffnen der Datei für das frisch geladene Dokument. Sie verfällt jetzt
  mit dem Dokument.
- Fehler beim Öffnen (Zuletzt geöffnet, Drag&Drop, „Öffnen mit“) und beim Neuladen werden
  gemeldet, statt still zu verschwinden. Scheitert bei „Öffnen mit“ eine von mehreren Dateien,
  öffnen die übrigen trotzdem.
- Per Drag&Drop geöffnete Dateien respektieren die aktuelle Einstellung „Zuletzt geöffnete
  Dateien“ (bisher galt der Wert vom Programmstart).
- „Nur im ausgewählten Unterbaum“ blieb mit eingeschaltetem Filter nicht im Unterbaum, wenn dort
  nichts gefunden wurde: Die Suche lief dann still über das ganze Dokument, „Alle ersetzen“
  ersetzte auch außerhalb.
- Dateikodierung bleibt beim Speichern erhalten: UTF-16-Dateien wurden bisher als UTF-8
  geschrieben und waren danach nicht mehr lesbar; UTF-8-Dateien verloren ihren BOM;
  ISO-8859-1-Dateien mit Umlauten nahe am Dateianfang wurden als UTF-8 gelesen und verloren beim
  Speichern jeden Umlaut.
- „Speichern unter“ auf eine Datei, die in einem anderen Tab offen ist, schließt diesen Tab.
  Bisher blieben zwei Tabs für denselben Pfad offen, und ein späteres Speichern im alten Tab
  konnte den neuen Inhalt überschreiben.
- „Speichern unter“ eines neuen Dokuments klappt den Baum nicht mehr zu und behält Auswahl und
  Suche. Nach dem Neuladen einer Datei behalten auch die anderen Tabs derselben Datei ihre
  aufgeklappten Knoten.
- Solange ein Dialog offen ist, wirken keine Tastenkürzel mehr dahinter. Bisher speicherte z. B.
  `Strg+S` hinter der Frage „Datei wurde extern geändert“ und überschrieb die externe Version
  ohne Entscheidung. Die Neu-laden-Frage legt sich auch nicht mehr über den Konvertieren-Dialog.
- „Alle Tabs schließen“ (und „Alle anderen“, „links/rechts schließen“) verwarf ungespeicherte
  Änderungen ohne Nachfrage, wenn ein Dokument zugleich in Vollansicht und Fokus-Tab offen war.
  Mehrere geänderte Dokumente werden jetzt in einem Dialog abgefragt, statt beim ersten
  abzubrechen.
- Einfügen (`Strg+V`) in einen auskommentierten Bereich und das Anlegen eines Kindes unter einem
  Kommentar sind gesperrt. Bisher gingen die eingefügten Knoten beim nächsten Speichern verloren.
- Das Attribute-Panel zeigt Knoten in einem auskommentierten Bereich schreibgeschützt an, statt
  Eingaben anzunehmen und stillschweigend zu verwerfen.
- „Suchen“ in Toolbar und Menü wirkt jetzt auch, wenn die Suche rechts angedockt ist.
- „Knoten kopieren“ in der Menüleiste ist bei Mehrfachauswahl nicht mehr ausgegraut, genau wie
  `Strg+C` und das Kontextmenü.
- Ein kurzes XML-Attribut schiebt den Elementwert nicht mehr unnötig weit nach rechts.

### Geändert

- Kommentare lassen sich per Drag&Drop verschieben. Beim Ziehen erscheint über auskommentierten
  Bereichen keine Ablagemarkierung mehr.
- Die portable Windows-ZIP enthält eine `jaxel-portable.exe`; dadurch werden Einstellungen,
  WebView-Daten und Logdatei ohne zusätzliche Markerdatei neben der EXE abgelegt. Ist das
  Verzeichnis nicht beschreibbar, verwendet Jaxel für diese Sitzung den normalen AppData-Pfad.

## [0.8.0] - 2026-09-15

### Geändert

- Die portable Windows-ZIP speichert Einstellungen, WebView-Daten und die
  Jaxel-Logdatei direkt im Verzeichnis von `jaxel.exe`; installierte Varianten
  behalten ihre normalen AppData-Pfade.

## [0.7.3] - 2026-09-14

### Hinzugefügt

- **VS-Code-Integration:** Jaxel kann als optionaler XML-/JSON-Editor in einer Extension
  eingebettet werden. Die Desktop-App bleibt unverändert eigenständig nutzbar; Dateizuweisungen
  und die Auswahl des Standardeditors bleiben bei VS Code.
- **Base64-PDFs:** Im eingebetteten Modus werden erkannte PDFs als Bytes an die Extension
  übergeben, während die Standalone-App sie weiterhin mit dem Standard-PDF-Viewer öffnet.
- **Embedded-Oberfläche:** Menüleiste und Toolbar bleiben wie in der Standalone-App sichtbar;
  nur die eigene Tab-Leiste wird im VS-Code-Editor ausgeblendet.
- **Einstellbarer Verlauf:** Die Anzahl der unter „Zuletzt geöffnet“ angezeigten Dateien lässt
  sich zwischen 0 und 50 festlegen. Der Wert 0 leert und verbirgt die Liste.
- **Baumweite Auf-/Zuklapp-Aktionen:** „Alles aufklappen“ und „Alles zuklappen“ wirken auf den
  aktuellen sichtbaren Baum und sind über das Ansichtsmenü sowie NumPad `*` und `/` erreichbar.

### Geändert

- **Base64-Menütext:** Die deutsche Aktion heißt nun einheitlich „Base64 dekodieren“.

### Behoben

- **Logdatei öffnen:** Die Logdatei wird in portablen Windows-Installationen anhand der möglichen
  Dateinamensvarianten aufgelöst. Falls sie fehlt, wird der Logordner geöffnet; bei einem Fehler
  zeigt die Meldung zusätzlich den verwendeten Zielpfad.

## [0.7.2] - 2026-09-11

### Behoben

- **Live-Suche:** Suchergebnisse werden beim Tippen und Einfügen ab drei Zeichen automatisch
  aktualisiert. Suchoptionen und Dokumentänderungen lösen ebenfalls eine Aktualisierung aus.

## [0.7.1] - 2026-09-02

### Behoben

- **Dateiöffnung über Doppelklick:** Die angeforderte Datei bleibt nach der
  Sitzungswiederherstellung zuverlässig im Fokus.
- **Tab-Schließen:** Das `x` sitzt jetzt am rechten Rand des jeweiligen Tabs statt direkt hinter
  dem Dateinamen.

## [0.7.0] - 2026-09-02

### Hinzugefügt

- **Tab-Leiste bei vielen geöffneten Dateien:** Der native Scrollbalken verdeckt die Tabs nicht
  mehr. Rand-Navigationsbuttons, horizontales Mausrad-Scrolling und Auto-Scroll beim Verschieben
  halten auch bei vielen Tabs die Navigation bedienbar.
- **Tab-Übersicht:** Eine durchsuchbare Übersicht zeigt geöffnete Tabs mit Pfad und Änderungsstatus
  und erlaubt direkte Aktivierung sowie Einzel-Schließen. `Strg+Tab`, `Strg+Shift+Tab` und `Strg+P`
  ergänzen die Tastaturbedienung.
- **Lesbarer XML-/JSON-Baum:** Lange Werte und Attribute umbrechen, der Werte-Editor verwendet
  beim Bearbeiten ein mehrzeiliges Eingabefeld. Schriftgröße und Attribute-Panel sind einstellbar.
- **Fensteraktivierung bei Dateiverknüpfungen:** Jaxel wird beim Öffnen über „Öffnen mit“ sichtbar,
  entminimiert und fokussiert — auch wenn bereits eine Instanz läuft.

## [0.6.0] - 2026-07-25

### Behoben

- **Kritisch: DOCTYPE und Kommentare über der Wurzel gingen beim Speichern verloren.** Eine
  XML-Datei nur zu öffnen und zu speichern — ohne jede Bearbeitung — entfernte die
  `<!DOCTYPE …>`-Zeile, alle Kommentare vor dem Wurzel-Element und alles nach dem schließenden
  Wurzel-Tag. Bei Dateien mit DTD-Referenz konnte das dazu führen, dass sie von anderen
  Programmen nicht mehr korrekt verarbeitet wurden. Betrifft nur künftige Speichervorgänge —
  bereits gespeicherte Dateien sollten geprüft werden. (Gleicher Fehlertyp wie der in 0.3.2
  behobene Verlust der XML-Deklaration.)
- Eine Datei ohne abschließende Zeilenschaltung bekommt beim Speichern keine mehr aufgezwungen.

### Hinzugefügt

- **Kommentare im Baum:** XML-Kommentare erscheinen jetzt als eigene, grün-kursive Zeilen an
  ihrer Position im Dokument — statt unsichtbar zu bleiben. Enthält ein Kommentar wohlgeformtes
  XML, wird er als aufklappbare Struktur dargestellt. Über das Kontextmenü lassen sich Knoten
  **auskommentieren** und wieder **einkommentieren**; bei mehreren markierten Knoten wirkt das
  auf alle, als ein Rückgängig-Schritt. Knoten, die selbst schon einen Kommentar oder ein „--"
  enthalten, lassen sich nicht auskommentieren (XML erlaubt das nicht) — der Menüeintrag ist
  dann ausgegraut und nennt beim Darüberfahren den Grund. Über das Kontextmenü lassen sich auch
  **neue Kommentare einfügen** (als Geschwister oder als Kind). Innerhalb eines auskommentierten
  Bereichs ist Bearbeiten gesperrt, solange er nicht wieder eingeschaltet ist — sonst gingen die
  Änderungen beim Speichern verloren. Die Suche findet Treffer auch in auskommentierten
  Bereichen; „Alle ersetzen" lässt sie unangetastet und sagt hinterher, wie viele es waren.
- **Mehrfachauswahl im Baum:** `Strg`+Klick wählt einzelne Knoten zusätzlich aus, `Shift`+Klick
  einen ganzen Bereich, `Shift`+`↑`/`↓` erweitert die Auswahl zeilenweise. Die Auswahl darf über
  verschiedene Ebenen hinweg gehen. **Löschen**, **Duplizieren**, **Kopieren** und **Verschieben
  per Drag&Drop** wirken dann auf alle ausgewählten Knoten — jeweils als ein Schritt, den ein
  einziges „Rückgängig" komplett zurücknimmt. Umbenennen, Wert ändern und Knoten anlegen brauchen
  weiterhin genau einen ausgewählten Knoten.
- **„Speichern unter"** als eigener Menüpunkt (Menü „Datei", `Strg+Shift+S`) — bisher erschien der
  Dialog nur automatisch beim ersten Speichern eines neuen Dokuments.
- **XML↔JSON konvertieren:** In „Speichern unter" einfach die Endung des anderen Formats wählen.
  Eine Rückfrage nennt vorher, was dabei verloren geht; danach ist das offene Tab ein Dokument
  des neuen Formats. XML-Attribute werden zu Eigenschaften mit `@`-Präfix (und wieder zurück),
  der Textinhalt eines Elements mit Attributen zu `#text`. Lässt sich ein JSON-Schlüssel nicht in
  einen XML-Elementnamen übersetzen (z. B. `"1. Quartal"`), bricht die Konvertierung mit einer
  Meldung ab, statt stillschweigend umzubenennen — es wird dann keine Datei geschrieben.

## [0.5.0] - 2026-07-25

### Hinzugefügt

- **Klassische Menüleiste** (Datei/Bearbeiten/Ansicht/Extras/Hilfe) oberhalb der Toolbar —
  seltenere Aktionen (Kind hinzufügen, Duplizieren, Löschen, alle Pfad-kopieren-Varianten,
  Einfügen, Über Jaxel) sind jetzt dort statt als Icon zu finden. Die Toolbar bleibt für die
  häufigsten Aktionen (Neu, Öffnen, Speichern, Suchen, Einstellungen) und hat neu
  **Rückgängig/Wiederholen** als eigene Buttons.

### Behoben

- **Kritisch: zweites Speichern konnte die XML zerstören.** Ein Feld ändern und speichern, dann
  ein anderes Element ändern und erneut speichern, konnte zu einer beschädigten Datei führen.
  Betraf nur XML (nicht JSON).
- **Kritisch: Speichern → Rückgängig → erneut Speichern schrieb den geänderten statt den
  ursprünglichen Wert** (teils ebenfalls beschädigte XML). Betraf nur XML.

## [0.4.1] - 2026-07-22

### Behoben

- **Baum kollabierte beim Tab-Wechsel:** Wechselte man den Tab und kehrte zurück, war der Baum
  wieder komplett zugeklappt statt genau so offen zu bleiben wie vorher. Der Auf-/Zuklapp-Zustand
  wird jetzt pro Tab gemerkt.

## [0.4.0] - 2026-07-22

### Hinzugefügt

- **Ungespeicherte Änderungen sichtbar am Tab:** Ein Tab mit ungespeicherten Änderungen zeigt
  einen Punkt statt des Schließen-Kreuzes (Hover zeigt trotzdem `×`). Verschwindet auch, wenn per
  Rückgängig exakt bis zum letzten Speicherstand zurückgegangen wird, ohne dass erneut gespeichert
  werden muss.
- **Optionale Baum-Änderungsmarker** (Einstellungen → „Baum", standardmäßig aus): geänderte und
  neue Knoten seit dem letzten Speichern werden mit einem farbigen Punkt markiert, zugeklappte
  Vorfahren mit Änderungen im Unterbaum blass. Gelöschte Knoten bleiben als durchgestrichene,
  rein informative Tombstone-Zeile an ihrer ursprünglichen Position sichtbar, bis gespeichert wird.

## [0.3.2] - 2026-07-22

### Behoben

- **XML-Deklaration ging beim Speichern verloren:** Der minimal-invasive Speicherpfad hat die
  `<?xml version="…" encoding="…"?>`-Zeile bei jedem Speichern stillschweigend entfernt. Bei
  Dateien mit expliziter Nicht-UTF-8-Kodierung konnte das dazu führen, dass die Datei danach von
  anderen Programmen falsch gelesen wurde (fehlende Kodierungsangabe). Betrifft nur künftige
  Speichervorgänge — bereits gespeicherte Dateien sollten geprüft werden.

## [0.3.1] - 2026-07-22

### Behoben

- **Suchtreffer-Tabelle:** Die Wert-Spalte zeigte bei Treffern im Elementnamen den Namen ein
  zweites Mal an, statt den eigentlichen Elementinhalt. Zeigt jetzt einheitlich den Inhalt
  (bzw. die Kindanzahl, wenn das Element keinen eigenen Textwert hat).

## [0.3.0] - 2026-07-21

### Hinzugefügt

- **Trefferliste als Tabelle:** Pfad und Treffer stehen jetzt sauber in Spalten untereinander.
  Zu lange Pfade werden platzsparend gekürzt (die letzten zwei Segmente bleiben immer
  vollständig sichtbar). Namespace-Präfixe (z. B. `ram:`) sind standardmäßig ausgeblendet,
  lassen sich in den Einstellungen aber wieder einblenden.
- **Rechtsklick auf einen Suchtreffer** kopiert dessen Pfad — indiziert, statisch oder
  vollständig, genau wie im Baum.
- **Tastaturnavigation in der Trefferliste:** Pfeil hoch/runter bewegt nur die Markierung,
  Enter springt zum markierten Treffer; ein geänderter Suchbegriff startet mit Enter eine
  frische Suche.
- **Suchpanel ziehbar und andockbar:** Höhe per Ziehgriff anpassbar; wahlweise an den rechten
  Rand andocken, wo es sich mit dem Eigenschaften-Panel eine Sidebar mit Tabs teilt.
- **Zuverlässiges `Strg+F`:** öffnet die Suche bzw. fokussiert das bereits offene Suchfeld
  zuverlässig und markiert den vorhandenen Suchbegriff komplett.
- **Schwebende Status- und Fehlermeldungen:** ersetzen die bisherigen Banner im Layoutfluss —
  Ein-/Ausblenden verschiebt Baum und Panels nicht mehr.

### Behoben

- **Baum sprang beim Auf-/Zuklappen:** Der gerade ein-/ausgeklappte Knoten blieb nicht an
  seiner Bildschirmposition, sondern konnte nach unten wegspringen und so den Blickfokus
  verlieren lassen.
- **Reload-Dialog bei extern geänderten Dateien:** Ein Klick, der nur das Fenster
  reaktivierte, konnte versehentlich als „Meine Version behalten" gewertet werden.

## [0.2.0] - 2026-07-20

### Hinzugefügt

- **Fünf neue Themes:** Nordlicht, Tanne, Terrakotta, Kobalt, Kontrast — zusätzlich zum
  bestehenden hellen Standard-Theme, wählbar in den Einstellungen.
- **Portabler Windows-Build:** ZIP mit eigenständiger `.exe`, keine Installation nötig
  (neben dem bisherigen NSIS-Installer).

### Behoben

- **Fenster ließ sich nicht schließen:** Fehlende Tauri-Berechtigung verhinderte das
  Schließen des Hauptfensters (weder per X-Button noch per Alt+F4) — ohne Fehlermeldung.

## [0.1.0] - 2026-07-19

### Hinzugefügt

- **XML-/JSON-Baumeditor:** Datei öffnen (Dialog, Kommandozeilen-Argument oder Drag&Drop
  aufs Fenster) und in einer virtualisierten Baumansicht anzeigen — auch bei sehr großen
  Dateien (getestet mit 184 MB / 6 Mio. Knoten).
  Beide Formate teilen sich dieselbe Baumdarstellung.
- **Bearbeiten:** Name, Wert und Attribute (inkl. Attributnamen) direkt im Baum ändern;
  Knoten anlegen/duplizieren/löschen; Verschieben per Drag&Drop mit Einfüge-Linie
  (als Geschwister oder als Kind); vollständiges Undo/Redo (ein sichtbarer Nutzerschritt
  = ein Undo-Schritt).
- **Tastaturbedienung:** Pfeiltasten zum Navigieren, `F2`/`Enter` zum Umbenennen/Editieren,
  `Strg+D` Duplizieren, `Strg+C`/`Strg+V` Kopieren/Einfügen über die System-Zwischenablage,
  `Strg` + `+` neuer Knoten als Geschwister, `Strg+Shift` + `+` neuer Knoten als Kind.
- **Suchen/Ersetzen** mit Trefferliste, Filtermodus (Baum auf Treffer + Vorfahren reduzieren)
  und „Alle ersetzen" als ein einziger Undo-Schritt.
- **Pfad kopieren** in drei Notationen: indiziert (`person[0].name`), statisch
  (`person.name`) und vollständig inkl. Wurzel (`catalog.person.name`).
- **Kontextmenü** im Baum (Rechtsklick) mit allen Knoten-Aktionen.
- **Mehrere Dokumente als Tabs**, Grundeinstellungen (Theme, Sprache, Suchfilter-Verhalten).
- **Startscreen** mit „Zuletzt geöffnet"-Liste und Tastenkürzel-Übersicht.
- **Eigenes Logo** und App-Icons; deutsch/englische Oberfläche.
- **Linux-Pakete:** AppImage (portabel), .deb, .rpm.
- **Absturz- und Fehler-Logging:** Rust-Panics und JavaScript-Fehler landen mit Kontext in
  einer Logdatei (über den Über-Dialog erreichbar), ebenso jede angezeigte Fehlermeldung und
  ein schlankes Grundrauschen (Programmstart, Datei geöffnet/gespeichert/neu geladen — nur
  Pfade, nie Inhalte). Ein Renderfehler zeigt jetzt eine Fehlerseite mit Hinweis auf die
  Logdatei statt eines weißen Fensters.

### Geändert

- Optik grundlegend überarbeitet: helles, aufgeräumtes Theme als Standard (zuvor dunkel),
  neue Icon-Toolbar statt Text-Buttons.
- `Strg+Plus` legt jetzt ein Geschwister (gleiche Ebene) statt eines Kindes an; ein neues Kind
  entsteht über `Strg+Shift+Plus`. Auf der Wurzel der aktuell sichtbaren Ansicht (Dokument
  oder Fokus-Ansicht) legen weiterhin beide Kürzel ein Kind an, da es dort keine sichtbare
  Geschwister-Ebene gibt.

### Behoben

- Absturz beim Wechsel zwischen offenen Dokumenten, während das Suchpanel noch Treffer des
  vorherigen Dokuments anzeigte.
