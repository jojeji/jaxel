# Benutzerhandbuch — Jaxel

> Stand: AP9 (Neues Dokument, Fokus-Ansicht, Unterbaum-Suche, externe Änderungserkennung,
> Drag&Drop-Transparenz, Über-Dialog). Vorher: AP8 (Kontextmenü, vollständiger Pfad,
> Attribut-Editing, Drag&Drop im Baum, Logo).

## Was ist Jaxel?

Jaxel ist ein Desktop-Editor für XML- und JSON-Dateien, der beide Formate in derselben kompakten
Baumansicht darstellt. Zielgruppe: technische Nutzer, die große XML/JSON-Dateien schnell durchsuchen,
punktuell bearbeiten und Knotenpfade kopieren müssen.

## Dateien öffnen und speichern

- **Öffnen**: Toolbar-Button, `Strg+O` oder eine Datei einfach **aufs Fenster ziehen** (Drag&Drop).
  Der Öffnen-Dialog startet immer im zuletzt benutzten Ordner.
- **Startscreen**: Ohne offenes Dokument zeigt Jaxel die zuletzt geöffneten Dateien (Klick öffnet
  direkt) und eine Übersicht der Tastenkürzel.
- **Kommandozeile**: `jaxel datei.xml` öffnet die Datei direkt beim Start — auch mehrere
  Dateien auf einmal (`jaxel a.xml b.json`), jede bekommt ihren Tab. Der Öffnen-Dialog und
  die Kommandozeile akzeptieren außerdem `.ext`; Jaxel erkennt bei dieser Endung XML oder JSON
  anhand des Inhalts.
- **„Öffnen mit" aus dem Dateimanager (Linux)**: Nach der Installation über das `.deb`-/`.rpm`-Paket
  ist Jaxel für XML-, JSON-, JSONL-/NDJSON- und `.ext`-Dateien als Programm registriert und erscheint im
  „Öffnen mit"-Menü des Dateimanagers (ggf. einmal ab- und wieder anmelden, falls der
  Dateimanager die Liste noch gecacht hat). Läuft Jaxel bereits, öffnet die Datei als
  neuer Tab im laufenden Fenster, und das Fenster kommt nach vorn.
- **Neu**: Toolbar-Button, `Strg+N`, der Startscreen-Button „Neues Dokument" oder ein Klick auf
  die freie Fläche rechts neben den Tabs — ein kleiner
  Dialog fragt XML oder JSON ab. Das neue Dokument startet minimal (leerer `<root></root>` bzw.
  ein leeres JSON-Objekt) und heißt bis zum ersten Speichern „Unbenannt-1" (fortlaufend
  nummeriert); `Strg+S` öffnet dafür automatisch „Speichern unter".
- **Aus der Zwischenablage**: Menü „Datei" → „Aus Zwischenablage", der gleichnamige Button auf dem
  Startscreen oder `Strg+Shift+V` (ohne offenes Dokument auch einfach `Strg+V`). Ein komplettes
  XML- oder JSON-Dokument aus der Zwischenablage wird zu einem neuen Tab „Unbenannt-N"; ob XML
  oder JSON, erkennt Jaxel am ersten Zeichen (`<` bzw. `{`/`[`). Ist der Text kein gültiges
  XML/JSON, meldet Jaxel das (mit dem Hinweis des Parsers) und öffnet nichts. Das Dokument gilt
  bis zum ersten Speichern als ungespeichert — auch nach „Rückgängig" —, damit der Inhalt beim
  Schließen nicht ohne Nachfrage verloren geht. `Strg+V` in einem offenen Dokument fügt dagegen
  wie bisher Knoten unter der Auswahl ein. Im VS-Code-Modus gibt es diese Funktion nicht.
- **Speichern**: Toolbar-Button oder `Strg+S`. Standardmäßig bleibt das Format der Datei erhalten:
  XML **und JSON** werden minimal-invasiv gespeichert — unveränderte Bereiche (eigenwilliges Layout,
  Inline-Arrays wie `[1, 2, 3]`, Zeilenenden, Schluss-Zeilenumbruch) bleiben byte-genau, ohne
  Änderung gespeicherte Dateien sind byte-identisch. Geänderte Stellen werden in der Einrückung der
  Datei geschrieben; eine minifizierte JSON-Datei bleibt einzeilig. Wer stattdessen die ganze Datei
  formatiert haben möchte, nutzt die Einstellung „Beim Speichern formatieren“ oder den Befehl
  „Dokument formatieren“ (siehe unten).
- **Dokument formatieren**: Menü „Bearbeiten" → „Dokument formatieren" oder `Strg+Alt+F` formatiert
  das ganze Dokument einmalig mit der eingestellten Einrückung (auch in einer Fokus-Ansicht, immer
  das ganze Dokument). Es ist ein einzelner Schritt für „Rückgängig", markiert das Dokument als
  geändert, und das nächste Speichern schreibt die formatierte Fassung. Nicht für JSONL. Bei XML
  entscheidet der Serializer über Whitespace in Textinhalten — bei gemischtem Inhalt oder
  `xml:space="preserve"` kann sich dort Leerraum ändern.
- **Speichern unter**: Menü „Datei" → „Speichern unter…" oder `Strg+Shift+S` — legt eine Kopie
  unter neuem Namen/Pfad an; der Tab wechselt danach auf die neue Datei.
- **XML in JSON umwandeln (und umgekehrt)**: Dafür gibt es keinen eigenen Menüpunkt — wählen Sie
  in „Speichern unter" einfach die Endung des anderen Formats (`.json` bei einer XML-Datei bzw.
  `.xml` bei einer JSON-Datei). Jaxel fragt dann nach und nennt vorher, was dabei verloren geht.
  Nach dem Bestätigen ist der offene Tab ein Dokument des neuen Formats.

  So wird übersetzt:

  | XML | JSON |
  |---|---|
  | `<name>Anna</name>` | `"name": "Anna"` |
  | Attribut `id="P-1"` | Eigenschaft `"@id": "P-1"` |
  | Text eines Elements, das *auch* Attribute hat | Eigenschaft `"#text"` |
  | mehrere gleichnamige Geschwister | ein Array |

  Was die Umwandlung **nicht** mitnimmt: Kommentare und CDATA-Markierungen (Richtung JSON),
  die Zahlen- und Boolean-Typen (Richtung XML — dort wird alles zu Text) und in beiden
  Richtungen die Rückgängig-Historie.

  **Wenn die Umwandlung nach XML nicht möglich ist:** JSON-Schlüssel dürfen alles heißen,
  XML-Elementnamen nicht (kein führende Ziffer, keine Leerzeichen). Stößt Jaxel auf so einen
  Schlüssel — etwa `"1. Quartal"` — bricht die Umwandlung mit einer Meldung ab, die den
  Schlüssel und seine Stelle nennt. Es wird dann **keine** Datei geschrieben; benennen Sie den
  Schlüssel im Baum um und versuchen Sie es erneut.
- **Ungespeicherte Änderungen**: Ein Tab mit ungespeicherten Änderungen zeigt einen Punkt statt
  des Schließen-Kreuzes; beim Darüberfahren mit der Maus erscheint trotzdem das `×` zum
  Schließen. Der Punkt verschwindet auch, wenn per `Strg+Z` exakt bis zum letzten Speicherstand
  zurückgegangen wird — ohne dass erneut gespeichert werden muss.
- **Mehrere Dokumente**: jede Datei bekommt einen Tab; erneutes Öffnen derselben Datei aktiviert
  den vorhandenen Tab. Überschreibt „Speichern unter“ (oder eine Konvertierung) eine Datei, die
  gerade in einem anderen Tab offen ist, wird dieser Tab geschlossen — er zeigte sonst einen Stand,
  der nicht mehr zur Datei passt.
- **Tab-Kontextmenü**: Rechtsklick auf einen Tab bietet „Tab schließen", „Alle Tabs schließen",
  „Tabs links/rechts schließen", „Alle außer diesem schließen", „Dateipfad kopieren" und
  „Übergeordneten Ordner öffnen". Tabs lassen sich per Drag&Drop verschieben; der aktive Tab
  wird beim Öffnen einer Datei automatisch aktiviert. Das Schließen-`x` sitzt am rechten Rand
  des jeweiligen Tabs. Schließen mehrere Tabs auf einmal und haben dabei Dokumente
  ungespeicherte Änderungen, fragt ein einziger Dialog für alle diese Dokumente nach, bevor
  irgendein Tab geschlossen wird.
- **Öffnen über Dateiverknüpfung**: Ist Jaxel das Standardprogramm für XML-/JSON-/`.ext`-Dateien, wird
  das Fenster beim Öffnen einer Datei automatisch sichtbar gemacht und in den Vordergrund geholt.
  Das gilt auch, wenn Jaxel bereits läuft oder zuvor minimiert war.
- **Position bleibt**: Jeder Tab merkt sich, was aufgeklappt und ausgewählt ist, wohin du gescrollt
  hast und wonach du gesucht hast.
- **Viele Tabs**: Bei Überlauf erscheinen Randpfeile statt eines überlagernden Scrollbalkens.
  Mausrad und `Shift`+Mausrad blättern horizontal. Die Tab-Übersicht mit Listenbutton erlaubt
  Suche, direkte Aktivierung und Einzel-Schließen; `Strg+P` öffnet sie ebenfalls.
- **Sitzung wiederherstellen**: Beim Start öffnet Jaxel automatisch die Tabs der letzten
  Sitzung wieder (abschaltbar in den Einstellungen unter „Programmstart"). Unbenannte, nie
  gespeicherte Dokumente und Fokus-Ansichten werden dabei nicht wiederhergestellt.
- **Schutz vor Datenverlust**: Beim Schließen eines Tabs mit ungespeicherten Änderungen fragt
  Jaxel nach — „Speichern", „Nicht speichern" oder „Abbrechen". Dasselbe gilt beim Schließen des
  Fensters; sind mehrere Dokumente betroffen, werden sie aufgelistet und „Alle speichern"
  speichert sie in einem Rutsch (noch nie gespeicherte Dokumente fragen dabei nach einem
  Dateinamen; ein Abbruch dort bricht das gesamte Schließen ab). Das Schließen einer
  Fokus-Ansicht fragt nicht, solange das Dokument in einem anderen Tab geöffnet bleibt —
  dabei geht nichts verloren.
- **Extern geänderte Dateien**: Wurde eine offene Datei von einem anderen Programm verändert,
  fragt Jaxel beim nächsten Zurückwechseln ins Fenster oder beim Wechsel auf ihren Tab nach, ob
  neu geladen werden soll (Namen,
  Werte, Attribute — der komplette Baum wird neu eingelesen; die Auswahl und aufgeklappte
  Knoten bleiben dabei so gut wie möglich erhalten, sofern sie noch existieren). Gibt es zu
  diesem Zeitpunkt eigene, ungespeicherte Änderungen, erscheint der Dialog **immer** — ein
  „Neu laden" verwirft dann die eigenen Änderungen. In den Einstellungen lässt sich stattdessen
  ein automatisches Neuladen aktivieren (greift ebenfalls nie bei ungespeicherten Änderungen).
  Der Dialog verlangt eine bewusste Wahl: Ein Klick auf den abgedunkelten Hintergrund wird
  ignoriert; `Escape` bedeutet „Meine Version behalten". Ohne eigene Änderungen sind „Neu laden"
  und dessen Tastaturfokus hervorgehoben, mit eigenen Änderungen die sichere Aktion „Meine Version
  behalten". Andere Dialoge werden nicht überlagert — die Meldung wartet, bis sie geschlossen
  sind. „Meine Version behalten" quittiert den zu diesem Zeitpunkt neuesten Stand auf der Platte,
  damit mehrere zwischenzeitliche externe Änderungen nicht nacheinander gemeldet werden; erst eine
  spätere Änderung löst wieder eine Meldung aus.

## Verwendung als VS-Code-Editor

Jaxel kann auch in eine Extension eingebettet werden. Der Editor erscheint dort nur als optionale
Auswahl unter **Öffnen mit…**; XML- und JSON-Dateien werden nicht automatisch umgestellt. Welche
Dateien mit Jaxel geöffnet werden, legt jeder selbst über die normalen VS-Code-Einstellungen und
die Dateizuordnung fest. Dateioperationen, Speichern, Backups und der Änderungsstatus werden vom
einbettenden VS-Code-Host verwaltet.

Im eingebetteten Modus zeigt Jaxel die Baumansicht mit der gewohnten Menüleiste und Toolbar.
Nur die eigene Tab-Leiste und der Startbildschirm bleiben ausgeblendet, sodass pro Datei und
VS-Code-Fenster genau ein Editor-Tab sichtbar ist. Dateiaktionen für neue oder weitere Dateien
bleiben dabei VS Code vorbehalten; Speichern, Bearbeiten und die übrigen Jaxel-Funktionen bleiben
verfügbar. Die Desktop-App mit Tauri bleibt davon unabhängig und unterstützt weiterhin ihre
eigenen Datei- und Fensteraktionen.

Wird in einem eingebetteten Dokument ein Base64-PDF erkannt, übergibt Jaxel die dekodierten Bytes
an die Extension; diese öffnet sie im vorhandenen PDF-Viewer. Standalone schreibt Jaxel den
dekodierten Inhalt weiterhin temporär und öffnet ihn mit dem Standardprogramm des Betriebssystems.

## JSONL-Dateien ansehen (z. B. MongoDB-Logs)

Dateien mit der Endung `.jsonl` oder `.ndjson` (egal ob groß oder klein geschrieben) öffnet Jaxel
als **JSON Lines**: ein JSON-Wert pro Zeile, wie ihn MongoDB seit Version 4.4 im Log schreibt.

**Erkennung am Inhalt:** Auch Dateien mit anderem Namen (`mongod.log`, `.txt`, ohne Endung — und
selbst `.json`) öffnet Jaxel richtig. Reihenfolge: `.xml` ist XML; sonst beginnt der Inhalt mit `<`
(nicht bei `.json`) → XML; sonst wird er als JSON gelesen. Nur wenn das scheitert, versucht Jaxel
JSONL — und nimmt es an, wenn mindestens 2 nicht-leere Zeilen gültiges JSON sind und mindestens
80 % aller nicht-leeren Zeilen (so geht ein Log mit halb geschriebener letzter Zeile durch). Dann
erscheint einmalig die Meldung „Als JSONL erkannt (eine JSON-Zeile pro Datensatz) –
schreibgeschützt“. Andernfalls zeigt Jaxel die normale JSON-Fehlermeldung. Das gilt für alle Wege
(Öffnen, Ziehen, „Öffnen mit“, Zuletzt geöffnet, Sitzung, Neuladen); der Öffnen-Dialog bietet
zusätzlich `.log`/`.txt` und „All files“ an.

- **Darstellung:** Wie ein JSON-Array auf oberster Ebene — unter der Wurzel `$root` steht ein
  Eintrag `$root` je Datensatz (Zeile). Pfade lauten daher `$root[3].attr.durationMillis`.
  Leerzeilen werden ignoriert; Windows-Zeilenenden, ein BOM am Anfang und ein fehlendes Newline am
  Ende sind kein Problem. Baum, Suche, Filter, Fokus-Ansicht, Quelltext und alle Kopieraktionen
  funktionieren wie bei JSON.
- **Fehlerhafte Zeilen:** Die Datei öffnet trotzdem. An der Stelle einer ungültigen Zeile steht
  ein rot hinterlegter Eintrag „Zeile 17: ungültiges JSON“ mit dem Rohtext der Zeile; die Meldung
  des Parsers (mit Position in der Zeile) erscheint als Tooltip. Oben zeigt eine Leiste „N
  fehlerhafte Zeile(n)“ mit **Zur ersten springen** (wählt den Eintrag aus und scrollt hin; in
  einer Fokus-Ansicht gibt es den Knopf nicht).
- **Schreibgeschützt:** Die Leiste zeigt „Schreibgeschützt (JSONL)“. Umbenennen, Werte ändern,
  Anlegen, Löschen, Duplizieren, Einfügen, Drag&Drop, Rückgängig/Wiederholen, Alle ersetzen,
  Speichern und Speichern unter sind abgeschaltet (Menüs, Toolbar, Kontextmenü und Tastenkürzel).
  Kopieren, Suchen, Filtern, Fokus-Ansicht und Quelltext bleiben nutzbar.
- **Wachsende Logs:** Ändert sich die Datei, während sie offen ist, gilt das normale Verhalten bei
  externen Änderungen: Jaxel fragt beim Zurückkehren ins Fenster nach „Neu laden“ — oder lädt still
  neu, wenn die Einstellung „Automatisch neu laden“ an ist.
- **Neu anlegen / Umwandeln:** Gibt es für JSONL nicht. „Speichern unter“ einer XML- oder
  JSON-Datei mit der Endung `.jsonl`/`.ndjson` lehnt Jaxel ab.

## Quelltext anzeigen

`Strg+U`, der Toolbar-Button `</>` oder Menü „Ansicht" → „Quelltext anzeigen" schaltet den Tab
zwischen Baum und Quelltext um; jeder Tab merkt sich seine Ansicht, bis Jaxel beendet wird.

- Gezeigt wird der **aktuelle Stand**, genau so, wie „Speichern" ihn jetzt schreiben würde —
  auch mit ungespeicherten Änderungen. In einer Fokus-Ansicht nur der fokussierte Teilbaum.
- Beim Umschalten springt die Ansicht zur Zeile des im Baum ausgewählten Knotens und hebt sie
  hervor.
- Nur lesen: Text lässt sich markieren und mit `Strg+C` kopieren, „Quelltext kopieren" kopiert
  alles. Speichern, Rückgängig und Wiederholen funktionieren weiter (die Ansicht folgt);
  Baumaktionen, Pfad kopieren und die Suche sind bis zum Zurückschalten ausgegraut.
- Auch sehr große Dateien bleiben flüssig: Es werden nur die sichtbaren Zeilen gezeichnet. Nur das
  erste Umschalten nach einer Änderung an einer sehr großen Datei kann einen Moment dauern
  („Quelltext wird erzeugt…").

## Baumansicht und Navigation

- **Klick** auf einen Knoten: auswählen; zugeklappte Container klappen auf. Offene Container
  bleiben offen. Zum Zuklappen den Pfeil links neben dem Knoten anklicken.
- **Mehrere Knoten auswählen**: `Strg`+Klick wählt einen Knoten zusätzlich aus bzw. wieder ab,
  `Shift`+Klick wählt den ganzen Bereich zwischen dem zuletzt angeklickten und diesem Knoten.
  Mit `Strg`/`Shift` wird nur ausgewählt — der Knoten klappt dabei nicht auf oder zu. Die Auswahl
  darf über verschiedene Ebenen und Elternknoten hinweg gehen.
  - Mit mehreren ausgewählten Knoten funktionieren **Löschen**, **Duplizieren**, **Kopieren** und
    **Verschieben per Drag&Drop** — jeweils als *ein* Schritt, den ein einziges `Strg+Z`
    komplett zurücknimmt.
  - **Umbenennen**, **Wert ändern** und **Kind/Geschwister anlegen** brauchen genau einen
    ausgewählten Knoten und sind bei Mehrfachauswahl abgeschaltet. Das Attribute-Panel zeigt dann
    „N Knoten ausgewählt".
- **Rechtsklick** öffnet das Kontextmenü mit allen Knoten-Aktionen (Pfade kopieren, Kind
  anlegen, Duplizieren, Kopieren/Einfügen, Löschen). Rechtsklick auf einen bereits ausgewählten
  Knoten behält eine Mehrfachauswahl; Rechtsklick auf einen anderen Knoten wählt nur diesen aus.
- **Kindanzahl und Einzug**: Die Zahl der Kindknoten steht in Klammern direkt hinter dem Namen
  und wird nie umgebrochen, egal wie lang die Attribute daneben sind. Der Einzug je Ebene
  entspricht der Einstellung „Einrückung“ (Leerzeichen-Anzahl; Tabulator = 4) in Zeichenbreiten der
  Editor-Schrift und wächst mit `Strg`+Mausrad mit. Maßgeblich ist immer die Einstellung, nicht
  die in der Datei erkannte Einrückung.
- **Zeilennummern im Baum** (Standard aus): Einstellungen → „Baum“ → „Zeilennummern im Baum
  anzeigen“ oder Menü „Ansicht“ → „Zeilennummern im Baum“. Links erscheint eine Spalte mit der
  Zeile, in der der Knoten in der Datei beginnt (wie in der Quelltextansicht; bei JSONL die
  Dateizeile des Datensatzes, Leer- und defekte Zeilen mitgezählt). Neue oder geänderte Knoten
  — und alle Knoten darüber — zeigen keine Nummer, bis die Datei gespeichert ist; die
  synthetische JSON-Wurzel `$root` trägt die Zeile ihres Wertes, die JSONL-Wurzel keine. Ein per
  Drag&Drop verschobener, sonst unveränderter Knoten behält bis zum Speichern seine alte Zeile.
- **Pfeiltasten**: `↑`/`↓` bewegen die Auswahl, `→` klappt auf bzw. springt ins erste Kind,
  `←` klappt zu bzw. springt zum Elternknoten. `Shift`+`↑`/`↓` erweitert die Auswahl Zeile für
  Zeile (und schrumpft sie wieder, wenn man die Richtung wechselt); `↑`/`↓` ohne `Shift` hebt
  eine Mehrfachauswahl wieder auf.
- **Gesamten Baum auf-/zuklappen**: Im Menü „Ansicht" stehen „Alles aufklappen" und „Alles
  zuklappen" zur Verfügung. `NumPad *` öffnet alle Knoten unter der aktuellen Baumwurzel,
  `NumPad /` schließt sie wieder. In einer Fokus-Ansicht gilt die Aktion nur für den fokussierten
  Unterbaum; die Wurzel bleibt sichtbar.
- **Leeres Blatt bearbeiten**: Ein Doppelklick auf die freie Fläche rechts neben einem leeren
  Blattelement (`<x/>`) startet die Werteingabe. Bei Knoten mit Kindern öffnet dieser Doppelklick
  keinen Editor.
- **Verschieben per Drag&Drop**: Knoten einfach ziehen. Beim Ziehen ist die Zeile halbtransparent,
  damit die Einfüge-Linie/Als-Kind-Markierung darunter sichtbar bleibt. Eine Linie zwischen den
  Zeilen zeigt die Ziel-Position als Geschwister; landet der Mauszeiger mittig auf einer Zeile,
  wird sie hervorgehoben und der Knoten dort als Kind eingehängt. Zieht man einen Knoten, der Teil
  einer Mehrfachauswahl ist, wandert die ganze Auswahl mit (in ihrer bisherigen Reihenfolge);
  zieht man einen nicht ausgewählten Knoten, bewegt sich nur dieser. Nicht möglich: die Wurzel
  ziehen oder einen Knoten in seinen eigenen Unterbaum verschieben.
- **Fokus-Ansicht ab einem Knoten**: Rechtsklick → „Fokus ab hier öffnen" öffnet einen neuen Tab,
  der nur den Unterbaum ab diesem Knoten zeigt (praktisch wie ein eigenes kleines Dokument) —
  bearbeiten, Undo/Redo und Speichern wirken dabei weiterhin auf die eine echte Datei. Eine
  Breadcrumb-Leiste über dem Baum zeigt den Pfad von der echten Wurzel bis zum Fokus-Knoten;
  Klick auf ein höheres Element verschiebt den Fokus dorthin (Klick auf die Wurzel verlässt den
  Fokus). Wird der fokussierte Knoten gelöscht, springt der Fokus automatisch eine Ebene höher.
- Das rechte Seitenpanel zeigt die **Attribute** des ausgewählten Knotens: Namen UND Werte
  direkt ändern, `×` entfernt ein Attribut. Ein neues Attribut entsteht, sobald du im
  Namensfeld der letzten Zeile zu tippen beginnst — es erscheint sofort im Baum. Bei Blattknoten
  zeigt es außerdem den direkten Knotenwert zum Bearbeiten und ein Kopier-Icon. Das Icon kopiert
  nur den Wert, nicht den Unterbaum; bei leerem Wert ist es deaktiviert. Knoten mit Kindern haben
  kein Wertefeld, weil Wert und Kinder nicht gleichzeitig gespeichert werden können.

## Änderungen im Baum markieren (optional)

Standardmäßig ausgeschaltet, in den Einstellungen unter „Baum" aktivierbar:

- **Geänderter Knoten**: gelber Punkt vor dem Namen.
- **Neuer Knoten** (seit dem letzten Speichern hinzugefügt): grüner Punkt (Theme-Akzentfarbe).
- **Zugeklappter Vorfahre mit Änderung im Unterbaum**: blasser, grauer Punkt — auch wenn der
  Unterbaum sowohl geänderte als auch neue Knoten enthält, bleibt der Punkt einfarbig-neutral.
- **Gelöschter Knoten**: durchgestrichene, ausgegraute Zeile an seiner ursprünglichen Position
  (bleibt so lange sichtbar, wie das übergeordnete Element aufgeklappt ist). Rein informativ —
  ein Klick macht nichts; wiederherstellen geht nur über `Strg+Z`.
- Alle Markierungen beziehen sich auf den Stand beim letzten Laden/Speichern und verschwinden,
  sobald gespeichert wird. Bei sehr vielen Änderungen in einer Sitzung (mehr als 500) pausiert
  die Markierung automatisch mit einem Hinweis, um die Baum-Performance nicht zu gefährden.

## Bearbeiten

- **Name ändern**: Doppelklick auf den Namen oder `F2`.
- **Wert ändern**: Doppelklick auf den Wert oder `Enter` (bei Blattknoten).
- **Kind anlegen**: `Strg` + `+` oder Menü „Bearbeiten" → „Kind hinzufügen" — der neue Knoten
  steht sofort im Namens-Editor, einfach lostippen und mit `Enter` bestätigen. Ein Knoten mit
  Text bzw. JSON-Wert kann keine Kinder bekommen (die Aktion ist ausgegraut, Hineinziehen nicht
  möglich) — beides zusammen lässt sich nicht speichern, eines ginge verloren. Ein leerer Knoten
  (`<a/>`, `"a": ""`) wird durch das erste Kind zum Container.
- **Schnell hinzufügen**: Die Toolbar bietet `+` für ein Geschwisterelement und `++` für ein
  Kindelement des ausgewählten Knotens.
- **Duplizieren**: `Strg+D` oder Menü „Bearbeiten" → „Duplizieren" — kopiert den Knoten samt
  Unterbaum direkt darunter. Mit mehreren ausgewählten Geschwistern werden ihre Kopien in
  Baumreihenfolge als zusammenhängender Block hinter der Auswahl eingefügt. Auswahlen mit
  unterschiedlichen Eltern lassen sich nicht gemeinsam duplizieren.
- **Löschen**: `Entf` oder Menü „Bearbeiten" → „Löschen" (die Wurzel ist nicht löschbar). Mit
  mehreren ausgewählten Knoten werden alle auf einmal gelöscht.
- **Kopieren/Einfügen**: `Strg+C` legt den Knoten als XML-/JSON-Text in die System-Zwischenablage
  (auch in andere Programme einfügbar); `Strg+V` fügt Zwischenablage-Inhalt als nächstes
  Geschwister unter der Auswahl ein (bei ausgewählter Wurzel: als letztes Kind). Beides auch
  über Menü „Bearbeiten". Sind mehrere Knoten ausgewählt, landen sie alle hintereinander in der
  Zwischenablage und werden beim Einfügen auch wieder als mehrere Knoten eingesetzt.
- **Auskommentierte Bereiche sind schreibgeschützt**: Knoten innerhalb eines auskommentierten
  Teilbaums lassen sich ansehen und durchsuchen, aber nicht ändern, löschen, duplizieren,
  verschieben oder als Einfügeposition nutzen; unter einen Kommentar lässt sich auch kein Kind
  anlegen. Die betreffenden Menüeinträge sind dort ausgegraut, das Tastenkürzel bewirkt nichts.
  Grund: Jaxel schreibt beim Speichern den Kommentartext unverändert zurück — eine Änderung darin
  ginge verloren. Das Attribute-Panel zeigt solche Knoten mit dem Hinweis „Schreibgeschützt“ an.
  Den Kommentar selbst kann man weiterhin bearbeiten (Text) und per Drag&Drop als Ganzes an eine
  andere Stelle ziehen; ablegen lässt sich dabei nichts in einen Kommentar hinein.
- **Rückgängig/Wiederholen**: `Strg+Z` / `Strg+Y`, Toolbar-Buttons oder Menü „Bearbeiten" — jede
  sichtbare Aktion ist genau ein Schritt, auch „Alle ersetzen".

## Suchen, Ersetzen, Filtern

`Strg+F` öffnet das Suchpanel am unteren Rand und setzt den Tastaturfokus direkt in das Suchfeld
(Schließen mit `Esc` oder `×`). Das funktioniert auch, wenn gerade ein anderes normales Textfeld
fokussiert ist. Ist die Suche bereits offen, markiert `Strg+F` den vorhandenen Suchbegriff komplett,
sodass direktes Tippen ihn ersetzt, ohne Optionen oder Treffer zurückzusetzen. Ein geöffneter
Entscheidungsdialog behält dagegen bewusst den Fokus.

- **Eine Suche je Tab**: Suchbegriff, Optionen, Treffer und Filter gehören zum Tab und sind nach
  einem Wechsel wieder da. Schließen beendet nur die Suche des aktuellen Tabs. Ist das Suchpanel
  geschlossen, wird kein Tab gefiltert.
- **Scope**: Alles, nur Namen, nur Werte oder nur Attribute; optional Groß-/Kleinschreibung
  und Regex.
- **Live-Suche**: Ab drei Zeichen aktualisiert sich die Trefferliste beim Tippen oder Einfügen
  automatisch. Unter drei Zeichen werden alte Treffer entfernt. Änderungen an Suchbereich,
  Groß-/Kleinschreibung, Regex, Unterbaum-Scope und am Dokument aktualisieren die Treffer
  ebenfalls automatisch. Ein ungültiger Regex zeigt eine Fehlermeldung, lässt aber die letzten
  gültigen Treffer sichtbar.
- **Nur im ausgewählten Unterbaum**: schränkt die Suche (und „Alle ersetzen") auf den im Baum
  gerade ausgewählten Knoten samt Nachfahren ein — folgt live der aktuellen Auswahl (ein Sprung zu
  einem Treffer ändert den Bereich nicht), ohne
  Auswahl deaktiviert. In einer Fokus-Ansicht (siehe oben) bezieht sich „Alles" ohnehin nur auf
  den fokussierten Unterbaum.
- **Trefferliste**: alle Treffer erscheinen als Tabelle (Pfad-Spalte, Treffer-Spalte) mit ihrem
  indizierten Pfad — ein Klick springt zum Knoten im Baum, `Weiter`/`Zurück` navigieren zyklisch
  und springen sofort. Ist der Pfad zu lang für die Spalte, bleiben die letzten beiden Segmente
  (Treffer + direkter Parent) immer vollständig sichtbar, frühere Vorfahren-Segmente werden mit
  „…" gekürzt. Ein Rechtsklick auf eine Trefferzeile öffnet dasselbe Kontextmenü wie im Baum
  (vollständigen/indizierten/statischen Pfad kopieren), ohne die Zeile zusätzlich zu selektieren.
  In den Einstellungen lässt sich unter „Namespace-Präfixe in der Trefferliste anzeigen"
  festlegen, ob Namespace-Präfixe (z. B. `ram:`) in Pfad und Treffer-Text angezeigt werden
  (Standard: ausgeblendet) — betrifft nur diese Anzeige, nicht die Suche selbst und nicht
  Baum/Eigenschaften-Panel.
- **Tastaturnavigation im Suchfeld**: `Enter` springt zum aktuell markierten Treffer. `↑`/`↓`
  bewegen nur die Markierung in der Trefferliste (mit Wraparound), ohne den Baum zu verändern —
  auch während des Weitertippens. Ein Klick auf eine Trefferzeile springt direkt zu diesem
  Knoten.
- **Filtern**: reduziert den Baum auf Treffer und ihre Vorfahren. In den Einstellungen lässt
  sich zusätzlich der komplette Unterbaum jedes Treffers einblenden.
- **Ersetzen**: „Alle ersetzen" ersetzt in allen Treffern — als ein einziger Undo-Schritt.
- **Größe und Position**: Der obere Rand des Suchpanels lässt sich mit der Maus ziehen, um der
  Trefferliste mehr Platz zu geben. Ein Dock-Umschalter am Suchpanel verschiebt die Suche wahlweise
  an den rechten Rand — dort teilt sie sich mit dem Eigenschaften-Panel eine Sidebar mit zwei
  Tabs („Eigenschaften"/„Suchen"), deren Breite ebenfalls ziehbar ist. `Esc` oder `×` wechseln in
  diesem Modus nur zum Eigenschaften-Tab zurück (Suchbegriff und Trefferliste bleiben im
  Hintergrund erhalten); `Strg+F` schaltet wieder aktiv auf den Suchen-Tab. Der Button „Suchen“ in
  der Toolbar (und im Menü „Ansicht“) wechselt hier zwischen Suchen- und Eigenschaften-Tab, am
  unteren Rand blendet er das Suchpanel ein und aus. Größe, Breite und die
  gewählte Seite werden gemerkt, und die Suche bleibt beim Umschalten der Seite erhalten.

## Status- und Fehlermeldungen

Kurze Rückmeldungen wie „Pfad kopiert", „Datei neu geladen" oder Fehler der Zwischenablage
erscheinen oben mittig als leicht transparente, schwebende Meldungen. Sie verschieben Baum,
Eigenschaften-Panel und Eingabefelder nicht.

- Statusmeldungen verschwinden nach **4 Sekunden**, Fehlermeldungen nach **8 Sekunden**.
- Das `×` schließt eine Meldung sofort.
- Solange der Mauszeiger oder der Tastaturfokus auf einer Meldung liegt, pausiert ihre Restlaufzeit.
- Fehler und Status können gleichzeitig erscheinen; die neueste Meldung steht oben.

## Base64-Inhalte anzeigen

Manche XML-Dateien (z. B. Spooler-VOL-Dateien) betten Dateien als Base64-Text ein. Jaxel
erkennt solche Werte automatisch (ab ca. 64 Zeichen) und zeigt ein kleines **„base64"-Badge**
an der Baumzeile bzw. neben dem Attributwert im Attribute-Panel:

- **Klick auf das Badge** dekodiert den Inhalt: Text erscheint in einem Vorschaufenster —
  ist es XML oder JSON, kann es direkt **als neuer Tab** geöffnet werden (ein eigenständiges,
  unbenanntes Dokument ohne Verbindung zur Quelle). Binärinhalte (PDF, Bilder, ZIP …) werden
  als temporäre Datei gespeichert und im Standardprogramm des Systems geöffnet.
- Extern geöffnete Dateien (z. B. PDFs) legt die Desktop-App im Temp-Ordner ab, lesbar nur für deinen
  Benutzer. Beim Start löscht Jaxel alle, die älter als 24 Stunden sind. Willst du eine behalten,
  speichere sie im Betrachter an einem anderen Ort.
- **Kontextmenü → „Base64 dekodieren"** funktioniert auf jedem Knoten mit Wert — auch
  dann, wenn die automatische Erkennung kein Badge zeigt (z. B. bei sehr kurzen Inhalten).
- Das Dekodieren ist eine **reine Ansicht**: Änderungen daran fließen nicht in das
  Ursprungsdokument zurück.

## Pfad kopieren

Für den ausgewählten Knoten über Menü „Bearbeiten" oder Kontextmenü:

- **Vollständiger Pfad** (`Strg+Shift+C`): `catalog.person.name` — ALLE Ebenen inklusive
  Wurzel, ohne Indizes, Namespace-Präfixe (`ns:`) werden abgeschnitten.
- **Indizierter Pfad**: `person[0].name` — mit Positionen, eindeutig referenzierbar.
- **Statischer Pfad**: `person.name` — ohne Indizes, für Schema-/Struktur-Beschreibungen.

## Bezeichner kopieren

Menü „Bearbeiten“, Kontextmenü oder `Strg+Alt+C` kopieren den **Namen** des ausgewählten Knotens,
so wie er im Baum steht: bei XML inklusive Namespace-Präfix (`ns:Kunde`), bei JSON den Schlüssel.
Bei Mehrfachauswahl landet ein Name pro Zeile in der Zwischenablage, in Baumreihenfolge. Knoten
ohne Namen (Kommentare) werden übersprungen; ist nur ein solcher Knoten ausgewählt, ist die Aktion
ausgegraut. Attribute sind keine Baumknoten und werden nicht einzeln kopiert.

## Zoom und Vollbild

- **`Strg`+Mausrad** (hoch = größer, runter = kleiner) ändert die Schriftgröße im Editor in
  1-px-Schritten zwischen 10 und 20 px. Es ist dieselbe Einstellung wie „Schriftgröße im Editor“
  und wird mit ihr gespeichert. `Strg+0` setzt auf den Standard (12 px) zurück.
- **`F11`** (oder Menü „Ansicht“ → „Vollbild“) schaltet den echten Vollbildmodus ein und aus; die
  Taskleiste verschwindet. Im VS-Code-Modus gibt es das nicht.

## Einstellungen

Zahnrad-Button in der Toolbar oder Menü „Extras" → „Einstellungen". Der Dialog hat oben eine feste
Kopfzeile (Titel und Schließen-X), links eine Kategorie-Liste und rechts die Optionen der gewählten
Kategorie; nur der Inhalt scrollt. Er ist nie größer als das Fenster und lässt sich auch im kleinsten
Fenster (800 × 500) vollständig bedienen; in sehr schmalen Fenstern wird die Kategorie-Liste zu einer
Tab-Leiste oben. Änderungen wirken sofort (kein Speichern/Abbrechen). `Esc`, das X oder ein Klick
neben den Dialog schließen ihn; die Kategorien lassen sich mit den Pfeiltasten wechseln.

- **Darstellung:** **Theme** als Kacheln mit Farbvorschau (Hell ist Standard, dazu sechs weitere:
  Dunkel, Nordlicht, Tanne, Terrakotta, Kobalt, Kontrast — jeweils EIN Akzentton, kontrastgeprüft),
  **Sprache** (Deutsch/Englisch), **Editor-Schriftgröße** (10–20 px, Regler mit „Zurücksetzen“).
- **Baum:** Änderungsmarker (Standard aus, siehe oben), Zeilennummern im Baum (Standard aus),
  Attribute-Panel anzeigen (auch per Toolbar oder `Strg+Alt+A`).
- **Speichern:** **Einrückung** (1–8 Leerzeichen oder Tabulator, Standard 2 Leerzeichen) für neue
  Dokumente, die XML↔JSON-Konvertierung, XML-Dateien ohne erkennbare Einrückung und das Formatieren;
  sie bestimmt außerdem den Einzug der Baumansicht. **Hat eine Datei erkennbar eine eigene
  Einrückung (z. B. 4 Leerzeichen oder Tabs), hat diese beim normalen Speichern Vorrang**;
  minifiziertes JSON bleibt kompakt. Unveränderte Teile einer Datei werden nie umformatiert.
  **„Beim Speichern formatieren (Pretty-Print)“** (Standard aus) ändert das: Dann wird beim Speichern
  immer die ganze Datei mit der eingestellten Einrückung neu geschrieben — auch ohne inhaltliche
  Änderung; die Quelltextansicht zeigt dann die formatierte Fassung.
- **Suche:** Filter zeigt auch den Unterbaum der Treffer; Namespace-Präfixe in der Trefferliste.
- **Dateien & Start:** **Automatisch neu laden** bei externer Änderung (nur ohne eigene
  ungespeicherte Änderungen), **Fenster maximiert starten** (Standard aus; die Taskleiste bleibt
  sichtbar, das Fenster erscheint kurz in Normalgröße), **Sitzung wiederherstellen**, **Anzahl zuletzt
  geöffneter Dateien** (0–50, Standard 8; 0 leert und verbirgt die Liste) und „Mehrere Dokumente“
  (Tabs; „eigene Fenster pro Dokument“ ist angekündigt, aber noch nicht verfügbar).

Lange Werte und Attribute umbrechen im Baum bis zu vier Zeilen; der vollständige Text ist per Tooltip
erreichbar; beim Bearbeiten öffnet sich für Werte ebenfalls ein vierzeiliges Eingabefeld mit
automatischem Umbruch.

## Über Jaxel

Menü „Hilfe" → „Über Jaxel": Versionsnummer und die Entwickler des Projekts. Dazu
**„Logdatei öffnen"** — auch direkt über Menü „Extras" erreichbar — nützlich für
Fehlerberichte: Die Datei enthält das technische Protokoll der laufenden Sitzung.

Die portable Windows-App ist an der `-portable.exe`-Datei erkennbar. Einstellungen, WebView-Daten
und Logdatei liegen dann neben der EXE; eine zusätzliche Markerdatei ist nicht erforderlich. Wird
das Verzeichnis beim Start nicht beschreibbar erkannt, verwendet Jaxel für diese Sitzung den
normalen AppData-Pfad und zeigt eine Meldung an.

Fehlt auf einem Rechner die Microsoft-Edge-WebView2-Runtime (Dialog „Could not find the WebView2
Runtime“), lässt sie sich ohne Installation nachliefern: Die „Fixed Version“-Runtime von
https://developer.microsoft.com/en-us/microsoft-edge/webview2 laden (CAB, x64), entpacken und den
entstandenen Ordner `Microsoft.WebView2.FixedVersionRuntime…` neben `jaxel-portable.exe` legen (der
Inhalt direkt neben der EXE geht auch). Jaxel nutzt sie dann beim Start. Eine bereits gesetzte
Umgebungsvariable `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER` hat Vorrang. Diese Runtime aktualisiert sich
nicht selbst; für Updates den Ordner durch eine neuere Version ersetzen.

In der portablen Windows-App wird die vorhandene Logdatei direkt mit dem Standardprogramm geöffnet.
Falls noch keine Datei existiert, öffnet Jaxel den Logordner; ein Öffnungsfehler wird mit dem
Zielpfad angezeigt.

Jaxel schreibt seit AP15 laufend in diese Logdatei (begrenzt auf 5 MB, eine Vorgängerdatei
bleibt erhalten): Programmstart mit Version und Plattform, welche Dateien geöffnet/gespeichert/
neu geladen wurden, jede angezeigte Fehlermeldung sowie Abstürze beider Seiten (Rust-Panics und
JavaScript-Fehler im Webview) samt Stacktrace. So lässt sich nach einem Absturz nachvollziehen,
was passiert ist und was zuvor getan wurde. **Niemals** im Log stehen Dokumentinhalte,
Knotenwerte, Suchbegriffe oder dekodierte Base64-Inhalte — protokolliert werden ausschließlich
Dateipfade, Fehlermeldungen und technische Metadaten.

## Tastenkürzel

| Kürzel | Aktion |
| --- | --- |
| `Strg+N` | Neues Dokument |
| `Strg+Shift+V` | Neues Dokument aus der Zwischenablage (ohne offenes Dokument auch `Strg+V`) |
| `Strg+U` | Quelltext anzeigen / zurück zum Baum |
| `Strg+O` | Datei öffnen |
| `Strg+S` | Speichern |
| `Strg+Shift+S` | Speichern unter (mit der Endung des anderen Formats: umwandeln) |
| `Strg+F` | Suchen/Ersetzen |
| `Strg+Alt+F` | Dokument formatieren (unter Windows ist `AltGr` = `Strg+Alt`; `AltGr`+F erzeugt in gängigen Layouts kein Zeichen) |
| `Strg+Alt+A` | Attribute-Panel ein-/ausblenden |
| `NumPad *` | Alles aufklappen |
| `NumPad /` | Alles zuklappen |
| `Strg+Tab` | Zum nächsten Tab wechseln |
| `Strg+Shift+Tab` | Zum vorherigen Tab wechseln |
| `Strg+P` | Tab-Übersicht öffnen |
| `↑ ↓ ← →` | Im Baum navigieren |
| `Shift+↑` / `Shift+↓` | Auswahl zeilenweise erweitern/verkleinern |
| `Strg`+Klick / `Shift`+Klick | Knoten zusätzlich auswählen / Bereich auswählen |
| `F2` | Umbenennen |
| `Enter` | Wert ändern |
| `Strg` + `+` | Neuen Knoten als Geschwister anlegen (gleiche Ebene) |
| `Strg+Shift` + `+` | Neuen Knoten als Kind anlegen (eine Ebene tiefer) |
| `Strg+D` | Duplizieren |
| `Strg+C` / `Strg+V` | Knoten kopieren / einfügen |
| `Strg+Shift+C` | Vollständigen Pfad kopieren |
| `Strg+Alt+C` | Bezeichner (Namen) kopieren |
| `Strg`+Mausrad / `Strg+0` | Schriftgröße ändern / auf Standard zurücksetzen |
| `F11` | Vollbild ein-/ausschalten |
| `Entf` | Löschen |
| `Strg+Z` / `Strg+Y` | Rückgängig / Wiederholen |

Ausnahme: Auf der Wurzel des aktuell sichtbaren Baums (Dokumentwurzel bzw. Wurzel einer
Fokus-Ansicht) gibt es keine Geschwister-Ebene — dort legen beide Kürzel ein Kind an.
