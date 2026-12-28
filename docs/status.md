# Ist-Stand — Jaxel

Wird nach jedem Arbeitspaket (AP) fortgeschrieben: was wurde gebaut, warum, bewusste
Vereinfachungen, offene Punkte. Neueste Einträge oben.

## Nachtrag 2026-09-14 — VS-Code-Integration als optionaler Host

Jaxel kann jetzt zusätzlich zur Tauri-Desktop-App als WebView in einer VS-Code-Extension laufen.
Eine Host-Abstraktion hält Datei-I/O, Dirty-State, Speichern, Backup und PDF-Übergabe getrennt
von der Baumlogik; im eingebetteten Modus bleiben Menüleiste und Toolbar sichtbar, während die
eigene Tab-Leiste und der Startbildschirm ausgeblendet werden. XML und JSON werden dort nicht automatisch dem Jaxel-Editor zugeordnet — die
Editorauswahl bleibt vollständig bei VS Code. `.ext`-Dateien können ebenfalls optional gewählt
werden; Jaxel klassifiziert sie anhand des Inhalts.

Base64-PDFs werden in VS Code als Bytes an den einbettenden Host zurückgegeben; standalone
dekodiert Jaxel sie weiterhin und öffnet sie im Standard-PDF-Programm. Beim Host-Save werden
XML-Bytebereiche, Quelltext, Änderungs-Baseline und Dateistatistik gemeinsam aktualisiert, damit
der folgende minimale Save nicht auf veraltete Offsets zugreift. Die Besonderheiten des
Embedded-Modus bleiben auf die Host-Schicht begrenzt; die Tauri-App behält ihren bisherigen
Datei- und Fenstermodus.

Bewusste Vereinfachung: VS Code baut das WebView-Bundle beim Extension-Build aus dem Quellarchiv
des aktuellen Commits im Standardbranch des öffentlichen GitHub-Repositories und legt dessen SHA-256-Summe
als Build-Identität ab. Das Jaxel-Release muss kein separates WebView-Asset enthalten; ein lokales
oder potenziell veraltetes Fallback-Bundle bleibt ausgeschlossen. Verifiziert mit `npm test`
(Core 259/259, Editor 269/269), `npm run typecheck` und `npm run compile`.

## Nachtrag 2026-07-27 — Letzte Baumzeile bleibt über horizontaler Scrollbar sichtbar

- **Ursache:** Der Spacer des virtualisierten Baums war exakt `Anzahl Zeilen × 22 px` hoch. Damit
  endete die letzte XML-/JSON-Zeile bündig am Ende des Scrollbereichs; eine eingeblendete
  horizontale Overlay-Scrollbar (insbesondere unter WebKitGTK) lag direkt über dieser Zeile.
- **Fix:** Ein nicht gerenderter zusätzlicher Zeilenabstand von 22 px erweitert ausschließlich
  den virtuellen Scrollinhalt. Dadurch kann die letzte Zeile vollständig über die horizontale
  Leiste gescrollt werden, ohne Höhe oder Position von Baum, Suche oder anderen Panels zu ändern.
- **Absicherung:** Neuer echter Browser-Test in `tree/TreeView.test.tsx` misst die Layout-Geometrie
  und verlangt unter der letzten Zeile genau eine Zeilenhöhe Scrollreserve. Bewusste
  Vereinfachung: eine feste Zeilenhöhe statt plattformspezifischer Scrollbar-Messung; sie deckt
  Overlay- und klassische Scrollbars robust ab. Keine offenen Punkte.

## Nachtrag 2026-07-26 — UI-Tests im echten Browser statt in jsdom

Anlass war die Frage des PO nach UI-Tests. Der Ist-Stand war: es *gab* UI-Tests (157 in
`App.test.tsx`), aber sie liefen in jsdom — ohne CSS, ohne Layout, ohne `ResizeObserver`. Alles,
was von Optik oder Geometrie abhing, war damit ungeprüft.

**Umbau:** `apps/editor` läuft jetzt in zwei Vitest-Projekten entlang der Grenze, die das Projekt
ohnehin zieht (CLAUDE.md-Invariante 3): `*.test.ts` ist React-freie Logik und läuft in Node,
`*.test.tsx` rendert UI und läuft in einem echten headless Chromium (`@vitest/browser` +
Playwright). jsdom ist ersatzlos entfallen. Vitest wurde dafür von 2.1 auf 4.1 gehoben — 3.2 wäre
für den Browser-Modus genug gewesen, aber `toMatchScreenshot` gibt es erst ab 4.

**Was der Wechsel sofort ans Licht brachte:**

- **Drei Drag&Drop-Tests prüften den Mock, nicht das Programm.** Sie mockten
  `getBoundingClientRect` und verließen sich darauf, dass eine jsdom-Zeile 0 Pixel hoch ist —
  der Testkommentar sagte das offen (`jsdom-Rect hat Hoehe 0 -> Mitte -> "into"`). Die Drop-Zone
  „Mitte" traf also nur wegen eines Messfehlers. Jetzt rechnen sie mit echter Zeilenhöhe.
- **`setDragGhost` in `TreeView.tsx` lief in Tests nie.** Der Code hängt einen Klon der gezogenen
  Zeile an `document.body`; in jsdom fehlt `setDragImage`, also war der ganze Zweig tot. Im Browser
  zählten dokumentweite Abfragen den Klon mit — die Tests fragen jetzt innerhalb `.tree-view`.
- **Der `ResizeObserver`-Stub legte die Virtualisierung still** (`viewportHeight` blieb 0). Er ist
  entfallen; die Virtualisierung läuft in den Tests jetzt echt.

**Neu abgesichert (`theme-colors.test.tsx`, 21 Tests):** für jedes der sieben Themes wird die
*berechnete* Kommentarfarbe gemessen — verschieden von der normalen Knotenfarbe, verschieden von
`--text-2` (der Tombstone-Farbe, die Korrektur des PO aus dem Kommentar-Grilling #8), und
mindestens 3:1 Kontrast zum Hintergrund. Dazu Marker-Balken und Kursivschrift. Diese Zusicherung
wurde gegen zwei absichtlich eingebaute Defekte gegengeprüft (Kommentarfarbe auf Tombstone-Grau,
Kommentarfarbe zu blass) und schlug in beiden Fällen an.

**Referenzbilder (`theme-screenshots.visual.test.tsx`):** ein Baumausschnitt je Theme mit allen
Zeilenarten nebeneinander. Läuft **nicht** im normalen `npm test`, sondern über
`npm run test:visual` — Schriftrendering hängt am Rechner, ein Referenzbild von hier würde auf
einem CI-Runner zwangsläufig abweichen und rote Builds ohne echten Befund erzeugen.

**Nebenwirkungen des Vitest-Sprungs:** `@types/node` musste in beiden Paketen explizit werden (bis
Vitest 3 kam es ungefragt über eine `reference` mit); `packages/core/tsconfig.json` steht deshalb
auf `"types": ["node"]` statt `[]`. Der Provider wird in Vitest 4 als Factory übergeben
(`@vitest/browser-playwright`), und `defineConfig` muss aus `vitest/config` kommen.

**Offener Befund, nicht angefasst:** Der Name einer Tombstone-Zeile erscheint in der normalen
Element-Farbe statt gedämpft. `.tree-row--tombstone` setzt `color: var(--text-2)` auf der Zeile,
`.tree-row__name` setzt die Farbe direkt auf dem Kind — vererbte Farbe verliert immer gegen eine
direkte Regel. Beim Kommentar-Stil wurde genau das gesehen und mit einer Extra-Regel gelöst
(`styles.css`, `.tree-row--comment .tree-row__preview`), beim Tombstone nicht. Sichtbar bleibt nur
die Durchstreichung. Dem PO gemeldet, Entscheidung steht aus — Änderungsmarker sind ein optionales
Feature (Default aus), deshalb nicht ungefragt korrigiert.

**Offen:** Die sieben Tauri-Commands in `src-tauri/src/lib.rs` haben weiterhin keine Tests; `invoke`
ist in allen Frontend-Tests gemockt. Das ist die vierte Lücke aus der Optionenliste und wäre mit
`#[test]` plus `cargo test` in der CI günstig zu schließen.

## Nachtrag 2026-07-25 — Kommentare als Knoten (Schritt 2, Kern)

Schritt 2 des Kommentar-Themas: Kommentare sind jetzt echte `DocNode`s. Design vollständig in
`docs/entscheidungen.md` ("Grilling: Kommentare in XML"), hier nur Umsetzung und Fallstricke.

**Modell:** `DocNode.kind: "element" | "comment"`, plus `createCommentNode`, `isComment`,
`isCommentedOutSubtree`, `elementChildren` (`model/node.ts`). Ein Kommentarknoten heißt immer
`#comment`, damit `path.ts` ohne Sonderfall auskommt.

**Die eine bewusst gebrochene Regel:** Bei einem auskommentierten Teilbaum trägt der Knoten
`value` (den Rohtext) UND `children` (die geparste Ansicht). Sonst gilt im Modell "value XOR
children". Die Kinder sind ausdrücklich nur Ansicht — serialisiert wird immer aus `value`, damit
Jaxel den Kommentar nie reserialisieren muss.

**Erkennung ohne Markierung in der Datei:** Ob ein Kommentar Prosa oder auskommentiertes Markup
ist, entscheidet allein ein Parse-Versuch beim Laden (`parseCommentedOutSubtree`). Davor steht
eine billige `<`/`>`-Prüfung — ohne sie zahlte jeder der potenziell Millionen Prosa-Kommentare
einen eigenen Parserlauf.

**Beim Bauen gefunden:**

- **Kommentare hätten Text-Elemente zu Containern gemacht.** `<a>x<!--c--></a>` hat bisher den
  Wert "x"; mit Kommentaren als Kindern wäre `children.length > 0` wahr geworden und der Text
  verschwunden. Jetzt entscheidet ausschließlich die Anwesenheit von *Element*-Kindern. Wo Text
  und Kommentar zusammentreffen, gewinnt der Text und der Kommentar entfällt — dieselbe
  Mixed-Content-Grenze, die der Parser schon für Fremdtext zieht.
- **Byte-Bereiche aus dem Kommentarinhalt zeigen ins Leere.** Sie sind Offsets in den
  Kommentartext, nicht in die Datei; blieben sie stehen, würde der minimal-invasive Speicherpfad
  aus völlig falschen Positionen kopieren. Werden deshalb gestrippt.
- **Die JSON-Konvertierung hätte `"#comment"` als Eigenschaft geschrieben** — im Widerspruch zu
  dem, was der Bestätigungsdialog dem Nutzer zusagt. `convert.ts` filtert Kommentare jetzt über
  `elementChildren` heraus.
- **Ein `title` auf einem `disabled`-Button zeigt keinen Tooltip** (disabled Elemente feuern
  keine Mouse-Events). Für die Begründung am ausgegrauten "Auskommentieren" musste der Eintrag
  in ein `<span title>` gewickelt werden.

**Optik:** neue CSS-Variable `--comment` in allen sieben Theme-Blöcken (gedämpftes Grün, je
Theme abgestimmt), Kursivschrift, `<!--`-Marker statt des Namens und ein linker Randstreifen an
auskommentierten Teilbäumen. Bewusst NICHT die Tombstone-Optik — der PO hat beim Grilling
darauf hingewiesen, dass "auskommentiert" sonst nicht von "gelöscht" zu unterscheiden wäre.

**Nachgezogen im Folge-Commit (Schritt 2 damit vollständig):**

- **Schreibschutz erzwungen.** Innerhalb eines auskommentierten Teilbaums sind Umbenennen, Wert
  und Attribute ändern, Kind/Geschwister anlegen, Löschen, Duplizieren und Drag&Drop gesperrt —
  in der UI ausgegraut UND in den Handlern selbst, weil Tastenkürzel die Menüs umgehen. Ohne das
  wäre jede Änderung dort beim nächsten Speichern stillschweigend verschwunden: geschrieben wird
  der Rohtext des Kommentars, nicht seine geparste Ansicht.
- **`--`-Prüfung beim Bearbeiten** eines Kommentartexts (Toast statt ungültiger Datei).
- **"Kommentar einfügen"** und "Kommentar als Kind einfügen" im Kontextmenü; der neue Kommentar
  geht sofort in den Bearbeiten-Modus (Feld `value`, denn ein Kommentar hat keinen Namen).
- **Suche/Ersetzen nach Grilling-Punkt 6:** gefunden wird in beidem, ersetzt nur, was auch von
  Hand editierbar ist. Übersprungene Treffer werden gezählt und in der Suchmeldung genannt.

**Zwei Befunde aus dem Nachziehen:**

- **Auskommentierte Inhalte wurden doppelt gefunden** — einmal im Rohtext des Kommentarknotens
  und einmal in der geparsten Ansicht. Aus Nutzersicht derselbe Treffer, einmal an seinem echten
  Pfad und einmal als unlesbarer Einzeiler. Die Suche überspringt den Rohtext jetzt, sobald ein
  Kommentar geparste Kinder hat; ein Prosa-Kommentar hat keine und bleibt durchsuchbar.
- **Der Rohtext selbst war nicht geschützt.** "Alle ersetzen" hätte ihn umgeschrieben, obwohl
  ein auskommentierter Teilbaum laut Grilling-Punkt 2 schreibgeschützt ist. Jetzt gilt der
  Schutz für den Kommentarknoten UND seine Inhalte; nur Prosa-Kommentare sind ersetzbar — und
  auch die nur, solange die Ersetzung kein `--` hineinschreibt.

**Verifiziert:** Core 259/259 (34 neue Tests), Editor 240/240 (10 neue Integrationstests), beide
Typechecks und der Produktionsbuild sauber. Der Sichttest im laufenden Fenster steht aus.

## Nachtrag 2026-07-25 — Prolog und Epilog gehen nicht mehr verloren

Schritt 1 des Kommentar-Themas (siehe `docs/entscheidungen.md`, „Grilling: Kommentare in XML",
Punkt 9): bewusst als eigenes, kleines Paket vor dem eigentlichen Feature, weil es ein
Datenverlust in der ausgelieferten 0.5.0 ist und kein Komfortthema.

**Der Fehler:** `skipMisc` in `xml-import.ts` übersprang alles zwischen XML-Deklaration und
Wurzel-Tag (DOCTYPE, Kommentare, Verarbeitungsanweisungen) und verwarf es; `serializeXmlMinimal`
stellte beim Speichern nur die Deklaration wieder voran. Öffnen und Speichern ohne jede
Bearbeitung entfernte damit den DOCTYPE, jeden Kommentar über der Wurzel und alles nach dem
schließenden Wurzel-Tag. Gefunden beim Grilling zum Kommentar-Feature, nicht durch einen
Fehlerbericht. Derselbe Fehlertyp wie der in 0.3.2 behobene Verlust der XML-Deklaration — was
dafür spricht, dass „alles, was kein Knoten ist" die strukturell schwache Stelle des
Speicherpfads ist.

**Die Lösung:** `parseXml` liefert die beiden Spannen jetzt wörtlich mit (`prolog`, `epilog`,
inklusive ihres Whitespace), `serializeXml`/`serializeXmlMinimal` legen sie unverändert wieder
um den Rumpf. Kein neuer Knotentyp, keine Änderung am Baum — der Rahmen ist reiner Rohtext.

**Ein Typ statt drei loser Felder:** `XmlFraming` (in `model/document.ts`) bündelt
`xmlDeclaration`, `prolog` und `epilog`. Sie werden immer gemeinsam erfasst und wiederhergestellt;
als Einzelfelder hätten sie an den rund zehn Durchreichstellen weiterverfolgt werden müssen, und
eine vergessene Stelle wäre genau der Fehler, den dieses Paket behebt. Die Aufrufstellen reichen
das Parse-Ergebnis jetzt als Ganzes weiter (`...parsed`) statt einzelne Felder herauszugreifen.

**Bewusste Verhaltensänderungen:**

- **Eine Datei ohne abschließende Zeilenschaltung behält das so.** Vorher hängte der
  Speicherpfad bedingungslos ein `\n` an. Jetzt ist der Epilog maßgeblich — treuer, aber eine
  sichtbare Änderung für solche Dateien.
- **Das Skelett für neue XML-Dokumente endet jetzt auf `\n`.** Sonst hätte ein neu angelegtes
  Dokument einen leeren Epilog und wäre ohne Schluss-Zeilenschaltung gespeichert worden.
- **`prolog: undefined` und `prolog: ""` bedeuten Verschiedenes** — „nie geparst, nimm die alte
  Formatierung" gegenüber „geparst, da stand wirklich nichts". Bäume ohne geparste Herkunft
  (Fragmente, Zwischenablage) verhalten sich deshalb unverändert.

**Was das NICHT löst:** Kommentare *innerhalb* der Wurzel bleiben unmodelliert und überleben
weiterhin nur über die Byte-Kopie unveränderter Knoten — ändert man einen Vorfahren, sind die
Kommentare in dessen Lücken weg. Das behebt erst Schritt 2 (Kommentarknoten).

**Verifiziert:** Core 225/225 (12 neue Tests, darunter DOCTYPE mit internem Subset und der volle
Ablauf ändern→speichern→anders ändern→speichern), Editor 230/230 unverändert, beide Typechecks
und der Produktionsbuild sauber.

## Nachtrag 2026-07-25 — XML↔JSON-Konvertierung über „Speichern unter"

Letztes der drei vom PO angestoßenen Features. Design vorab geklärt — siehe den neuen Eintrag
„Grilling: XML/JSON-Konvertierung" in `docs/entscheidungen.md`. Kern der Umsetzung: die
Konvertierung erzeugt **Text** im Zielformat und lässt ihn vom normalen Importer neu parsen,
statt einen Zielbaum direkt zu bauen. Damit bleiben `xml-import`/`json-import` die einzige
Instanz, die die Baumform je Format kennt.

**Neues Core-Modul `packages/core/src/format/convert.ts`** (+41 Tests): `convertDocument({to,
root, indent, encoding})`, `isValidXmlName`, `InvalidXmlNameError`. Zwei Baumtransformationen
(XML-Form ↔ JSON-Form) plus die XML-Namensprüfung nach der XML-1.0-Name-Produktion.

**Bedienung:** „Speichern unter" (`Strg+Shift+S`) mit der Endung des anderen Formats. Ein
Bestätigungsdialog (`ui/ConvertDialog.tsx`) nennt vorher, was verloren geht. Danach ist das
offene Tab wirklich ein Dokument des neuen Formats — Baum, Format, Dateiname und Speicherpfad.

**Beim Bauen gefunden (nicht im Vorab-Design):**

- **`$root` steckt nicht nur in der Wurzel.** Bei einem Wurzel-Array vergibt `json-import` den
  erfundenen Namen `$root` auch an *jedes Array-Element*. Die Ersetzung durch `root` konnte
  deshalb nicht auf den Wurzelknoten beschränkt bleiben, sonst scheitert `[1,2]` an den Kindern.
- **Leerer Text neben Attributen.** `<a x="1"/>` liefert aus `xml-import` einen leeren
  String als Wert, was zunächst ein informationsloses `"#text": ""` erzeugte. Wird jetzt
  weggelassen — der Rückweg ergibt trotzdem wieder `<a x="1"/>`.
- **Alle XML-Werte werden JSON-*Strings*.** Bewusst kein Raten: aus `<n>42</n>` wird `"42"`,
  nicht `42`. Ein Typwechsel wäre eine Datenänderung, die der Nutzer nicht beauftragt hat.
- **Das Regelwerk fängt sich selbst ab.** Fälle, die XML nicht darstellen kann (`@x` mit
  Objektwert, `#text` neben echten Kindern), fallen automatisch auf „normaler Kindknoten"
  zurück — und scheitern dann an der Namensprüfung mit einer klaren Meldung, statt still etwas
  Falsches zu schreiben.

**Geteilte Mechanik statt Kopie:** Konvertieren und „Datei extern geändert → neu laden" machen
denselben heiklen Schritt — den ganzen Baum ersetzen, obwohl Selektion, aufgeklappte Knoten und
Fokus-Tabs auf Knoten-IDs zeigen, die es danach nicht mehr gibt. Diese Logik lag bisher in
`reloadFile` und ist jetzt als `swapDocument` herausgezogen (`state/document-store.ts`), von
beiden Wegen genutzt. Der Konvertierungsfall ergänzt nur, dass sich zusätzlich Pfad und Format
ändern. In App.tsx entsprechend `captureViewSegments` aus `performReload` extrahiert.

**Bewusste Vereinfachungen / offene Punkte:**

- **Die Undo-Historie geht verloren** (der Baum wird komplett ersetzt). Im Dialog benannt.
- **Der Schließen-Dialog wertet eine angestoßene Konvertierung wie „Abbrechen"** und lässt das
  Tab offen: `promptSaveAs` kann keinen Pfad zurückgeben, weil erst noch der Bestätigungsdialog
  kommt. Die sichere Richtung — es geht nichts verloren, nur das Tab schließt sich nicht mit.
- **Kommentare/CDATA-Markierungen überleben nicht**, weil `DocNode` sie ohnehin nie enthält.
  Unvermeidlich, nicht behebbar ohne Modelländerung.
- **Eine Endung außerhalb von `.xml`/`.json` löst keine Konvertierung aus** — das Dokument wird
  im bisherigen Format unter dem gewählten Namen gespeichert.

**Verifiziert:** Core 213/213, Editor 230/230 (7 neue App-Integrationstests), `tsc --noEmit` in
beiden Paketen, Produktionsbuild (`vite build`) sauber. Der Sichttest im laufenden Fenster steht
noch aus — auf Port 1420 lief ein vom PO selbst gestarteter Dev-Server, der nicht angetastet wurde.

## Nachtrag 2026-07-25 — Mehrfachauswahl im Baum

Drittes der drei vom PO angestoßenen Features (nach „Speichern unter"; die XML↔JSON-Konvertierung
steht noch aus). Design vorab per `/grilling` in neun Punkten festgelegt — siehe neuen Eintrag in
`docs/entscheidungen.md`. Der bisher größte Einzelumbau der UI-Seite: `selectedId: string | null`
wird zu einem vollwertigen Auswahlmodell, und praktisch jede Stelle, die bisher `selectedRow`
kannte, musste entscheiden, ob sie Einzel- oder Bulk-Semantik will.

**Neue Module (alle headless testbar, kein React):**

1. **`apps/editor/src/tree/selection.ts`** (+20 Tests) — `Selection = {ids, anchorId, leadId}` mit
   `selectOnly`/`toggle`/`selectRange`/`extendSelection`/`pruneSelection`/`selectionForActionOn`.
   **Warum `anchorId` UND `leadId`:** mit nur einem Anker kann eine Shift+Pfeil-Erweiterung nicht
   wieder *schrumpfen* — Shift+Runter, dann Shift+Hoch würde die Auswahl in die Gegenrichtung
   wachsen lassen statt den letzten Schritt zurückzunehmen. Das ist beim Implementieren
   aufgefallen, nicht im Grilling.
2. **`packages/core/src/format/fragments.ts`** (+17 Tests) — `parseFragments`/`serializeFragments`
   für mehrere Knoten in einer Zwischenablage-Operation. XML: Fragmente hintereinander, geparst
   über einen Wegwerf-Wurzelknoten. JSON: die Knoten werden zu Properties EINES Objekts, damit die
   Nutzlast gültiges JSON bleibt und gleichnamige Geschwister nach Konvention #4 wieder als Array
   zurückkommen. **Beim Testen gefunden:** `json-import` markiert auch einen Einzelschlüssel-Root
   als `synthetic`, wenn dessen Wert zu mehreren Knoten expandiert (`{"person": [{…},{…}]}`) — die
   Unwrap-Regel prüft deshalb `synthetic && children.length > 0`, nicht auf den Namen `$root`.
   Ebenfalls dabei aufgefallen und vermieden: ein Einzelknoten wird bewusst OHNE Wrapper
   serialisiert, sonst hätte ein bereits synthetischer Knoten als bare Array herausgeschrieben —
   eine Regression gegenüber dem bisherigen Einzelknoten-Kopieren.
3. **`packages/core/src/commands/bulk.ts`** (+18 Tests) — `createBulkRemove/Duplicate/Insert/Move`
   plus `topmostRows`. Alle liefern EIN Composite-Command (ein Undo-Schritt, wie replace-all).
   Zwei Fallen, die dort gelöst sind: (a) **Index-Verschiebung** — Entfernen/Duplizieren läuft in
   absteigender Index-Reihenfolge, sonst zeigt der zweite Index nach der ersten Mutation auf den
   falschen Knoten; (b) **`topmostRows`** verwirft Knoten, deren Vorfahre ebenfalls ausgewählt ist
   (sonst würde ein Kind zweimal entfernt — einmal einzeln, einmal im Unterbaum seines Elternteils).
   `createBulkMoveCommand` ist als „alle entfernen, dann alle am Ziel einfügen" formuliert statt
   als Kette einzelner Moves, weil einzelne Moves sich gegenseitig die erfassten Indizes
   ungültig machen; der Zielindex wird um die Entfernungen *oberhalb* korrigiert.
   Ein einzelner Quellknoten delegiert weiterhin an `planMove` — der lange bestehende,
   getestete Einzel-Drag-Pfad (inkl. No-op-Erkennung) bleibt damit unverändert.

**Verhalten (wie durchgegrillt):** Strg+Klick togglet, Shift+Klick spannt einen Bereich,
Shift+Pfeil hoch/runter erweitert bzw. schrumpft, Pfeil ohne Shift kollabiert auf einen Knoten.
Auswahl darf beliebig über Ebenen/Elternknoten hinweg gehen. Bulk-fähig sind Löschen, Duplizieren,
Kopieren und Drag&Drop; Umbenennen/Wert ändern/Kind bzw. Geschwister anlegen sind bei >1 Auswahl
deaktiviert. Rechtsklick auf einen bereits markierten Knoten behält die Auswahl, auf einen anderen
kollabiert sie. Attribute-Panel zeigt „N Knoten ausgewählt". Alle markierten Zeilen bekommen
dieselbe bestehende `.tree-row--selected`-Optik — **kein CSS geändert**.

**Wie die Einzelauswahl geschützt wurde:** `selectedRow` (Typ `TreeRow | null`) bleibt bestehen
und ist jetzt genau dann gesetzt, wenn EIN Knoten ausgewählt ist (`soleSelectedId`). Dadurch
schalten sich alle Einzelknoten-Funktionen bei Mehrfachauswahl automatisch ab, statt dass jede
davon eine eigene Mehrfachauswahl-Geschichte bräuchte. Die 128 bestehenden App-Integrationstests
liefen nach dem Umbau unverändert durch — das war die eigentliche Absicherung.

**Bewusste Vereinfachungen / offene Punkte:**
- Ein exakter No-op-Bulk-Move (einen Block auf sich selbst fallen lassen) wird nicht erkannt und
  erzeugt einen wirkungslosen Undo-Schritt. Bei einem einzelnen Knoten greift weiterhin die
  bestehende No-op-Erkennung.
- Nach einem Neuladen (`performReload`) überlebt nur die eine wiederaufgelöste Auswahl, keine
  Mehrfachauswahl — die Wiederauflösung läuft über Pfad-Segmente eines einzelnen Knotens.
- Ctrl+Klick auf einen Knoten mit Kindern klappt ihn bewusst NICHT auf/zu (sonst würde sich die
  Liste unter dem Cursor umsortieren, während man mehrere Zeilen anklickt).
- `pruneSelection` läuft in einem Effekt auf `rows` und verwirft unsichtbar gewordene Knoten
  (zugeklappt, weggefiltert, gelöscht).

**Verifikation:** `npm test` Core 172/172 (35 neu), Editor 223/223 (32 neu, davon 12
App-Integrationstests für Mehrfachauswahl), `tsc --noEmit` beide Pakete sauber, `cargo check`
sauber, `npm run dev` im Wurzelverzeichnis gestartet und fehlerfrei gelaufen.

## Nachtrag 2026-07-25 — „Speichern unter" ergänzt

Erste von drei vom PO angestoßenen Ideen (Speichern unter, XML↔JSON-Konvertierung,
Mehrfachselektion — die anderen beiden brauchen noch Design-Entscheidungen, siehe Rückfrage
an den PO). `saveFileAs` existierte im `document-store` bereits (nur für unbenannte Dokumente
genutzt), jetzt auch über einen expliziten Menüpunkt erreichbar.

- **`promptSaveAs(doc)`** neu in `App.tsx` — zeigt IMMER den OS-Speichern-Dialog (vorbelegt mit
  dem aktuellen Pfad bei bereits benannten Dokumenten). `saveDoc`s bisheriger inline
  Untitled-Zweig ruft jetzt nur noch diese Funktion auf statt sie zu duplizieren.
- **`handleSaveAs()`** neu — Menü „Datei" → „Speichern unter…" und `Strg+Shift+S`.
- `shortcuts.ts`: `Strg+S` prüfte `shiftKey` bisher gar nicht (Strg+Shift+S löste vorher
  ebenfalls "save" aus); jetzt eigene `"saveAs"`-Action.
- `npm test` (editor): 190/190 (1 neu), `tsc --noEmit` sauber.

## Nachtrag 2026-07-25 — Klassische Menüleiste (Vorschlag B der UI-Skizze) umgesetzt

Auf PO-Wunsch zunächst 3 UI-Vorschläge für Titelleiste/Menü als Artifact skizziert (nichts
Code-seitiges), danach "setze b um": die bisherige einzeilige Icon-Toolbar (13 Icons in
`app-titlebar__actions`) ist einer echten Menüleiste (Datei/Bearbeiten/Ansicht/Extras/Hilfe)
plus einer schlanken 8-Icon-Toolbar gewichen — Idee: seltene Aktionen ins Menü, häufige bleiben
als Icon sichtbar. Reine UI-Umstrukturierung, keine neue Fachlogik.

- **Neu:** `apps/editor/src/ui/MenuBar.tsx` — Menüleisten-Komponente, teilt sich die
  Dropdown-Optik (`context-menu__entry`/`__separator`) mit dem bestehenden Rechtsklick-
  Kontextmenü (`ContextMenu.tsx`); bewusst ohne Pfeiltasten-Navigation im Dropdown, um keine
  zum Kontextmenü inkonsistente Tastaturbedienung einzuführen (nur Klick/Escape/Klick-
  außerhalb schließen, wie beim Kontextmenü auch).
- **Menüleiste** (oben, immer sichtbar): Datei (Neu/Öffnen/Zuletzt geöffnet/Speichern),
  Bearbeiten (Rückgängig/Wiederholen — **neu, gab es als Button bisher gar nicht** — Kind/
  Geschwister hinzufügen, Duplizieren, Löschen, alle 3 Pfad-kopieren-Varianten, Knoten
  kopieren/Einfügen — Einfügen war bislang nur per Tastenkürzel/Kontextmenü erreichbar),
  Ansicht (Suchen), Extras (Einstellungen, Logdatei öffnen), Hilfe (Über Jaxel).
- **Kompakte Toolbar** (zweite Zeile): Neu/Öffnen/Speichern, Rückgängig/Wiederholen, Suchen,
  Einstellungen — alles andere (Kind hinzufügen, Duplizieren, Löschen, alle Pfad-kopieren-
  Icons, Über Jaxel) ist aus der Toolbar raus und nur noch über Menü/Kontextmenü/Tastenkürzel
  erreichbar.
- **`handleUndo`/`handleRedo`** neu in `App.tsx` (`activeDoc?.commandBus.undo()/redo()`),
  ersetzen die bisher inline im Keydown-Handler stehenden Aufrufe — jetzt eine Stelle für
  Toolbar-Button, Menüpunkt UND Tastenkürzel. `commandBus.canUndo()/canRedo()` steuern die
  Disabled-States (Bus existierte schon, wurde bisher nirgends abgefragt).
  Ebenso `handleOpenLog()` neu (vorher nur inline in der `AboutDialog`-Prop) — jetzt von
  Über-Dialog UND Extras-Menü genutzt.
- **`isRoot`** (`!selectedRow || !findSiblingSlot(selectedRow)`) ist jetzt eine einzige
  Komponenten-Variable statt an drei Stellen wortgleich inline dupliziert (Kontextmenü,
  Bearbeiten-Menü, vorher auch die alten Toolbar-Buttons).
- **Bewusst NICHT umgesetzt:** "Speichern unter" als eigener Menüpunkt (es gibt keine
  Fachlogik dafür jenseits des bereits bestehenden automatischen Save-Dialogs bei unbenannten
  Dokumenten — hätte neue Funktionalität statt nur eines neuen Einstiegspunkts bedeutet).
  Kein verschachteltes Untermenü für "Zuletzt geöffnet" — die Pfade stehen flach im
  Datei-Menü unter einer Abschnitts-Überschrift, spart eine Flyout-Komponente.
  Keine Pfeiltasten-Navigation innerhalb der Dropdowns (siehe oben).
- **Tests:** 9 Stellen in `App.test.tsx` mussten von direktem Toolbar-Button-Klick auf
  "Menü öffnen → Menüpunkt klicken" umgestellt werden (`clickMenuItem`-Helfer neu); betraf
  nur Aktionen, die aus der Toolbar entfernt wurden (Kind hinzufügen, Löschen, Pfad kopieren,
  Über Jaxel) — Suchen/Einstellungen/Neu/Öffnen/Speichern blieben Toolbar-Buttons und damit
  unverändert testbar.
- `npm test` (core 137/137, editor 189/189) und `tsc --noEmit` (beide Pakete) grün;
  `npm run dev` im Wurzelverzeichnis gestartet und lief fehlerfrei (Session-Restore griff),
  optische Prüfung durch den PO direkt im Anschluss.

## Nachtrag 2026-07-25 — Architektur-Review Runde 6: erstmals der Rust-Code (src-tauri)

Alle bisherigen fünf Runden liefen ausschließlich gegen TypeScript/React; diesmal auf
PO-Wunsch erstmals `apps/editor/src-tauri/src/` (lib.rs, io.rs, main.rs — zusammen ~310
Zeilen, der komplette Rust-Code des Projekts) durchgesehen. Reine Qualitätsarbeit ohne
beabsichtigte Verhaltensänderung, kein CHANGELOG-Eintrag. Deutlich weniger Substanz als auf
der TS-Seite (passend zur Größe) — zwei Funde umgesetzt:

1. **`log_io_error(command, path, error)`** in `lib.rs` — `read_text_file`/`write_text_file`/
   `stat_file` wiederholten dieselbe `map_err`-Closure (Log + `InvokeError::from`) dreifach
   wortgleich, nur der Kommando-Name im Log-String unterschied sich. Die fünf `map_err`-Stellen
   in `open_decoded_file`/`open_log` bewusst NICHT mit reingezogen — andere Nachricht je
   Stelle (Base64 ungültig, Temp-Datei, Öffnen fehlgeschlagen), ein gemeinsamer Helfer bräuchte
   einen Format-String-Parameter und würde eher verkomplizieren als vereinfachen.
2. **10 neue Tests** (`#[cfg(test)] mod tests` in `io.rs`, Standard-Toolchain, keine neue
   Dependency) für `detect_encoding`/`sniff_xml_declared_encoding` — bislang **kein einziger**
   Rust-Test im ganzen Projekt, obwohl diese Funktion echte Verzweigungslogik mit Randfällen
   enthält (BOM- vs. Deklarations-Vorrang, Anführungszeichen-Matching, ISO-8859-1→
   windows-1252-Alias, Scan-Fenster von 200 Bytes). Deckt beide BOM-Varianten, einfache/doppelte
   Anführungszeichen, alle Fallback-Fälle (kein `encoding=`, unquoted Wert, unbekanntes Label,
   Deklaration außerhalb des 200-Byte-Fensters) sowie den Vorrang eines BOM vor einer
   widersprüchlichen Deklaration ab.
- **Geprüft, kein Fund:** `io::FileStat`/`lib.rs::FileStatResult` sehen wie Duplikate aus, sind
  aber eine bewusste Trennung (`io.rs` bleibt frei von `serde`/Tauri-Typen, unabhängig
  testbar) — nicht zusammengelegt.
- `cargo test`: 10/10 grün. `cargo check`: sauber.

## Nachtrag 2026-07-25 — Architektur-Review Runde 5: acht Deepening-Kandidaten umgesetzt

Fünfter Durchlauf von `/improve-codebase-architecture`, diesmal mit PO-Vorgabe "mehr Treffer,
Fokus Strong" — der Report fand 9 Kandidaten (3 Strong, 5 Worth exploring, 1 Speculative), der
PO bat darum, alle Strong- und Worth-exploring-Kandidaten ohne weitere Rückfrage umzusetzen
("ich kann gerade keine Entscheidungen treffen"). Reine Qualitätsarbeit ohne beabsichtigte
Verhaltensänderung, kein CHANGELOG-Eintrag. **Annahme:** da keine Grilling-Runde stattfand,
wurden alle Designentscheidungen eigenständig getroffen (dokumentiert je Punkt unten); jeder
Schritt wurde durch die volle Testsuite (inkl. der 128 App.tsx-Integrationstests) abgesichert.

**Strong:**
1. **UI-Checks auf `findSiblingSlot` vereinheitlicht** (`App.tsx`: Kontextmenü `isRoot`, Toolbar
   Duplizieren/Löschen). Alle drei nutzten `selectedRow.ancestors.length === 0` statt der
   kanonischen, bereits getesteten `findSiblingSlot` — deckten den defensiven Stale-Row-Fall
   nicht ab (ein Button hätte klickbar bleiben können, ohne dass die Aktion etwas bewirkt).
2. **`resolveShortcut` in neuer Datei `apps/editor/src/shortcuts.ts`.** Die ~90-Zeilen-
   Entscheidungstabelle im `onKeyDown`-Handler (Ctrl+S bis zur Plus-Familie, 15 Zweige) ist
   jetzt eine reine Funktion `(event, context) => ShortcutAction`, headless mit 14 Tests
   abgesichert (inkl. dem QWERTZ/NumpadAdd-Sonderfall). Bewusst NICHT einbezogen: Ctrl+F
   (feuert abweichend auch in Textfeldern, docs/entscheidungen.md 2026-07-21) sowie Ctrl+O/N
   (feuern ohne aktives Dokument) — beide haben andere Vorbedingungen als der Rest und blieben
   daher im `useEffect`.
3. **`tree/dnd.ts`** (`positionFromRatio`, `computeDropAllowed`). `TreeView.tsx`s handgerollte
   `isInSubtree`-Tiefensuche entfällt zugunsten von `findAncestorChain` aus Core (identische
   Traversierung, vorher zweimal im Repo implementiert). Die komplette Drop-Zulässigkeit ist
   jetzt mit reinen `DocNode`/`TreeRow`-Fixtures testbar (7 neue Tests) statt nur über simulierte
   DragEvents.

**Worth exploring:**
4. **`tree/scroll-math.ts`** (`computeAnchoredScrollTop`, `computeRevealScrollTop`) — die Pixel-
   Arithmetik aus zwei `useLayoutEffect`/`useEffect`-Callbacks in `TreeView.tsx`, jetzt mit
   5 Tests für die Grenzfälle (Zeile bereits sichtbar, ober-/unterhalb des Viewports).
5. **`focusInsertedNode(nodeId, expandParentId?)`** in `App.tsx` — löst das viermal (plus
   `handleDuplicate` als fünfte, beim Umsetzen passend gefundene Stelle) wiederholte
   "aufklappen + selektieren + reveal"-Nachbereitungsmuster nach Insert/Move ab.
6. **`wrapIndex(index, offset, length)`** lokal in `SearchPanel.tsx` — ersetzt die zweifach
   duplizierte Modulo-Vorzeichenkorrektur in `moveCursor`/`goToOffset`.
7. **`resolveSearchRoot(documentRoot, subtreeOnly)`** lokal in `App.tsx` — die "Unterbaum-Suche
   folgt der aktuellen Selektion, sonst der sichtbaren Wurzel"-Regel (docs/entscheidungen.md
   2026-07-18 #2) war in `handleSearch` und `handleReplaceAllInternal` unabhängig kodiert.
8. **`pathSegmentsOf(root, node)`** in `packages/core/src/format/path.ts` — kapselt
   `getPathSegments(node, findAncestorChain(root, node) ?? [])`, bisher unabhängig in
   `App.tsx::performReload` und `document-store.ts::remapTab` für dasselbe Reload-Feature
   dupliziert. 3 neue Tests.
- Kandidat 9 (Speculative, Change-Marker-Priorität inline im JSX) sowie die weiterhin
  zurückgestellte `basename()`/`dirname()`-Duplikation wurden NICHT umgesetzt (PO-Vorgabe
  betraf nur Strong + Worth exploring).
- 137 Core-Tests (3 neue: pathSegmentsOf), 189 Editor-Tests (26 neue: shortcuts 14, dnd 7,
  scroll-math 5), Typecheck beider Pakete und `cargo check` sauber.

## Nachtrag 2026-07-24 — Architektur-Review Runde 4: vier Deepening-Kandidaten umgesetzt

Vierter Durchlauf von `/improve-codebase-architecture` (Report: HTML-Datei im OS-Temp-Ordner,
nicht Teil des Repos). Reine Qualitätsarbeit ohne beabsichtigte Verhaltensänderung, kein
CHANGELOG-Eintrag. Alle vier Kandidaten aus dem Report umgesetzt (Kandidat 5, `TreeView`-Edit-
Callback-Zusammenführung, als "Speculative" eingestuft und nicht ausgewählt):

1. **`planInsertRelativeToRow` in `packages/core/src/commands/sibling-slot.ts`.**
   `handleAddSibling` prüfte den Wurzelfall bisher per Identitätsvergleich
   (`selectedRow.node === root`), `handlePasteNode` per strukturellem Check
   (`!findSiblingSlot(...)`) — zwei verschiedene Ausdrücke derselben Regel, exakt das Muster,
   das schon einmal den byteRangeChain-Bug verursacht hat (siehe "Save-Epoche"-Eintrag).
   `planInsertRelativeToRow` vereinheitlicht auf den strukturellen Check
   (`row.ancestors.length === 0`) und liefert eine Kind-Einfügung am sichtbaren Wurzelknoten,
   sonst eine Geschwister-Einfügung über `findSiblingSlot`; `null` nur noch im echten,
   defensiven Stale-Row-Fall (Knoten nicht mehr unter seinem Parent auffindbar). **Bewusste
   Verhaltensänderung in diesem seltenen Randfall:** `handlePasteNode` fiel dort vorher still
   auf eine Kind-Einfügung zurück, macht jetzt (wie `handleAddSibling` es schon immer tat)
   gar nichts — Grilling-Entscheidung, da der Randfall rein defensiv ist und beide Aufrufer
   jetzt exakt dieselbe Regel teilen sollen statt zwei leicht verschiedene. 4 neue Tests
   (`plan-insert.test.ts`).
2. **`keyboard-nav.ts` in `apps/editor/src/tree/`.** `moveSelection`/`handleArrowRight`/
   `handleArrowLeft` in `App.tsx` waren reine Arithmetik über `rows`/`expanded`, aber nur über
   den vollen Keydown-Handler + gemountete App testbar. Jetzt `nextSelectedRow(rows,
   selectedNodeId, delta)` sowie `planArrowRight`/`planArrowLeft(row, expanded)`, die einen
   beschreibenden Intent (`{type: "expand"|"select"|"collapse"|"none", nodeId}`) statt fertiger
   State-Werte liefern (analog zu `planMove`) — `App.tsx` wendet den Intent nur noch über ein
   neues `applyArrowIntent` an. 9 neue Tests (`keyboard-nav.test.ts`).
3. **`createDocumentCore` + `makeFullViewTab` in `document-store.ts`.** `openFile`/
   `newDocument`/`reloadFile` bauten den Kern von `OpenDocumentState` (document, commandBus,
   sourceText, encoding, isDirty, changeBaseline, lastKnownMtimeMs/Size — inkl.
   `createDocument`+`attachDocument`+`captureChangeBaseline`) sowie das Tab-Literal jeweils von
   Hand nach, obwohl `reloadFile` nur einen Teil patcht statt ein komplett neues Objekt zu
   bauen. `createDocumentCore` deckt bewusst NUR die acht wirklich überall identischen Felder
   ab; Identitätsfelder (`filePath`/`format`/`isUntitled`) bleiben bei den drei Aufrufern, die
   sie unterschiedlich handhaben (`reloadFile` behält seine bestehenden bei, statt sie
   entgegenzunehmen und zurückzuschreiben).
4. **`toErrorMessage` in neuer Datei `apps/editor/src/errors.ts`.** 11 identische Stellen
   (`err instanceof Error ? err.message : String(err)`, 9× `App.tsx`, 2× `SearchPanel.tsx`)
   auf eine Funktion zusammengezogen. Bewusst NICHT neben `logging.ts`s `describeError`
   platziert — dieselbe Grundfrage (unknown → Text), aber anderer Zweck (Stacktrace fürs
   Log-Backend vs. reine Message für Toasts) und andere Konsumenten. 2 neue Tests.
- 134 Core-Tests (4 neue), 163 Editor-Tests (11 neue), Typecheck beider Pakete und
  `cargo check` sauber.

## Nachtrag 2026-07-24 — Architektur-Review Runde 3: zwei weitere Deepening-Kandidaten umgesetzt

Dritter Durchlauf von `/improve-codebase-architecture`. Reine Qualitätsarbeit ohne
Verhaltensänderung, kein CHANGELOG-Eintrag. Zwei von vier Kandidaten aus dem Report
umgesetzt (Kandidat 3, Rust-Fehlerkonvention, und Kandidat 4, `basename()`/`dirname()`,
zurückgestellt — PO-Entscheidung):

1. **`findSiblingSlot` in `packages/core/src/commands/sibling-slot.ts`.** `handleAddSibling`,
   `handleDelete`, `handleDuplicate` und der Geschwister-Einfüge-Zweig von `handlePasteNode`
   wiederholten dieselbe Geschwister-Positions-Arithmetik unabhängig — mit bereits sichtbarem
   Copy-Drift (unterschiedliche Guards: `ancestors.length === 0` vs. `node === root`). Jetzt
   eine gemeinsame, headless getestete `findSiblingSlot(row)` (3 neue Tests); alle vier Stellen
   in `App.tsx` rufen nur noch auf.
2. **`parseDocument`/`serializeDocument` in `packages/core/src/format/document.ts`.** Die
   `format === "xml" ? … : …`-Weiche war an ~6 Stellen dupliziert (`document-store.ts`:
   `openFile`/`newDocument`/`reloadFile`; `App.tsx`: `handlePasteNode`/`handleCopyNode`) — dabei
   verwarf `handlePasteNode`s Kopie sogar still die `xmlDeclaration`. Jetzt ein Funktionspaar,
   das die Weiche einmal kapselt (4 neue Tests). `document-store.ts`s `serializeForSave` bleibt
   bewusst separat — sie braucht die minimal-invasive Variante mit `source`-Parameter, eine
   andere Form als das generische Serialisieren fürs Clipboard.
- 282 Tests grün (130 Core + 152 Editor, 7 davon neu), Typecheck beider Pakete und
  `cargo check` sauber.

## Nachtrag 2026-07-24 — Architektur-Review Runde 2: vier Deepening-Kandidaten umgesetzt

Zweiter Durchlauf von `/improve-codebase-architecture` direkt nach dem Save-Epoche-Fix (Bereich
bewusst ausgeklammert). Reine Qualitätsarbeit ohne Verhaltensänderung — kein CHANGELOG-Eintrag,
da nichts Nutzersichtbares betroffen ist. Alle vier Kandidaten aus dem Report umgesetzt:

1. **`persistSaved`/`attachDocument` in `document-store.ts`.** `saveFile`/`saveFileAs`
   wiederholten die Reihenfolge serialize → schreiben → byteRange auffrischen → markSaved →
   Baseline unabhängig (~25 Zeilen je) — genau an dieser Stelle waren bereits zwei kritische
   Bugs entstanden (siehe die beiden vorigen Nachträge). Jetzt ein gemeinsamer
   `persistSaved(target, writePath)`, der die Reihenfolge strukturell erzwingt. Separat:
   `openFile`/`newDocument`/`reloadFile` teilen sich jetzt `attachDocument(doc)` für die
   CommandBus-Bootstrap-Sequenz (Erzeugen, Subscriben, Revision/Dirty-Sync).
2. **`planMove` in `packages/core/src/commands/move-node.ts`.** Die Drop-Position-zu-Index-
   Arithmetik (inkl. der dokumentierten -1-Korrektur beim Verschieben innerhalb desselben
   Parents) saß bisher nur in `App.tsx::handleMoveNode`, ungetestet — derselbe
   Invariante-#3-Verstoß wie das bereits behobene `replaceAll`. Jetzt eine reine
   `planMove(source, target, position): MovePlan | null`, headless getestet
   (`plan-move.test.ts`, 8 Tests); `handleMoveNode` ruft nur noch auf.
3. **`walkTree` in `apps/editor/src/tree/walk.ts`.** `flattenTree`, `flattenFiltered` und
   `buildFilterKeepSet` implementierten dieselbe `[...ancestors, node]`-Traversierung
   unabhängig. Ein gemeinsamer `walkTree(root, visit)` (Rückgabe `false` stoppt die Rekursion
   in dem Zweig) deckt alle drei ab; `findAncestorChain`/`findNodeById`/`computeChanges` etc.
   wurden bewusst NICHT mit hineingezogen — ihre Traversierungs-Form unterscheidet sich
   genug (Suche mit Früh-Ausstieg bzw. Baseline-Vergleich inline), dass eine Vereinheitlichung
   nur verschoben, nicht konzentriert hätte (Deletion-Test negativ). Neuer `walk.test.ts`.
4. **`serializeNode`/`serializeNodeMinimal` zusammengeführt** (`packages/core/src/format/
   xml-export.ts): ein Renderer mit optionalem `byteSource`-Kurzschluss statt zweier
   Fast-Klone.
- Fünfter Kandidat aus dem Report (Fokus-Fallback-Vereinheitlichung) bewusst NICHT umgesetzt —
  als "Speculative" eingestuft (zwei verschiedene Datenbasen, ID vs. Pfad-Segment).
- 275 Tests grün (123 Core + 152 Editor, inkl. 11 neuer Tests), Typecheck beider Pakete und
  `cargo check` sauber.

## Nachtrag 2026-07-24 — byteRange-Invalidierung zentralisiert (Save-Epoche), "Alle ersetzen" nach Core verschoben

- **Symptom (PO-Meldung, unmittelbar nach dem vorigen Byte-Offset-Fix):** Feld ändern,
  speichern, Strg+Z (Undo), erneut speichern → Ergebnis war weiterhin der geänderte statt des
  ursprünglichen Werts (teils sogar ungültige XML). Betraf nur XML.
- **Ursache:** Jede der 7 Mutations-Commands (rename, set-value, set-attribute, insert-node,
  remove-node, move-node, rename-attribute) erfasste die alte `byteRange` beim Erstellen und
  stellte sie beim Undo blind wieder her — ohne zu wissen, ob zwischenzeitlich gespeichert
  wurde. Nach einem Speichern ändert sich `sourceText` (siehe letzter Fix); eine vor dem
  Speichern erfasste `byteRange` ist danach nicht mehr gültig. Reproduziert mit einem
  Wegwerf-Testfall vor dem Fix (siehe Architektur-Review, Kandidat 1).
- **Fix — Grilling-Ergebnis, siehe `docs/entscheidungen.md` 2026-07-24 "Save-Epoche":**
  `Command` bekommt ein Pflichtfeld `byteRangeChain: DocNode[]`; die 7 Fabriken deklarieren
  nur noch, welche Kette betroffen ist, und rufen `captureByteRanges`/`clearByteRanges`/
  `restoreByteRanges` nicht mehr selbst auf. `CommandBus` übernimmt das zentral: eine private
  `saveEpoch` (erhöht in `markSaved()`, neben `savedDepth`) plus eine `WeakMap<Command,
  {epoch, ranges}>` für den Erfassungs-Schnappschuss. Beim Undo wird die Kette IMMER zuerst
  gelöscht (die vor dem Undo gültige `byteRange` gehörte zum alten Wert, nicht zum
  wiederhergestellten) und nur dann neu gesetzt, wenn die Epoche seit der Erfassung
  unverändert ist. Coalescing (Live-Tippen) übernimmt beim Verschmelzen den bereits
  vorhandenen Schnappschuss statt neu zu erfassen. `createCompositeCommand` bildet sein
  `byteRangeChain` automatisch als Vereinigung aller Sub-Commands.
- **Zweiter Umbau im selben Arbeitspaket:** die Undo-Choreographie von "Alle ersetzen" saß
  bisher in `App.tsx` (Invariante #3 "React-frei/headless testbar" verletzt, in der
  `packages/core`-Testsuite nicht erreichbar). Neue reine Funktion `planReplacements`
  (`search.ts`) berechnet Vorher/Nachher-Paare ohne zu mutieren; `createReplaceAllCommand`
  (`commands/replace-all.ts`) baut daraus die Sub-Commands und bündelt sie. Die alte
  mutierende `replaceAll()` entfällt. `App.tsx` schrumpft auf den reinen Aufruf.
- Gefunden und durchgeführt via `/improve-codebase-architecture` + `/grilling` (siehe
  `docs/entscheidungen.md`); vor der Umsetzung mit einem Wegwerf-Repro-Test bestätigt.
- Neue Tests: `command-bus.test.ts` ("byteRange-Lebenszyklus", inkl. Save-Epoche und
  Coalescing-Vererbung), `replace-all.test.ts`, `mutation-commands.test.ts` migriert (testet
  nur noch die reine Mutation, byteRange-Zusicherungen sind zum `CommandBus` gewandert),
  `byte-range-sync.test.ts` um den End-zu-Ende-Fall "edit → save → undo → save" ergänzt, sowie
  ein entsprechender Ende-zu-Ende-Test in `App.test.tsx` über echte Speichervorgänge.
  264 Tests insgesamt grün, Typecheck (beide Pakete) und `cargo check` sauber.

## Nachtrag 2026-07-24 — Zweites Speichern konnte die XML zerstören (kritischer Fix)

- **Symptom (PO-Meldung, Kollege):** Feld A ändern und speichern — Datei noch in Ordnung. Danach
  Element B (woanders im Dokument) ändern und erneut speichern — XML kaputt.
- **Ursache** (`apps/editor/src/state/document-store.ts`, `saveFile`/`saveFileAs`): Nach jedem
  Speichern wurde `sourceText` (die Referenz-Bytes für `serializeXmlMinimal`) auf den frisch
  geschriebenen Text gesetzt — aber die `byteRange`-Offsets unveränderter Knoten wurden dabei
  NICHT aktualisiert; sie zeigten weiterhin auf Positionen in der ursprünglich geladenen Datei.
  Verschob die erste Änderung die Bytelänge irgendwo davor (praktisch immer der Fall), zeigten
  diese Offsets beim nächsten Speichern auf falsche Bytes im neuen `sourceText` → kaputte Ausgabe.
  Ein erneutes `parseXml()` passierte bisher nur beim Öffnen einer Datei, nie nach dem Speichern.
- **Fix:** Neue Funktion `syncByteRangesAfterSave` (`packages/core/src/commands/byte-range.ts`,
  exportiert über `index.ts`) parst den frisch geschriebenen Text erneut und überträgt dessen
  `byteRange`-Werte positionsweise auf den BESTEHENDEN Baum (gleiche Knotenobjekte, gleiche `id`s
  — nur das `byteRange`-Feld wird aufgefrischt). Das ist sicher, weil der neu geparste Baum
  strukturell zwingend identisch zum bestehenden ist (er ist ja dessen eigene Serialisierung).
  Undo/Redo-Historie bleibt dadurch über Speichervorgänge hinweg gültig (Knotenidentität bleibt
  erhalten). `document-store.ts` ruft das nach jedem erfolgreichen Speichern auf (nur bei XML —
  JSON hat kein minimal-invasives Speichern).
- **Nur XML betroffen:** `serializeJson` baut immer komplett aus dem Modell neu, kennt kein
  `byteRange` — der Bug existierte für JSON-Dokumente nicht.
- Neue Tests: `packages/core/tests/byte-range-sync.test.ts` (Kernmechanismus, inkl. eines Tests,
  der den Bug ohne den Fix bewusst reproduziert) und ein Ende-zu-Ende-Regressionstest in
  `App.test.tsx` (zwei echte Speichervorgänge über verschiedene Felder hinweg, prüft, dass die
  zweite geschriebene Datei weiterhin gültiges XML ist). Beide Tests schlagen fehl, wenn der Fix
  entfernt wird (manuell verifiziert).
- Entscheidungslog: `docs/entscheidungen.md` 2026-07-24.

## Nachtrag 2026-07-22 — Baum kollabierte beim Tab-Wechsel (PO-Meldung nach AP16-Release)

- **Symptom:** Beim Wechsel auf einen anderen Tab und zurück war der Baum wieder komplett
  zugeklappt, statt genau so offen zu bleiben wie vor dem Wechsel.
- **Ursache** (`apps/editor/src/App.tsx`): Ein einziger globaler `expanded`-State wurde von
  einem `useEffect` bei JEDEM Wechsel der aktiven Tab-`key` bedingungslos auf „nur die Wurzel"
  zurückgesetzt — unabhängig davon, ob der Tab zum ersten Mal besucht wurde oder ob man nur
  zurückkehrte.
- **Fix:** `expanded` wird jetzt pro Tab gemerkt (`tabViewStateRef`, `Map<tabKey, Set<string>>`).
  Beim Verlassen eines Tabs wird sein aktueller `expanded`-Stand gesichert (via `activeTabKeyRef`,
  der sich merkt, zu welchem Tab der gerade aktive State gehört); beim Betreten wird der
  gesicherte Stand wiederhergestellt, falls vorhanden, sonst frisch mit nur der Wurzel
  aufgeklappt. Aufräumen beim Schließen eines Tabs (`closeTabAndForgetView`), damit die Map nicht
  unbegrenzt wächst.
- **Bewusst NICHT mitgezogen:** `selectedId` bleibt weiterhin bei jedem Tab-Wechsel zurückgesetzt
  (wie vorher) — ein erster Versuch, auch die Auswahl pro Tab zu merken, ließ einen bestehenden
  Test fehlschlagen (Attribute-Panel zeigt den Namen des wiederhergestellten selektierten Knotens
  zusätzlich zum Baum, was eine lose `getAllByText(...)`-Zählung in einem Fokus-Ansicht-Test
  verfälschte) und war ohnehin nicht Teil der PO-Meldung — bewusst rausgelassen, um chirurgisch
  am gemeldeten Problem zu bleiben.
- Neuer Regressionstest in `App.test.tsx`: Tab wechseln und zurückkehren behält den
  Auf-/Zuklapp-Zustand bei.

## AP16 — Ungespeicherte Änderungen sichtbar machen (abgeschlossen 2026-07-22; Grilling:
`docs/entscheidungen.md` 2026-07-22)

Vorgeschichte: der PO wollte primär eine Tab-Kennzeichnung bei ungespeicherten Änderungen,
sekundär (optional, default aus) eine Baum-Kennzeichnung geänderter/neuer/gelöschter Knoten.
Vor der Umsetzung lief eine ausführliche Grilling-Session (Entscheidungen siehe
`docs/entscheidungen.md`); während der Session kam der kritische XML-Deklaration-Fix (Eintrag
direkt darunter) dazwischen und wurde vorgezogen, danach ging die Grilling-Session normal weiter.

**Primär — Tab-Punkt:**
- `CommandBus` (`packages/core/src/commands/command-bus.ts`) bekam eine echte Speicher-Baseline:
  `markSaved()` merkt sich die Undo-Stack-Tiefe, `isDirty()` vergleicht die aktuelle Tiefe damit.
  Ersetzt das bisherige reine „wurde je editiert"-Flag — Undo bis exakt zum Speicherpunkt macht
  ein Dokument jetzt wieder sauber.
- `document-store.ts`: `markDirty` → `syncDirty`, leitet `isDirty` bei jedem Command aus
  `commandBus.isDirty()` ab statt es hart auf `true` zu setzen; `saveFile`/`saveFileAs` rufen
  `commandBus.markSaved()`.
- `TabBar.tsx` bekommt eine neue Pflicht-Prop `dirtyPaths: ReadonlySet<string>` (von `App.tsx`
  aus `docs` abgeleitet); ein dirty Tab zeigt einen Punkt statt `×`, Hover zeigt trotzdem `×`.

**Sekundär — Baum-Änderungsmarker (Settings „Baum", default aus):**
- Neues Modul `packages/core/src/changes/diff.ts`: `captureChangeBaseline(root)` snapshottet
  Name/Wert/Attribute/jsonType + Eltern-/Kind-Ids jedes Knotens; `computeChanges(root, baseline)`
  liefert `modified`/`added`/`containsChange`-Id-Sets sowie `tombstones` (ein Eintrag pro
  gelöschtem Teilbaum, verankert am vorherigen noch existierenden Geschwister — „Anker-
  Geschwister", siehe `CONTEXT.md`). Ab 500 Änderungen liefert es `truncated: true` mit leeren
  Sets statt teurer Buchhaltung.
- `document-store.ts` erfasst `changeBaseline` bei `openFile`/`newDocument`/`reloadFile` und
  erneuert sie bei `saveFile`/`saveFileAs` (gleiche Stellen wie `commandBus.markSaved()`).
- `apps/editor/src/tree/flatten.ts`: neue `DisplayRow`/`withTombstones()` — interleaved
  Tombstone-Zeilen in eine bereits geflattete `TreeRow[]`-Liste rein additiv fürs Rendering,
  OHNE die bestehende Auswahl-/Tastatur-/Drag&Drop-Logik in `App.tsx` anzufassen (die bleibt
  komplett auf `TreeRow[]`). Bewusste Architekturentscheidung wegen des Risikos, `App.tsx`s
  größte, am dichtesten getestete Datenstruktur für ein optionales Zusatzfeature umzubauen.
- `TreeView.tsx` bekommt eine optionale `changes`-Prop; Marker-Punkte (`.tree-row__change-marker`)
  und Tombstone-Zeilen (`.tree-row--tombstone`) sind rein additiv, nutzen bestehende
  Theme-Variablen (`--accent`, `--warn`, `--text-2` statt einer neuen Farbe je der 7 Themes).
- **Bekannte v1-Einschränkung** (siehe `docs/entscheidungen.md` Punkt 9): wird das letzte reale
  Kind eines zugeklappten Knotens gelöscht, verschwindet dessen Twisty und die Tombstones darunter
  sind nicht mehr erreichbar, außer der Knoten war beim Löschen bereits aufgeklappt.
- Neue Tests: `packages/core/tests/command-bus.test.ts` (Baseline/isDirty),
  `packages/core/tests/diff.test.ts` (12 Fälle: modified/added/tombstone-Anker/Teilbaum-
  Kollaps/Performance-Cap), `apps/editor/src/tree/flatten.test.ts` (`withTombstones`),
  `App.test.tsx` (Tab-Dirty-Punkt + Undo-Baseline, Baum-Änderungsmarker End-to-End). Insgesamt
  102 Core- und 146 Editor-Tests grün, `tsc --noEmit` sauber in beiden Paketen.
- **Live-Verifikation nicht möglich in dieser Sitzung**: `npm run dev` kompiliert und startet
  sauber (Rust-Build + Vite ok), aber das einzige sichtbare Jaxel-Fenster gehörte zu einer
  bereits laufenden, separaten Installation (`/usr/bin/jaxel`) mit einer echten, unfertigen
  Bearbeitung des Nutzers — ohne Klick-Automationswerkzeug (weiterhin kein xdotool/ydotool in
  dieser Umgebung, siehe frühere AP-Einträge) wurde bewusst nicht in dieses Fenster eingegriffen,
  um die laufende Arbeit nicht zu gefährden. Verifikation stützt sich auf die oben genannte
  Testabdeckung.
- Neu angelegt: `CONTEXT.md` (Domain-Glossar: Dirty, Baseline, Änderungsmarker, Tombstone,
  Anker-Geschwister) — erste Nutzung der `domain-modeling`-Disziplin in diesem Projekt.

## 🔥 Kritischer Fix 2026-07-22 — Minimal-invasives Speichern verlor die XML-Deklaration

- **Symptom (PO-Meldung):** Nach dem Speichern war die XML-Datei ungültig / Inhalt fehlte.
- **Ursache:** `serializeXmlMinimal` (`packages/core/src/format/xml-export.ts`) kannte das Feld
  `xmlDeclaration` gar nicht — anders als `serializeXml` (voll-Reserialisierung), das die
  `<?xml version="…" encoding="…"?>`-Prolog-Zeile korrekt voranstellt. Die beiden Aufrufstellen in
  `apps/editor/src/state/document-store.ts` (`saveFile`, `saveFileAs`) übergaben zudem gar kein
  `xmlDeclaration` an den Aufruf. Ergebnis: **jedes** Speichern einer XML-Datei über den
  minimal-invasiven Pfad (also praktisch jedes Speichern nach einer echten Bearbeitung) hat die
  Deklarationszeile stillschweigend entfernt. Bei explizit deklarierter Nicht-UTF-8-Kodierung
  (z. B. ISO-8859-1) führte das dazu, dass die gespeicherte Datei ohne Kodierungsangabe dastand,
  während die Bytes weiterhin in der ursprünglichen Kodierung geschrieben wurden (`write_text_file`
  bekommt `encoding` separat) — nachfolgende Parser, die mangels Deklaration UTF-8 annehmen,
  lesen Sonderzeichen dann falsch bzw. brechen ab.
- **Warum unbemerkt:** Keiner der bestehenden `serializeXmlMinimal`-Tests
  (`packages/core/tests/xml-roundtrip.test.ts`) verwendete eine Quelle mit `<?xml …?>`-Prolog —
  die Testabdeckung hatte hier eine Lücke.
- **Fix:** `serializeXmlMinimal` nimmt jetzt `xmlDeclaration?: string` entgegen und stellt sie
  wie `serializeXml` voran; beide Aufrufstellen in `document-store.ts` übergeben
  `target.document.xmlDeclaration`. Zwei neue Regressionstests decken sowohl den editierten als
  auch den komplett unveränderten Fall ab.
- **Bewusst nicht angefasst:** Kommentare/PIs/Whitespace zwischen Deklaration und Wurzelelement
  (XML-„Misc"-Produktion) werden weiterhin nicht reproduziert — das ist die bereits dokumentierte,
  bewusste Einschränkung des Best-Effort-Modells (`docs/entscheidungen.md` #1), kein Teil dieses
  Bugs.

## 🚦 Hier weitermachen (Stand 2026-07-19)

**Version 0.1.0 ist released, committet und nach `github.com/jojeji/jaxel` (privat) gepusht.**
Fünf neue Themes (Nordlicht, Tanne, Terrakotta, Kobalt, Kontrast) sind fertig, getestet und per
Headless-Screenshot der echten `styles.css` visuell geprüft (siehe Nachtrag unten) — noch nicht
committet. **Nächster Schritt: PO-Klick-Review am echten Fenster** — wie bei AP9/AP13/AP14 stand
in dieser Session kein Klick-Automationswerkzeug zur Verfügung (kein xdotool/ydotool/wtype/xte),
  daher sind Fehlermeldungs-Logging, die ErrorBoundary-Fehlerseite, die Breadcrumbs, die
Geschwister/Kind-Unterscheidung und die neuen Themes in der VOLLEN App-UI (Panels, Dialoge,
Suchpanel) nur per jsdom-Interaktionstest bzw. isoliertem Baumzeilen-Mockup abgesichert, nicht
in der echten Tauri-Oberfläche angesehen. Panic-Hook und Start-Log-Eintrag wurden dagegen real
  via `npm run dev` verifiziert (siehe AP15-Abschnitt), das war ohne Maus-Interaktion möglich.

## Nachtrag 2026-07-22 — Suchtreffer-Tabelle: Wert-Spalte zeigt Elementinhalt statt Namen

- **Fix** (`apps/editor/src/search/SearchPanel.tsx::matchLabel`): Bei Treffern mit `matchedIn ===
  "name"` gab die Wert-Spalte bisher den (bereits in der Pfad-Spalte sichtbaren) Elementnamen
  erneut aus, statt den eigentlichen Elementinhalt zu zeigen. Jetzt zeigt die Wert-Spalte für
  Name- und Wert-Treffer einheitlich `node.value` (bzw. `(N)` bei Elementen mit Kindern statt
  Textwert) — dasselbe Muster wie die Baumzeilen-Vorschau in `tree/TreeView.tsx`. Attribut-Treffer
  bleiben unverändert (`name="wert"`).
- Bestehender Test in `App.test.tsx` (Namespace-Präfixe in der Trefferliste) prüfte bisher explizit
  das alte Verhalten (Name doppelt) und wurde auf `(1)` angepasst (`ExchangedDocument` hat ein
  Kind `ram:ID`, keinen eigenen Textwert).

## Nachtrag 2026-07-21 — Baum: Scroll-Position bleibt beim Auf-/Zuklappen erhalten

- **Ursache** (`tree/TreeView.tsx`): Der virtualisierte Baum positioniert Zeilen absolut über
  `top: index * ROW_HEIGHT`, die Scrollhöhe folgt aus `rows.length`. Klappt man einen Knoten zu,
  schrumpft `rows` — lag `scrollTop` über der neuen, kürzeren Scrollhöhe, klemmt der Browser ihn
  automatisch auf das neue Maximum. Da React davon nichts wusste, driftete die angeklickte Zeile
  sichtbar von ihrer bisherigen Bildschirmposition weg ("springt runter") statt an Ort und Stelle
  zu bleiben — verwirrend, weil der Blickfokus verloren geht.
- **Fix 1 — Scroll-Anker beim Toggle**: Vor jedem Auf-/Zuklappen merkt sich ein Ref den Pixel-
  Offset der geklickten Zeile innerhalb des sichtbaren Bereichs. Ein `useLayoutEffect` (abhängig
  von `rows`) berechnet danach den neuen Index derselben Zeile und setzt `scrollTop` so, dass sie
  exakt an derselben Bildschirmposition stehen bleibt (mit Fallback auf `Math.max(0, …)`, falls der
  Browser mangels Restinhalt ohnehin nicht mehr scrollen kann — das ist kein Bug, sondern
  unvermeidbar, wenn nach dem Zuklappen schlicht nicht mehr genug Inhalt für die alte
  Scrollposition übrig ist).
- **Fix 2 — stale `revealNodeId` entschärft**: Der bestehende "zu Knoten X scrollen"-Effekt (u. a.
  für Suche, neue Geschwister/Kind-Knoten, Einfügen) hing an `[revealNodeId, rows, viewportHeight]`
  — nötig, damit er nach dem Setzen erneut prüft, sobald die Vorfahren des Ziels aufgeklappt sind
  (`rows` also aktualisiert). Nebenwirkung: er feuerte dadurch bei **jeder** späteren, unabhängigen
  `rows`-Änderung erneut (z. B. beim Zuklappen eines völlig anderen Astes) und riss die Ansicht dann
  zu einem längst erledigten, alten `revealNodeId` zurück. Ein Ref merkt sich jetzt, für welche
  `revealNodeId` das Scrollen bereits erledigt wurde, sodass spätere, unabhängige `rows`-Änderungen
  sie nicht erneut auslösen — ein echtes neues `revealNodeId` funktioniert unverändert (inkl. Retry,
  falls die Vorfahren im selben Renderdurchgang noch nicht aufgeklappt sind).
- **Verifikation**: 134/134 Editor-Tests weiterhin grün (jsdom kann echte Scroll-Pixel-Physik nicht
  simulieren, siehe `ResizeObserverStub`), daher zusätzlich real per Playwright gegen den laufenden
  Dev-Server nachgestellt: ~90-Zeilen-Baum mit Füllknoten vor/nach einem 20-Kinder-Knoten "Big",
  weit heruntergescrollt, Y-Position von "Big" vor/nach dem Zuklappen verglichen — vor dem Fix
  Sprung um mehrere hundert Pixel (u. a. durch die stale-`revealNodeId`-Interferenz aus vorherigen
  Baumbearbeitungen), nach beiden Fixes exakte Differenz 0 und Screenshot-Vergleich bestätigt
  unveränderte Nachbarzeilen.

## Nachtrag 2026-07-21 — Trefferliste als Tabelle: Namespace-Kürzung, adaptive Pfad-Kürzung, Kontextmenü

- **Anlass**: PO arbeitet mit einer ZUGFeRD/Cross-Industry-Invoice-XML (tief verschachtelt, viele
  `rsm:`/`ram:`-Namespace-Prefixe) — die bisherige Trefferliste (Pfad+Text nebeneinander in einer
  Flex-Zeile) skaliert dafür schlecht.
- **Tabellenlayout** (`search/SearchPanel.tsx`, `styles.css`): Die Trefferliste ist jetzt eine echte
  `<table>` mit zwei fest proportionierten Spalten (Pfad 58% / Treffer-Text 42%, `table-layout: fixed`)
  statt einer Flex-Zeile pro `<li>` — Pfade und Werte stehen dadurch sauber untereinander.
- **Namespace-Prefixe ausblenden** (`state/settings-store.ts`, `settings/SettingsDialog.tsx`): Neue
  globale Einstellung `searchShowNamespaces` (Default **aus**) im bestehenden "Suche"-Fieldset des
  Settings-Dialogs. Betrifft ausschließlich die Anzeige in der Trefferliste (Pfad-Spalte UND
  Treffer-Text bei Name-/Attribut-Treffern) — Suche/Matching selbst läuft weiterhin gegen den vollen
  Namen inkl. Prefix, Baum und Attribute-Panel bleiben unverändert.
- **Adaptive Pfad-Kürzung** (`packages/core/src/format/path.ts`: neue reine, headless-testbare
  Funktion `truncatePathLabels`): Die letzten 2 Pfadsegmente (Treffer + direkter Parent) bleiben immer
  vollständig; frühere Vorfahren-Segmente teilen sich das anhand der tatsächlichen Spaltenbreite
  berechnete Restbudget zu gleichen Zeichen-Anteilen und werden bei Bedarf mit „…" gekürzt (die
  Ellipse ersetzt dabei den sonst üblichen „."-Trenner; ein Segment, das ohnehin in sein Budget passt,
  bleibt unangetastet). Da die Pfad-Spalte eine Monospace-Schrift nutzt, genügt eine grobe
  Zeichenbreiten-Konstante (`MONO_CHAR_WIDTH_PX`) statt echter Canvas-/DOM-Textmessung — ein
  `ResizeObserver` auf dem Suchpanel selbst liefert die tatsächliche Breite (Fallback: „unbegrenzt",
  solange keine Messung vorliegt — u. a. in jsdom-Tests, die dadurch unverändert den vollen,
  ungekürzten Pfad sehen). **Bug gefangen und gefixt beim manuellen Test**: eine zu knapp bemessene
  Sicherheitsmarge ließ die CSS-`text-overflow:ellipsis`-Rückfalllogik der Zelle gelegentlich noch
  zusätzlich ins garantiert volle letzte Segment schneiden — Marge (`PATH_CELL_PADDING_PX`) und
  Zeichenbreiten-Schätzung wurden konservativer gesetzt, seither hält die Garantie in allen getesteten
  Breiten bis auf absichtlich pathologisch schmale Spalten (dort greift die CSS-Ellipse als letzter,
  bekannter Fallback).
- **Kontextmenü auf Suchtreffern** (`ui/ContextMenu.tsx` wiederverwendet): Rechtsklick auf eine
  Trefferzeile öffnet dasselbe 3-Varianten-Menü wie im Baum ("Vollständigen Pfad kopieren" /
  "Pfad kopieren" / "Pfad kopieren (statisch)"), operiert aber auf dem Treffer-Knoten statt der
  Baum-Auswahl. `App.tsx`s bisheriges `handleCopyPath` (nur für `selectedRow`) wurde dafür in ein
  knotenparametrisiertes `copyPath(node, kind)` umgezogen, `handleCopyPath` ist jetzt nur noch ein
  dünner Wrapper für den Baum-Fall. Rechtsklick selektiert den Treffer NICHT zusätzlich im Baum
  (bewusst: reine Kopier-Aktion, kein Navigations-Nebeneffekt).
- **Verifikation**: 85/85 Core-Tests (8 neue für `truncatePathLabels`), 132/132 Editor-Tests (2 neue:
  Kontextmenü-Kopieren auf Suchtreffern, Namespace-Umschalten via Settings), `tsc --noEmit` +
  `vite build` sauber. Zusätzlich real per Playwright gegen den laufenden Dev-Server geprüft: eine
  ZUGFeRD-artige 5-Ebenen-Kette (`rsm:SupplyChainTradeTransaction` → … → `ram:URIID`) im Baum
  aufgebaut, Trefferliste bei voller Breite UND in der schmal gezogenen rechten Sidebar
  gegengeprüft (dabei den oben genannten Truncation-Bug gefunden und behoben), Namespace-Umschalter
  und Kontextmenü mit allen 3 Kopier-Varianten bestätigt.

## Nachtrag 2026-07-21 — Tastaturnavigation in der Trefferliste, ziehbares und andockbares Suchpanel

- **Pfeiltasten-Navigation** (`search/SearchPanel.tsx`): Im Suchfeld bewegen Pfeil-hoch/-runter nur
  die Markierung innerhalb der bestehenden Trefferliste (mit Wraparound), ohne den Baum zu berühren
  — so kann man durchblättern, während man den Suchbegriff noch ändern könnte. Enter hat jetzt zwei
  Bedeutungen: hat sich der Suchbegriff seit der letzten Suche geändert (oder gibt es noch keine
  Treffer), startet Enter eine frische Suche und springt sofort zu Treffer 1 (wie bisher); ist der
  Suchbegriff unverändert, springt Enter zum aktuell markierten Treffer. Ein `searchedQuery`-State
  hält fest, für welchen Suchbegriff die aktuelle Trefferliste berechnet wurde, um diese beiden
  Fälle zu unterscheiden. Die bestehenden Weiter/Zurück-Buttons springen weiterhin sofort bei jedem
  Klick (unverändert) — nur die neue Tastatur-Interaktion im Suchfeld ist zweistufig.
- **Ziehbare Panel-Höhe** (`ui/ResizeHandle.tsx`, `search/SearchPanel.tsx`): Ein neuer, wiederverwend-
  barer `ResizeHandle` (Pointer-Events, `row`/`column`-Achse) sitzt als dünner Griff am oberen Rand
  des unten angedockten Suchpanels. Die feste `max-height: 190px` der Trefferliste ist einer
  flexiblen Höhe gewichen (`flex: 1 1 auto`), die Panel-Höhe selbst wird gezogen (140px..
  `Fensterhöhe − 200px`) und in `localStorage` gemerkt (`state/local-prefs.ts`,
  `getSearchPanelHeight`/`setSearchPanelHeight`).
- **Andockbar an den rechten Rand** (`panels/RightSidebar.tsx`, `App.tsx`): Ein neuer Dock-Umschalter
  am Suchpanel (Icon-Button) wechselt zwischen „unten“ (bisheriges Verhalten) und „rechts“. Rechts
  angedockt teilen sich Attribute-Panel und Suche eine neue `RightSidebar`-Komponente mit zwei Tabs;
  die Breite ist über einen zweiten `ResizeHandle` an der linken Kante ziehbar (220px..640px,
  ebenfalls persistiert). Die Tab-Leiste bleibt dauerhaft sichtbar, solange rechts angedockt ist —
  Esc/× im Suche-Tab wechselt nur zum Attribute-Tab zurück (Suchbegriff, Trefferliste, Cursor bleiben
  im Hintergrund erhalten), erst `Strg+F` schaltet aktiv wieder auf den Suche-Tab um. Im unten
  angedockten Modus ist das Schließverhalten unverändert (voller Unmount inkl. Filter-Reset).
- **Bewusste Vereinfachung**: Das Umschalten des Dock-*Seite* selbst (unten ↔ rechts) setzt die
  laufende Suchsitzung zurück (neue Komponentenposition im Render-Baum, kein Zustandstransfer) —
  nur der *Tab-Wechsel innerhalb* des Rechts-Docks erhält den Zustand. Das war explizit mit dem PO
  abgestimmt (Grilling-Runde) und nicht Teil des Auftrags, den laufenden Suchlauf über den
  Dock-Wechsel hinweg zu erhalten.
- **jsdom-Lücke geschlossen** (`test-setup.ts`): jsdom kennt weder `scrollIntoView` (Trefferliste
  scrollt bei Pfeiltasten-Navigation ins Sichtfeld) noch `PointerEvent` (Resize-Griffe) — beides per
  dünnem Polyfill/optionalem Aufruf abgefangen, betrifft nur die Testumgebung.
- **Verifikation**: 130/130 Editor-Tests (6 neue: Pfeiltasten+Enter, Suchbegriff-Wechsel, Höhen-Resize,
  Dock-Umschalter mit Tab-Zustandserhalt, Breiten-Resize, Esc im Rechts-Dock), 77/77 Core-Tests,
  `tsc --noEmit` und `vite build` in `apps/editor` sauber. Zusätzlich real gegen einen laufenden
  `npm run dev`-Server (Vite auf Port 1420, aus einer vorherigen Sitzung noch aktiv) mit Playwright
  durchgeklickt und per Screenshot geprüft (Neues Dokument → zwei Kindknoten → Suche → Pfeil-runter
  bewegt nur die Markierung → Enter springt → Höhe ziehen → rechts andocken → Tab-Wechsel erhält
  Suchzustand → Breite ziehen → Esc → zurück nach unten andocken) — keine neuen Konsolenfehler,
  Layout bricht bei keiner Fensterbreite in den Screenshots.

## Nachtrag 2026-07-21 — zuverlässiges Strg+F und schwebende Meldungen

- **Suchfokus** (`App.tsx`, `search/SearchPanel.tsx`): `Strg+F`/`Cmd+F` wird nun vor der generischen
  Textfeld-Ausnahme behandelt. Bei aktivem Dokument öffnet der Shortcut das Suchpanel und fokussiert
  immer das Suchfeld; bei bereits offener Suche bleibt der komplette lokale Suchzustand erhalten und
  der vorhandene Begriff wird vollständig markiert. Modale Dialoge behalten bewusst den Fokus, der
  Startscreen bleibt ohne Reaktion.
- **Layoutstabile Toasts** (`ui/Toast.tsx`, `styles.css`): Die bisherigen Fehler-/Statusbanner im
  Flex-Fluss wurden durch einen festen Stapel oben mittig ersetzt. Ein-/Ausblenden verändert daher
  weder Baum- noch Panel-Geometrie. Die Karten sind leicht transparent, verwenden ausschließlich
  vorhandene Theme-Variablen, respektieren `prefers-reduced-motion` und besitzen zugängliche
  Live-Regionen sowie einen zweisprachig beschrifteten `×`-Button.
- **Zeitverhalten**: Statusmeldungen schließen nach 4 Sekunden, Fehler nach 8 Sekunden. Hover oder
  Tastaturfokus pausiert exakt die verbleibende Zeit. Fehler und Status können gleichzeitig sichtbar sein, die
  neuere Meldung steht oben; identischer neuer Text erhält eine neue Ereignis-ID und startet seinen
  Timer erneut. Alte Timer können durch ID-Prüfung keine neuere Meldung schließen.
- **Bewusste Vereinfachungen/offen**: Kein globaler Notification-Service, keine Historie/Queue und
  keine konfigurierbare Position oder Dauer. Der Root-Dev-Modus wurde gestartet, sein GUI-Logstream
  war in dieser Sitzung jedoch nicht auswertbar; Transparenz, Hover und Position benötigen deshalb
  noch einen manuellen PO-Blick im echten Fenster. Der vollständige Vite-Produktionsbuild war sauber.
- **Verifikation**: 124/124 Editor-Tests (13 neue Suchfokus-/Toast-Tests), 77/77 Core-Tests,
  `tsc --noEmit` in beiden Workspaces und `npm run build --workspace=@jaxel/editor` sauber.

## Nachtrag 2026-07-21 — Reload-Dialog bei externen Änderungen

- **Ursache behoben** (`ui/ReloadDialog.tsx`): Der Klick, der das Tauri-Fenster reaktiviert,
  konnte nach der asynchronen `stat_file`-Antwort noch auf dem frisch eingeblendeten Overlay
  landen und wurde dort als „Meine Version behalten" ausgeführt. Das Reload-Overlay ignoriert
  Hintergrundklicks jetzt vollständig; andere Dialoge behalten ihr bisheriges Verhalten.
- **Explizite, sichere Tastaturentscheidung**: `Escape` entspricht „Meine Version behalten".
  Bei einem sauberen Dokument sind Fokus und Primärstil auf „Neu laden", bei einem dirty
  Dokument auf „Meine Version behalten". `Tab`/`Shift+Tab` bleiben zwischen den beiden Aktionen;
  nach dem Schließen wird der vorherige Fokus wiederhergestellt. Der Dialog besitzt nun außerdem
  native Dialog-Semantik (`role="dialog"`, `aria-modal`).
- **Asynchrone Fokusprüfung abgesichert** (`App.tsx`): Nach jeder `stat_file`-Antwort werden
  aktives Dokument und Dirty-Stand nochmals live geprüft; ältere parallele Prüfungen und Antworten
  für einen inzwischen gewechselten Tab werden verworfen. So kann eine zwischen Fokus und Antwort
  entstandene lokale Änderung niemals vom Auto-Reload überschrieben werden. Eine zweite Live-
  Bedingung läuft nach `read_text_file` unmittelbar vor dem Store-Austausch und schließt denselben
  Datenverlustfall auch für Änderungen während des eigentlichen Einlesens. Wird der Tab während
  des Einlesens gewechselt, wird der Abbruch dagegen still verworfen statt einen Dialog für das
  nun inaktive Dokument zu öffnen.
- **Keine gestapelten Dialoge**: Eine erkannte externe Änderung bleibt als einzelner Pending-Hinweis
  bestehen, solange Einstellungen, Neu-Dokument-, Schließen-, Über- oder Base64-Dialog offen sind,
  und wird erst danach angezeigt.
- **Änderungen gebündelt** (`state/document-store.ts`): „Meine Version behalten" liest beim Klick
  nochmals mtime+Größe und quittiert nur diese neuesten Beobachtungsmetadaten. Baum, `sourceText`,
  Dirty-Flag und CommandBus bleiben unverändert. Zwischenstände häufen sich daher nicht als
  Meldungen; Änderungen nach der Quittierung werden weiterhin erkannt. Wiederholte Klicks oder
  Escape-Ereignisse während dieser Prüfung werden synchron zusammengefasst.
- **Bewusste Vereinfachungen/offen**: Kein allgemeines Modal-Framework und keine Änderungen an
  anderen Dialogen. Lösch-/Verschiebe-Fälle externer Dateien bleiben wie zuvor außerhalb dieses
  Features. Der Aktivierungsklick selbst konnte mangels Mausautomation nicht automatisiert im
  echten Fenster ausgeführt werden; sein problematischer Backdrop-Pfad ist durch den neuen
  Interaktionstest abgedeckt.
- **Verifikation**: 111/111 Editor-Tests (davon 13 neue Reload-Dialog-/Race-Tests), 77/77 Core-Tests
  und `tsc --noEmit` in beiden Workspaces sauber. `npm run dev` wurde aus dem Wurzelverzeichnis
  gestartet; Vite, Rust-Kompilierung und `target/debug/jaxel` liefen erfolgreich an.

## Nachtrag 2026-07-20 — GitHub-Actions-Release-Workflow

PO-Wunsch: kostenlose GitHub-Builds inkl. Windows, Artefakte auf der Release-Seite. Entscheidungen
per Grilling-Interview festgezurrt:

- **Ein Workflow** `.github/workflows/release.yml`: Trigger Tag-Push `v*` **plus** `workflow_dispatch`
  (manueller Lauf baut nur und lädt Installer als Workflow-Artefakte hoch, ohne Release).
- **Plattformen: nur Linux + Windows** (AppImage/deb/rpm auf `ubuntu-22.04`, NSIS auf
  `windows-latest`) — deckt die konfigurierten Bundle-Targets ab; macOS bewusst weggelassen
  (kein dmg-Target konfiguriert, 10×-Minutenfaktor im privaten Repo). Windows zählt 2×,
  bleibt aber bei releasegetriggerten Builds weit unter den 2.000 Freiminuten/Monat.
- **Kein separater CI-Workflow** für normale Pushes (PO-Entscheidung) — stattdessen vorgeschalteter
  Test-Job im Release-Workflow (`npm test` + `npm run typecheck` auf Linux) als Gate, denn das
  Release wird **direkt veröffentlicht** (kein Draft, PO-Entscheidung).
- **Versionscheck erzwungen**: Tag `vX.Y.Z` muss zur `version` in `tauri.conf.json` UND im
  Wurzel-`package.json` passen, sonst bricht der Workflow vor dem Build ab.
- Rust-Cache via `swatinem/rust-cache` (Workspace `apps/editor/src-tauri`), Node 20, Linux-Deps
  webkit2gtk-4.1/ayatana-appindicator/librsvg/patchelf.
- **Bewusste Vereinfachung:** kein Code-Signing — Windows-Installer sind unsigniert (SmartScreen
  warnt beim ersten Start). Offener Punkt, falls externe Verteilung ansteht.
- **Portabler Windows-Build:** zusätzlich zum NSIS-Installer wird die rohe `jaxel.exe` aus
  `target/release` zu `Jaxel_<version>_x64-portable.zip` gepackt und beim Tag-Lauf per
  `gh release upload` an das Release gehängt (kein separates Bundle-Target in Tauri nötig — die
  Web-Oberfläche ist im Binary eingebettet, vorausgesetzt wird nur die auf Windows 10/11 praktisch
  immer vorhandene WebView2-Runtime). PO-Nachforderung nach dem ersten Release.
- **Real verifiziert:** Tag `v0.1.0` gepusht; erster Lauf scheiterte an der Release-Erstellung
  („Resource not accessible by integration" — Standard-`GITHUB_TOKEN` ist read-only), behoben durch
  `permissions: contents: write` im Workflow. Zweiter Lauf komplett grün: Release v0.1.0 mit
  AppImage, deb, rpm und Windows-`x64-setup.exe`. Dritter Lauf (nach Ergänzung des portablen Builds)
  ebenfalls grün — Release v0.1.0 enthält jetzt zusätzlich `Jaxel_0.1.0_x64-portable.zip`.
  Stolperstein am lokalen Push: Das VSCode-OAuth-Token durfte keine Workflow-Dateien pushen; gelöst
  via `gh auth refresh -s workflow` + Push über das gh-Credential.

## Nachtrag 2026-07-19 — Fünf neue Themes (Nordlicht, Tanne, Terrakotta, Kobalt, Kontrast)

PO-Wunsch: mindestens vier weitere Themes, autonom entworfen ohne Rückfrage (`/design-taste-frontend`
als Geschmacks-Richtschnur, auch wenn das Skill laut eigenem Scope eigentlich auf Landingpages/
Portfolios zielt und Jaxel als Editor-Werkzeug klassisch außerhalb liegt — die Farb-/Kontrast-
Prinzipien aus Abschnitt 4.2/8/9 des Skills wurden dennoch sinnvoll übertragen).

- **Fünf neue Paletten** in `apps/editor/src/styles.css`, je EIN Akzentton, keine reinen
  Schwarz-/Weißwerte, bewusst KEINE der Skill-seitig gebannten Beige+Messing-Paletten:
  „Nordlicht" (kühles Graphit-Dunkel, Eis-Cyan), „Tanne" (Tannengrün-Dunkel, Bernstein), „Terrakotta"
  (kühles helles Schiefergrau statt Warmpapier, Rost-Akzent — zweites Hell-Theme neben dem
  bestehenden warm-neutralen Default), „Kobalt" (Marineblau-Dunkel, gesättigtes Kobaltblau),
  „Kontrast" (Off-Black/Off-White, EIN Mint-Akzent für maximale Lesbarkeit).
- **Kontrastwerte rechnerisch geprüft** (WCAG-Formel, `python3`-Skript): `text-0`/`text-1`/
  `accent` erreichen in allen fünf Themes mindestens AA (4.5:1) gegen beide Flächenfarben;
  `text-2` liegt auf dem Niveau der bereits bestehenden Hell-/Dunkel-Themes (die dort ebenfalls
  unter AA-large liegen — bewusste Vereinfachung, keine Regression ggü. dem Ist-Stand).
- **`Theme`-Typ** (`state/settings-store.ts`) von `"dark" | "light"` auf sieben Werte erweitert;
  `App.tsx` setzt `data-theme` jetzt generisch (nur „Hell" bleibt ohne Attribut, da CSS-Default);
  `SettingsDialog.tsx` rendert die Theme-Liste jetzt aus einem Array statt einzeln verdrahteter
  Radios, zweispaltiges Grid, damit der Dialog bei sieben Optionen nicht zu hoch wird.
- **Verifikation**: 96/96 Editor-Tests (5 neu, parametrisiert über alle fünf Themes: Radio-Klick
  → korrektes `data-theme`, Persistenz in `localStorage`, Rücksprung zu „Hell" entfernt das
  Attribut wieder), `tsc --noEmit` sauber. Zusätzlich real visuell geprüft: die echte
  `styles.css` in einem Headless-Chrome mit einem kleinen Baumzeilen-Mockup gerendert und als
  Screenshot begutachtet (kein Klick-Automationswerkzeug nötig, da hier keine Interaktion,
  nur Darstellung gebraucht wurde). Dabei fiel auf, dass „Nordlicht" in der ersten Fassung dem
  bestehenden „Dunkel" zum Verwechseln ähnlich sah (beide Teal-Akzent) — Palette daraufhin auf
  einen neutralen Graphit-Hintergrund mit blassem Silber-Eisblau-Akzent korrigiert, jetzt klar
  unterscheidbar. **Nicht geprüft**: der Eindruck in der echten Tauri-App-UI selbst (Toolbar-
  Icons, Attribute-Panel, Suchpanel, Dialoge) — das Mockup deckt nur Toolbar+Baum ab; PO-Klick-
  Review am echten Fenster steht für die volle UI noch aus.

## Nachtrag 2026-07-19 — Strg+Plus: Geschwister statt Kind (Hotkey-Korrektur)

PO-Feedback: `Strg+Plus` legte bisher immer ein KIND unterhalb des ausgewählten Knotens an.
Erwartet wird stattdessen: `Strg+Plus` = neuer Knoten als Geschwister (gleiche Ebene),
`Strg+Shift+Plus` = neuer Knoten als Kind (eine Ebene tiefer). Ausnahme: auf der Wurzel der
aktuell sichtbaren Ansicht (Dokumentwurzel ODER Wurzel einer Fokus-Ansicht — es gibt dort keine
sichtbare Geschwister-Ebene) legen beide Kürzel ein Kind an.

- **Neue Funktion `handleAddSibling`** (`App.tsx`) neben dem bestehenden `handleAddChild`:
  fällt auf `handleAddChild` zurück, wenn `selectedRow.node === root` (derselbe Ausdruck wie
  das bestehende `isVisibleRoot` im Kontextmenü) — das deckt sowohl die echte Dokumentwurzel
  als auch die Wurzel einer Fokus-Ansicht ab.
- **Tastatur-Handler**: Verzweigung jetzt über `event.shiftKey`, nicht mehr über das erzeugte
  Zeichen — auf Nummernblock ist `+` Shift-unabhängig, auf der Hauptreihe erzeugt Shift+Plus je
  nach Tastaturlayout ein anderes Zeichen (z. B. `*` auf QWERTZ), daher zusätzlich `event.key
  === "*"` als Trigger für die "Plus-Familie" mit aufgenommen.
- Toolbar-Button/Kontextmenü-Eintrag „Kind hinzufügen" bleibt unverändert an `handleAddChild`
  gebunden (Klick ist eindeutig, keine Modifier-Mehrdeutigkeit) — nur der angezeigte Shortcut-
  Hinweis wurde auf `Strg+Shift++` korrigiert. Startscreen-Tastenkürzelliste zeigt jetzt beide
  Kürzel getrennt.
- **Verifikation**: 3 neue/angepasste Tests, die die Einrückungstiefe (`paddingLeft`) der neu
  angelegten Zeile mit der des Referenzknotens vergleichen, um Geschwister- von Kind-Einfügung
  strukturell zu unterscheiden (nicht nur Sichtbarkeit prüfen). Alle bestehenden Tests, die
  `Strg+Plus` zum reinen "Dokument dirty machen" nutzten, wählen dabei zufällig immer die
  jeweilige Tab-Wurzel aus und sind daher unverändert gültig geblieben.

## Geplant (Grilling 2026-07-18, Details in `docs/entscheidungen.md`)

Nächste APs in PO-Priorität: **1)** ~~Ungespeichert-Warnung (Tab + Fenster schließen)~~ ✔ AP10,
**2)** ~~„Öffnen mit"-Weiterleitung an die laufende Instanz~~ ✔ AP11, **3)** ~~Sitzung wiederherstellen~~ ✔ AP12,
**4)** ~~Base64-Decode-Ansicht~~ ✔ AP13. Zurückgestellte Punkte: ~~Logdatei öffnen~~ ✔ AP14;
**Update-Hinweis bleibt blockiert** — es gibt keine Release-Quelle (kein Git-Remote, kein
Release-Server), gegen die eine Versionsprüfung laufen könnte; braucht eine PO-Entscheidung,
wo Releases künftig veröffentlicht werden.
Außerdem noch offen: PO-Klick-Review von AP9–AP15, PO-Test der neuen Linux-Dateizuordnung
(`.deb` neu installieren), Windows-/NSIS-Build ungetestet.

## AP15 — Absturz- und Fehler-Logging (abgeschlossen 2026-07-19; Spec: `.scratch/ap15-crash-logging/spec.md`)

- **Auslöser**: Die seit AP14 erreichbare Logdatei war 0 Bytes — `tauri-plugin-log` war zwar
  registriert, aber es gab im gesamten Code keinen einzigen `log::`-Aufruf.
- **Rust**: Panic-Hook (`std::panic::set_hook`, vor dem Tauri-Builder registriert) schreibt
  Panic-Meldung + Backtrace per `log::error!`, bevor der bisherige Hook weiterläuft — real mit
  einem temporären Debug-Panic verifiziert (Meldung + Backtrace landeten in der Logdatei,
  Prozess danach sauber beendet, kein Leichenprozess). `tauri-plugin-log` bekommt
  `.max_file_size(5_000_000)` + explizites `RotationStrategy::KeepOne`; die Default-Targets
  (Stdout+LogDir) und die Default-Rotation passten bereits, nur die winzige Default-
  Maximalgröße von 40 KB und das fehlende Logging selbst waren das eigentliche Problem.
  Start-Log mit Version+Plattform in `.setup(...)` (real bestätigt), Single-Instance-
  Weiterleitung loggt die weitergereichten Pfade. Neuer Command `log_frontend(level, message)`
  als einzige Frontend-Logging-Brücke. Bestehende Commands (`read_text_file`, `write_text_file`,
  `stat_file`, `open_decoded_file`, `open_log`) loggen jetzt Fehlschläge (Pfad + Grund)
  unmittelbar vor der Rückgabe ans Frontend — Erfolgsfälle bewusst NICHT (das übernimmt das
  Frontend als Breadcrumb; `stat_file` bleibt auch dort ohne Erfolgslog, da es bei jedem
  Fenster-Fokus-Wechsel pollt und sonst nur Rauschen erzeugen würde).
- **Frontend**: neues Modul `apps/editor/src/logging.ts` (fire-and-forget, schluckt eigene
  Fehler — Loggen darf die App nie stören) kapselt `log_frontend` mit Quell-Präfix im
  Message-Text (`[onerror]`, `[banner]`, `[breadcrumb]`, `[errorboundary]`, …) und registriert
  die globalen `window`-Handler für `error`/`unhandledrejection`. `App.tsx` bekommt einen
  einzigen `useEffect` auf den `error`-State, der jeden Banner mitloggt — keine der ~18
  bestehenden `setError`-Aufrufstellen wurde angefasst. Breadcrumbs (nur Pfad, kein Inhalt) bei
  Datei öffnen/speichern/neu laden in `state/document-store.ts`.
- **ErrorBoundary**: loggt Renderfehler jetzt (`componentDidCatch`) und zeigt eine zweisprachige
  Fehlerseite (`useI18n`) mit Hinweis auf „Logdatei öffnen" statt eines weißen Fensters. Dafür
  musste die Provider-Reihenfolge in `main.tsx` getauscht werden (`I18nProvider` jetzt außen),
  sonst hätte die Fehlerseite beim Fangen eines Fehlers keinen i18n-Context mehr gehabt.
- **Bewusste Vereinfachungen**: keine Rust-Unit-Tests (PO-Entscheidung, nur `cargo check` +
  manuelle Verifikation), kein konfigurierbares Log-Level, keine Doppel-Breadcrumbs.
- **Verifikation**: 165/165 Tests (88 Editor-Tests, 6 neu für AP15), `tsc --noEmit` +
  `cargo check` sauber in beiden Workspaces. Real per `npm run dev`: Start-Log-Eintrag in der
  echten Logdatei (`~/.local/share/de.profiforms.jaxel/logs/Jaxel.log`) bestätigt, Panic-Hook
  real mit einem temporären Debug-Panic verifiziert (danach wieder entfernt, sauberer
  Normal-Neustart bestätigt). Klick-Review am echten Fenster steht noch aus (siehe oben).

## AP14 — „Logdatei öffnen" im Über-Dialog (abgeschlossen 2026-07-18)

- Neuer Rust-Command `open_log`: öffnet die von `tauri-plugin-log` (LogDir-Target,
  Dateiname = App-Name) geschriebene Logdatei im Standardprogramm; existiert sie noch nicht,
  wird ersatzweise das Log-Verzeichnis geöffnet. Statuszeile zeigt den Pfad.
- Über-Dialog (`ui/AboutDialog.tsx`): neuer Button neben „Schließen".
- **Update-Hinweis** (zweiter zurückgestellter Punkt) NICHT umgesetzt — blockiert, siehe oben.
- **Verifikation**: 82/82 Editor-Tests (1 neu), `tsc` + `cargo check` sauber.

## AP13 — Base64-Decode-Ansicht (abgeschlossen 2026-07-18; Design: Grilling-Eintrag in `docs/entscheidungen.md`)

- **Core** (`packages/core/src/format/base64.ts`, neue Exporte `looksLikeBase64`/`decodeBase64`):
  Badge-Heuristik (Mindestlänge 64, Base64-Alphabet, Länge durch 4 teilbar — ohne Decode) und
  vollständiger Decoder (eigene Implementierung, kein atob/Buffer — läuft identisch in Browser
  und Node-Tests). Inhaltstyp per Magic Bytes (%PDF, PNG, JPEG, GIF, ZIP, GZIP), sonst strikter
  UTF-8-Check (Kontrollzeichen ⇒ binary); Text wird zusätzlich als XML/JSON klassifiziert.
- **UI**: klickbares „base64"-Badge an Blatt-Zeilen (`TreeView`, rendert nur sichtbare Zeilen —
  große Dateien zahlen nichts) und an Attributwerten (`AttributesPanel`); Kontextmenüpunkt
  „Als Base64 dekodieren" als manueller Fallback auf jedem Knoten mit Wert (ungültiges Base64
  ⇒ Fehlerbanner). Text ⇒ Vorschau-Dialog (`ui/Base64PreviewDialog.tsx`, read-only), bei
  XML/JSON zusätzlich „Als neuen Tab öffnen" (`newDocument` nimmt jetzt optionalen Inhalt —
  eigenständiges „Unbenannt-N", bewusst KEINE Verknüpfung zur Quelle, kein Re-Encode).
- **Binär** ⇒ neuer Rust-Command `open_decoded_file` (Cargo-Deps `base64` + `open`): dekodiert,
  schreibt `jaxel-decoded-<ts>.<ext>` ins Temp-Verzeichnis und öffnet es mit dem
  System-Standardprogramm (`open::that_detached`); Statuszeile zeigt den Pfad. Bewusster
  Tradeoff: dekodierter Inhalt liegt danach unverschlüsselt im Temp-Verzeichnis.
- **Verifikation**: 77/77 Kern-Tests (12 neu für Heuristik/Decoder/Magic Bytes), 81/81
  Editor-Tests (5 neu: Badge + Vorschau + „Als neuen Tab öffnen", PDF extern mit Statusmeldung,
  Attribut-Badge, Kontextmenü-Fallback inkl. Fehlerfall, keine Badges an kurzen Werten),
  `tsc` + `cargo check` sauber. Nicht real geklickt (bekannte Umgebungs-Einschränkung).

## AP12 — Sitzung wiederherstellen (abgeschlossen 2026-07-18)

- **Einstellung** `restoreSession` (SettingsDialog, neue Gruppe „Programmstart", Default AN):
  Beim Start werden die Vollansicht-Tabs der letzten Sitzung wieder geöffnet und der zuletzt
  aktive Tab aktiviert. Gespeichert wird die Sitzung IMMER (localStorage `jaxel.session`,
  `state/local-prefs.ts`) — die Einstellung steuert nur das Wiederherstellen.
- **Ablauf** (`App.tsx`): Restore-Effekt liest die gespeicherte Sitzung VOR dem Save-Effekt
  (Deklarationsreihenfolge) und hält das Speichern per Ref an, bis der Restore durch ist —
  sonst würde die leere Start-Tab-Liste die Sitzung überschreiben, bevor sie gelesen ist.
  Restore nutzt `openFile` statt `openPath`, damit „Zuletzt geöffnet" nicht bei jedem Start
  umsortiert wird. Verschwundene Dateien werden still übersprungen.
- **Bewusste Vereinfachungen**: Unbenannte Dokumente und Fokus-Tabs werden nicht
  wiederhergestellt (Fokus-Knoten-Ids überleben kein erneutes Parsen; ein Segment-basierter
  Fokus-Restore wäre möglich, ist aber bewusst nicht Teil dieses AP). Auf-/zugeklappte Knoten
  und Auswahl werden nicht gemerkt.
- **Verifikation**: 76/76 Editor-Tests (4 neu: Restore inkl. aktivem Tab, Einstellung aus,
  Sitzung wird gespeichert, fehlende Datei übersprungen), `tsc` sauber.

## AP11 — „Öffnen mit" bei laufender App: Weiterleitung an die laufende Instanz (abgeschlossen 2026-07-18)

- **Rust** (`src-tauri/src/lib.rs`): Der bisher leere `tauri_plugin_single_instance`-Callback
  reiht die Dateiargumente der zweiten Instanz in die bestehende `PendingOpenPaths`-Queue ein
  (relative Pfade werden gegen das cwd der ZWEITEN Instanz aufgelöst — das ist i. d. R. nicht
  unseres), pingt das Frontend per Event `jaxel://pending-open-paths` an und holt das Fenster
  nach vorn (`unminimize` + `set_focus`). Das Plugin steht jetzt als ERSTES in der Kette
  (Empfehlung der Plugin-Doku: die zweite Instanz soll sterben, bevor andere Plugins in ihr
  initialisieren).
- **Frontend** (`App.tsx`): Der bisherige Einmal-Pull von `take_pending_open_paths` beim Mount
  bleibt (Startpfade), zusätzlich abonniert derselbe Effekt das Ping-Event und zieht die Queue
  dann erneut ab — ein Mechanismus für beide Fälle, keine Pfad-Duplikation im Event-Payload.
  Dynamischer Import von `@tauri-apps/api/event` wie bei Fenster-Schließen/Über-Dialog (Browser/
  jsdom ohne Tauri laufen sauber durch).
- **Nebenbei behoben**: Beim Start wurde bisher nur der ERSTE wartende Pfad geöffnet
  (`paths[0]`) — jetzt öffnen alle; außerdem laufen die Pfade jetzt durch `openPath` statt
  `openFile` und landen damit auch in „Zuletzt geöffnet"/letzter Ordner.
- **Verifikation**: 72/72 Editor-Tests (2 neu: mehrere Startpfade → mehrere Tabs; Event-Ping
  öffnet die Datei der zweiten Instanz im laufenden Fenster), 65/65 Kern-Tests, `tsc` und
  `cargo check` sauber. Real (Release-Binary, Bildschirm gesperrt, daher ohne Screenshot):
  Instanz 1 gestartet, Instanz 2 mit Testdatei — Instanz 2 beendet sich sofort, Instanz 1
  lebt weiter (Prozess-Beweis für die Weiterleitung; ob der Tab wirklich aufgeht, bitte im
  PO-Klick-Review mitprüfen: Jaxel offen lassen, Datei per „Öffnen mit" öffnen).

## AP10 — Ungespeichert-Warnung beim Tab- und Fenster-Schließen (abgeschlossen 2026-07-18)

- **Tab schließen** (`App.tsx` `handleCloseTab`): Der Warndialog (`ui/CloseConfirmDialog.tsx`,
  „Speichern" / „Nicht speichern" / „Abbrechen") erscheint nur, wenn das Schließen das Dokument
  wirklich ENTLÄDT — also kein anderer Tab (Vollansicht oder Fokus) es mehr referenziert. Das
  Schließen eines Fokus-Tabs neben offener Vollansicht bleibt stumm, da verlustfrei. Overlay-Klick
  zählt als Abbrechen.
- **Fenster schließen** (`App.tsx`, `onCloseRequested` aus `@tauri-apps/api/window`, per
  dynamischem Import wie beim Über-Dialog, damit jsdom/Browser ohne Tauri sauber durchlaufen):
  Bei mindestens einem dirty Dokument wird das Schließen abgefangen; der Dialog listet alle
  betroffenen Dokumente und bietet „Alle speichern". Nach Speichern/Verwerfen schließt
  `destroy()` das Fenster (bewusst nicht `close()` — das würde den Handler erneut feuern).
- **Speichern-Zweig**: `handleSave` wurde zu `saveDoc(doc)` verallgemeinert (speichert auch
  nicht-aktive Dokumente; unbenannte laufen durch den „Speichern unter"-Dialog). Bricht der
  Nutzer diesen Dialog ab, wird das GESAMTE Schließen abgebrochen — nichts geht verloren.
  Falle dabei: „Speichern unter" benennt `filePath` und damit alle Tab-Keys um, deshalb wird
  der zu schließende Tab-Key danach aus dem tatsächlichen Speicherpfad neu abgeleitet
  (`tabKey` ist dafür jetzt aus `document-store.ts` exportiert).
- **Bewusste Vereinfachungen**: Kein Strg+W-Shortcut (gab es vorher auch nicht, Schließen läuft
  über den Tab-×-Button); keine Escape-Behandlung im Dialog (damals konsistent mit ReloadDialog;
  dessen Verhalten wurde am 2026-07-21 bewusst geändert).
- **Verifikation**: 70/70 Editor-Tests (8 neu: Tab dirty → Dialog/Abbrechen, Nicht speichern,
  Speichern+Schließen, sauberer Tab ohne Dialog, Fokus-Tab stumm, Fenster-Schließen abgefangen +
  destroy, Fenster-Schließen sauber ungehindert, „Alle speichern" mit zwei Dokumenten), 65/65
  Kern-Tests, `tsc --noEmit` in beiden Paketen sauber. `npm run dev` gestartet (Vite + Tauri
  kompilieren und laufen); ein Screenshot-Beweis war diesmal nicht möglich (Bildschirm gesperrt,
  Session unbeaufsichtigt), Klick-Automation wie in AP7–AP9 nicht verfügbar — die Dialog-Flows
  sind per jsdom-Interaktionstest abgesichert, PO-Klick-Review steht aus.

## Nachtrag 2026-07-18 — Linux-Dateizuordnung („Öffnen mit" für XML/JSON)

- **Problem**: Jaxel tauchte nach der `.deb`-Installation nicht im „Öffnen mit"-Menü des
  Dateimanagers auf. Ursache: keine `fileAssociations` in `tauri.conf.json` ⇒ die generierte
  `.desktop`-Datei hatte keinen `MimeType`-Eintrag; zusätzlich fehlte das `%F`-Feld in `Exec`
  (das Standard-Template der Tauri-CLI 2.11.4 rendert nur `Exec={{exec}}` — ohne Feldcode
  übergeben GNOME & Co. den Dateipfad beim Start gar nicht erst).
- **Lösung**: `bundle.fileAssociations` (xml → `application/xml`, json → `application/json`) plus
  eigenes Desktop-Template `src-tauri/jaxel.desktop` (`Exec=jaxel %F`,
  `Categories=Development;Utility;`), eingebunden über `bundle.linux.deb.desktopTemplate` und
  `bundle.linux.rpm.desktopTemplate`. Frontend-/Rust-Seite war bereits vorbereitet
  (`std::env::args()` → `PendingOpenPaths` → `take_pending_open_paths`), es war eine reine
  Bundle-Konfigurationslücke.
- **Verifikation**: `.deb` neu gebaut, mit `dpkg-deb -x` entpackt und die generierte
  `Jaxel.desktop` geprüft: `Exec=jaxel %F` und `MimeType=application/xml;application/json`
  vorhanden. Nicht real durchgeklickt (Installation braucht sudo) — der PO muss das neue
  `.deb` installieren und einmal per „Öffnen mit" testen.
- **Offener Punkt**: Läuft Jaxel bereits, ignoriert die zweite Instanz ihre Argumente — der
  `tauri_plugin_single_instance`-Callback in `lib.rs` ist leer (`|_app, _args, _cwd| {}`), die
  per „Öffnen mit" gewählte Datei landet dann nicht im laufenden Fenster. Fix bräuchte
  Args-Weiterleitung + ein Event, auf das das Frontend hört (bisher zieht es Startpfade nur
  einmalig beim Mount).

## AP9 — Fokus-Ansicht, Unterbaum-Suche, Neues Dokument, externe Änderungen, DnD-Transparenz,
Über-Dialog (abgeschlossen; Details/Begründung jeder Entscheidung in `docs/entscheidungen.md`,
Eintrag 2026-07-18)

- **Drag&Drop-Transparenz** (`tree/TreeView.tsx`): `setDragGhost` klont die gezogene Zeile,
  setzt sie per `dataTransfer.setDragImage` mit ~50% Deckkraft als Ghost-Bild ein (Feature-Check
  auf `setDragImage`, damit jsdom-Tests mit ihrem einfachen `dataTransfer`-Stub unverändert
  funktionieren) — löst das Problem, dass WebKitGTKs natives Drag-Bild oft blickdicht ist und
  die Einfüge-Linie darunter verdeckt.
- **Suche im Unterbaum** (`search/SearchPanel.tsx`, `App.tsx`): neue Checkbox „Nur im
  ausgewählten Unterbaum", ohne Auswahl deaktiviert, liest die aktuelle Auswahl live bei jeder
  Suche/„Alle ersetzen" neu (kein fixierter Zusatzzustand). `findAll`/`replaceAll` in core
  brauchten keine Änderung (nehmen bereits einen beliebigen Knoten als Wurzel).
- **Neues Dokument** (`state/document-store.ts`, `welcome/NewDocumentDialog.tsx`): Strg+N,
  Toolbar-Icon, Startscreen-Button, Formatwahl-Dialog. Zusätzlich (PO-Nachwunsch): Klick auf die
  freie Fläche rechts neben den Tabs (`tabs/TabBar.tsx`, `onNewDocument`-Prop; nur wenn das
  Klickziel die Leiste selbst ist, Tabs stoppen den Klick nicht extra) öffnet denselben
  Formatwahl-Dialog; Tooltip auf der Leiste weist darauf hin. XML startet mit `<root></root>`, JSON mit
  `{}` (ergibt automatisch einen leeren `$root`, kein Sonderfall in core nötig). Tab heißt bis
  zum ersten Speichern „Unbenannt-N"; Strg+S öffnet dafür automatisch den Tauri-„Speichern
  unter"-Dialog (`saveFileAs` schlüsselt den Tab danach intern auf den echten Pfad um).
- **Fokus-Ansicht ab Knoten** (größte Einzeländerung, `state/document-store.ts`,
  `tree/FocusBreadcrumb.tsx`, `App.tsx`): Rechtsklick → „Fokus ab hier öffnen" öffnet einen
  neuen Tab, der nur den Unterbaum zeigt, aber denselben CommandBus/dieselbe Undo-Historie wie
  die Vollansicht teilt (kein Klon — Invariante 1 bleibt gewahrt). Dafür wurde das
  Tab-Datenmodell aufgeteilt: `docs` (ein Eintrag pro geladenem Dokument, dedupliziert nach
  Pfad) und `tabs` (ein Eintrag pro sichtbarem Tab, Schlüssel `Pfad` oder `Pfad#Knoten-Id`) —
  mehrere Tabs (Vollansicht + beliebig viele Foki) können jetzt denselben Pfad referenzieren.
  `TreeView` bekommt weiterhin den fokussierten Knoten als „Wurzel" (`flattenTree` unverändert,
  damit Auf-/Zuklappen und Tiefe korrekt bleiben), aber jede Zeilen-`ancestors`-Kette wird
  danach um die ECHTE Vorfahrenkette bis zur wirklichen Wurzel ergänzt (`focus.ancestors`) —
  ohne das würden Mutationen im Fokus-Tab das `byteRange`-Invalidieren nur bis zum Fokus-Knoten
  statt bis zur echten Wurzel durchführen und Änderungen könnten beim minimal-invasiven
  Speichern verloren gehen. Breadcrumb-Leiste über dem Baum navigiert hoch (Klick auf die
  Wurzel verlässt den Fokus, verschmilzt dabei mit einer schon offenen Vollansicht statt sie zu
  duplizieren). Wird der fokussierte Knoten gelöscht, refokussiert eine `useEffect` in `App.tsx`
  automatisch eine Ebene höher, anhand einer beim Fokussieren mitgespeicherten
  Vorfahren-Id-Kette (der lebende Knoten ist ja weg). Neuer Core-Export `findNodeById`.
- **Externe Dateiänderungen + Reload** (`src-tauri/src/io.rs`+`lib.rs` neuer `stat_file`-Command,
  `state/document-store.ts` `reloadFile`, `state/settings-store.ts`, `App.tsx`): Prüfung nur
  beim Zurückgewinnen des Fenster-Fokus (`window`-„focus"-Event, kein Hintergrund-Watcher),
  Vergleich über mtime+Größe (kein Volltext-Reread, Rücksicht auf mehrere-100-MB-Dateien).
  `read_text_file`/`write_text_file` liefern jetzt zusätzlich `mtimeMs`/`size` zurück (camelCase
  via `#[serde(rename_all = "camelCase")]`). **Neues Dirty-Flag pro Dokument** (`isDirty`, per
  CommandBus-Subscription auf `true` gesetzt, bei Speichern/Reload auf `false`) — vorher gab es
  gar keine Undo-Historie-Unabhängige „ungespeichert"-Erkennung. Ohne eigene ungespeicherte
  Änderungen entscheidet eine neue Einstellung („Automatisch neu laden"), ob still neu geladen
  wird oder ein Dialog fragt (Default: fragen); MIT ungespeicherten Änderungen erscheint der
  Dialog immer, auch bei aktivierter Automatik. Reload baut Dokument/CommandBus komplett neu
  (Undo-Historie geht zwangsläufig verloren, neue Knoten-Ids). View-Erhalt: Auswahl und
  aufgeklappte Knoten werden vor dem Reload als `PathSegment[]` (Name + Index-unter-Geschwistern,
  aus `getPathSegments`) festgehalten und danach gegen den neuen Baum aufgelöst — neuer
  Core-Export `resolveNodeBySegments` (probiert bei fehlendem Pfad progressiv kürzere Präfixe,
  damit zumindest der nächste noch existierende Vorfahre gefunden wird). Jeder Tab (auch
  Fokus-Tabs) auf demselben Dokument wird beim Reload mit derselben Fallback-Logik neu verankert.
- **Über-Dialog** (`ui/AboutDialog.tsx`, PO-Nachtrag während der Session): Info-Icon in der
  Toolbar zeigt Versionsnummer (`@tauri-apps/api/app` `getVersion()`, spiegelt
  `tauri.conf.json`/`package.json`, außerhalb eines echten Tauri-Fensters `null`) sowie
  Joey Lauterbach und Claude (KI-Agent, Anthropic) als Entwickler.
- **Bewusste Vereinfachungen / offene Punkte**: Tab schließen warnt weiterhin NICHT vor
  ungespeicherten Änderungen (das neue `isDirty` wird bisher nur für die Reload-Konflikt-Logik
  genutzt, nicht für einen generellen Schließen-Schutz — expliziter Scope-Cut, siehe
  Entscheidungslog). Zieht man einen Knoten exakt aufs obere/untere Viertel der ERSTEN Zeile
  einer Fokus-Ansicht (= der Fokus-Knoten selbst), reiht das Ziel als ECHTES Geschwister außerhalb
  des sichtbaren Unterbaums ein (verschwindet dann sofort aus der Ansicht) — ein schmaler,
  vorbestehender Rand­fall des generischen DnD-Mechanismus, nicht eigens abgefangen.
- **Verifikation**: 60/60 Editor-Tests (18 neu: Drag&Drop-Transparenz per Typecheck/bestehende
  DnD-Tests mitabgesichert, Unterbaum-Suche 2, Neues Dokument 4, Fokus-Ansicht 5, externe
  Änderungen 6, Über-Dialog 1),
  65/65 Kern-Tests (6 neu: `findNodeById`, `resolveNodeBySegments`), `tsc --noEmit` sauber in
  beiden Paketen, `cargo check` sauber. Real mit `tauri dev` gestartet: Startscreen (neuer
  „Neues Dokument"-Button, Info-Icon in der Toolbar) und eine geöffnete Testdatei mit
  vollständiger Toolbar per Screenshot bestätigt. **Nicht real geklickt** (kein
  Automationswerkzeug in dieser Umgebung, siehe oben): Kontextmenü-Eintrag „Fokus ab hier
  öffnen", Fokus-Breadcrumb-Navigation, Reload-Dialog, Über-Dialog-Inhalt, Speichern-unter-Flow
  am echten Tauri-Dialog.

## 🚦 Vorheriger Stand (2026-07-17)

**AP0–AP8 sind fertig, getestet und committet.** Jaxel ist ein funktionierender XML/JSON-Editor
mit Minimal-Theme, Startscreen, eigenem Logo, Kontextmenü, vollständiger Tastatur-Bedienung
und Drag&Drop im Baum. Details je AP unten, neueste zuerst.

**Nächster Schritt: PO-Review von AP8 am echten Fenster.** Mangels Klick-Automation (kein
xdotool) nur per jsdom-Test abgesichert und daher real zu prüfen: (1) **Kontextmenü**
(Rechtsklick auf Baumzeile), (2) **Baum-Drag&Drop** (Einfüge-Linie/Als-Kind-Highlight),
(3) aus AP7 weiterhin offen: **Strg+V** (`navigator.clipboard.readText()` könnte in WebKitGTK
eingeschränkt sein — dann auf `@tauri-apps/plugin-clipboard-manager` umstellen) und
**Datei-Drag&Drop aufs Fenster** (die „Zuletzt geöffnet"-Liste beweist immerhin, dass der
PO mit dem neuen Build schon Dateien geöffnet hat). Danach Kandidaten wie gehabt: Artefakte
auf sauberem System testen, zurückgestellte Features (Liste unten), Windows-Packaging. Die
AP6-Bundles sind VOR AP7/AP8 gebaut — für eine Weitergabe frisch bauen
(`npm run tauri -- build --bundles appimage,deb,rpm`).

**Vor dem Weiterarbeiten unbedingt lesen:**
1. `AGENTS.md` (Projektwurzel) — Pflichtlektüre-Reihenfolge und Invarianten.
2. `docs/entscheidungen.md` — alle Grundsatzentscheidungen samt Begründung, inkl. „ausdrücklich
   NICHT geplant"-Liste (XSD-Validierung, >RAM-Editing, Byte-Identität-Invariante).
3. Dieses Dokument (`docs/status.md`), komplett — jede AP-Sektion enthält bewusste
   Vereinfachungen und gefundene Bugs, die nicht nochmal gemacht werden sollten.

**Kritische Stolperfalle beim Testen im echten Fenster:** `npm run dev` MUSS im
Projekt-Wurzelverzeichnis laufen, NICHT in `apps/editor` (dort startet das gleichnamige
`"dev"`-Skript nur Vite ohne Tauri-Fenster → `invoke()`-Aufrufe schlagen mit
`Cannot read properties of undefined (reading 'invoke')` fehl). Details in README.md.

**Wie verifizieren:**
- `packages/core`: `cd packages/core && npx vitest run` (52 Tests) + `../../node_modules/.bin/tsc
  --noEmit` (nicht bloßes `npx tsc` — greift auf dieser Maschine teils auf eine fremde
  Alt-Version zu, siehe Subagent-Berichte in den Commit-Historien).
- `apps/editor`: `cd apps/editor && npx vitest run` (21 Tests, jsdom + React Testing Library —
  kein xdotool o.ä. in dieser Umgebung verfügbar, daher sind diese Tests der Ersatz für echtes
  Klicken) + `../../node_modules/.bin/tsc --noEmit -p tsconfig.json`.
- `apps/editor/src-tauri`: `cargo check`.
- Echte App: `npm run dev` im Root, dann `gnome-screenshot` + `wmctrl -l`/`wmctrl -i -a <id>`
  nutzen, um das Jaxel-Fenster (nicht andere gleichnamige Fenster/Tabs!) zu fokussieren und zu
  screenshotten — Details siehe die Tool-Aufrufe in der Commit-Historie dieser Session.

**Bewusst zurückgestellte Features** (nicht vergessen, aber kein Blocker für AP6):
Tabellenansicht der Kindknoten, echter Multi-Fenster-Modus (eigene OS-Fenster), Namespace-
Verwaltungsdialog, Windows-/macOS-Packaging, XSD-Validierung (dauerhaft ausgeschlossen).

---

## Werkzeuge — VS-Code-Tasks/Launch, CHANGELOG (2026-07-17)

Auf PO-Wunsch: `.vscode/tasks.json` und `.vscode/launch.json` (Muster von `../xdp-designer`
übernommen, an Jaxel angepasst) sowie `CHANGELOG.md`.

- **Tasks**: „Jaxel starten" (Hintergrund-Task, Start MUSS im Root laufen, siehe Falle oben),
  „Prüfkette" (Standard-Build, Strg+Shift+B) fährt exakt die in diesem Dokument unter „Wie
  verifizieren" beschriebene Befehlskette (Tests + `../../node_modules/.bin/tsc` je Paket +
  `cargo check`) — bewusst NICHT `npm run typecheck --workspaces`, siehe dortige Begründung.
  „Alle Tests", „cargo check", „Release (Linux: AppImage/deb/rpm)" (mit dem AP6-Flag,
  schließt `nsis` aus) und „Release (Windows: nsis)".
- **Windows-Release-Task ist auf dieser Maschine NICHT lauffähig**: kein Cross-Compile-
  Toolchain (kein `mingw-w64`/`cargo-xwin`) installiert, und laut `entscheidungen.md` #7
  ohnehin bewusst erst nach Linux dran. Der Task ist trotzdem hinterlegt (inkl. PowerShell-
  Zweig) für den Tag, an dem er auf einem echten Windows-Host bzw. per Remote-Verbindung
  dorthin ausgeführt wird; auf Linux gibt er stattdessen einen klaren Hinweistext aus statt
  fälschlich Erfolg vorzutäuschen.
- **CHANGELOG.md**: Format/Ton von `../xdp-designer` übernommen (Keep a Changelog, SemVer,
  grob aus Nutzersicht, Details bleiben in diesem Dokument). Da bisher keine Version
  geschnitten wurde, steht der komplette bisherige Funktionsstand (AP0–AP8) unter
  „Unreleased" — eine erste Versionsnummer entsteht erst beim PO-Kommando „Release".
- **Verifikation**: Prüfkette-Befehlskette manuell 1:1 ausgeführt (42/42 Editor-Tests,
  `tsc` beide Pakete sauber, `cargo check` sauber). Start-Task real ausgeführt: Fenster
  öffnet, die Log-Zeile trifft exakt das im Task hinterlegte `endsPattern`-Regex. Beide
  JSON-Dateien nach dem Schreiben mit einem JSONC-tauglichen Parser gegengeprüft (VS Codes
  `tasks.json`/`launch.json` erlauben `//`-Kommentare, was reines `json.load` fälschlich als
  Fehler meldet — das Stolpern beim ersten Validierungsversuch war dieser Kommentar-Fall,
  kein echter Syntaxfehler). Windows-Zweig der Tasks konnte mangels Windows-Host nur durch
  sorgfältiges manuelles Nachrechnen der JSON-Escapes geprüft werden, nicht real ausgeführt.

## AP8 — Kontextmenü, voller Pfad, Attribut-Editing, Baum-DnD, Logo (abgeschlossen)

Vom PO per Grilling festgelegt (2026-07-17): voller Pfad = alle Ebenen inkl. Wurzel, keine
Indizes, Namespace-Präfixe abgeschnitten, als DRITTE Variante; Kontextmenü mit allen
Knoten-Aktionen; DnD mit Einfüge-Linie UND „auf Zeile = als Kind"; Logo Variante B
(Markup-Klammern) mit profiforms-Orange als Punkt.

- **Voller Pfad** (`b71b709`): `formatFullPath` in core (`path.ts`), `computePaths` liefert
  jetzt `{indexed, static, full}`. UI: Strg+Shift+C, Kontextmenü, dritter Toolbar-Button.
  Achtung: der Strg+C-Handler (Knoten kopieren) prüft jetzt explizit `!shiftKey`.
- **Kontextmenü** (`apps/editor/src/ui/ContextMenu.tsx`): Rechtsklick selektiert die Zeile
  und öffnet das Menü (Pfad-Varianten, Kind anlegen, Duplizieren, Kopieren/Einfügen, Löschen,
  je mit Shortcut-Hinweis; Wurzel-Aktionen deaktiviert). Schließt bei Klick/Esc/Rechtsklick
  daneben, klemmt sich an Viewport-Ränder.
- **Attribut-Editing**: Namen sind editierbar (`createRenameAttributeCommand`, adressiert per
  Index, damit Live-Tippen dasselbe Attribut trifft); neues Attribut entsteht SOFORT beim
  Tippen im Namensfeld (kein „+"-Button mehr), Fokus springt in die neue Zeile.
  **Neu im CommandBus: `coalesceKey`** — aufeinanderfolgende Commands mit gleichem Schlüssel
  verschmelzen zu EINEM Undo-Schritt. Damit ist die Tipp-Kette „Attribut anlegen + Name
  tippen" ein Schritt, Wert-Tippen ein zweiter — und das vorher schon bestehende
  Ein-Undo-pro-Buchstabe-Verhalten der Wert-Felder ist mitrepariert (Invariante „ein
  sichtbarer Nutzerschritt = ein Undo-Schritt"). Bewusste Vereinfachung: die Kette bricht
  erst beim nächsten anderen Command, nicht beim Fokusverlust — zwei getrennte
  Tipp-Sitzungen am selben Feld ohne Aktion dazwischen verschmelzen zu einem Schritt.
- **Baum-DnD**: HTML5-DnD in `TreeView` über das vorhandene `createMoveNodeCommand`.
  Oberes/unteres Viertel der Zeile = Einfüge-Linie davor/danach (Geschwister, Linie eingerückt
  auf Zielebene via `--indent`-CSS-Variable), Mitte = Zeile hervorgehoben, Ablegen als letztes
  Kind (Ziel wird auto-expandiert). Gesperrt: Wurzel ziehen, in den eigenen Unterbaum,
  Geschwister der Wurzel. Same-Parent-Index-Korrektur gemäß Command-Contract beachtet.
  **Test-Stolperfalle**: jsdom kennt kein `DragEvent` — `fireEvent.dragOver` verwirft
  `clientY`; im Test daher ein `MouseEvent("dragover")` mit manuell angehängtem
  `dataTransfer` dispatchen (siehe App.test.tsx).
- **Logo** (`0cf643a`): drei Entwürfe (`assets/logo-drafts/`, Vorschau `preview.png`), PO
  wählte Variante B (weiße Spitzklammern auf Petrol, Punkt in profiforms-Orange #ED6C13).
  Rasterisierung SVG→1024px-PNG via **headless Chrome** (`--default-background-color=00000000`
  für Transparenz — rsvg/inkscape/cairosvg fehlen auf dieser Maschine), Icon-Satz per
  `npm run tauri -- icon` (Android/iOS-Output verworfen). Logo auch auf dem Startscreen.
- **Vom PO gefundener Bug, behoben**: XML öffnen → suchen → zweites Dokument (JSON) öffnen
  stürzte ab („computePaths: node … is not root \"$root\" …"). Ursache: das Suchpanel behielt
  seine Trefferliste (lebende Knoten-Referenzen ins ALTE Dokument) über den Tab-Wechsel und
  löste deren Pfade gegen die neue Wurzel auf. Fix: `SearchPanel` wird per
  `key={activeDoc.filePath}` pro Dokument neu aufgesetzt (Treffer/Query/Filter können einen
  Tab-Wechsel nie überleben), zusätzlich ist `getMatchPath` jetzt absturzsicher (try/catch —
  ein Listen-Label darf nie die App reißen). Regressionstest in App.test.tsx.
- **Verifikation**: 42/42 Editor-Tests (8 neue), 59/59 Core-Tests (5 neue: Coalescing,
  rename-attribute, formatFullPath), `tsc` sauber. Real: App gestartet, neues Fenster-Icon
  (`_NET_WM_ICON` gesetzt) und Startscreen mit Logo per Screenshot bestätigt; Kontextmenü und
  DnD real klicken steht als PO-Review aus (kein Klick-Automationswerkzeug, siehe oben).

## AP7 — Feinschliff Optik + Bedienung (abgeschlossen; 2 Punkte für PO-Klick-Review offen)

Vom PO per Grilling festgelegt (AskUserQuestion-Runde, 2026-07-17): Minimal-Stil mit Petrol als
einzigem Akzent, Hell als Default-Theme, Startscreen mit allen drei Elementen, Suchpanel per
Strg+F einblendbar, Filter = Treffer+Vorfahren (Unterbaum als Einstellung), Doppelklick
kontextabhängig, Clipboard über System-Zwischenablage, Toolbar als Icons+Tooltips.

**AP7a — Bedienung** (`f5b506c`):
- Klick selektiert + klappt auf/zu; Doppelklick editiert kontextabhängig (Name/Wert);
  Pfeiltasten-Navigation (↑↓ Zeilen, → auf/ins Kind, ← zu/zum Eltern); Enter=Wert, F2=Name.
- Strg+D dupliziert (neues `cloneSubtree` in core: frische Ids, KEINE byteRanges — ein Klon mit
  altem byteRange würde beim minimal-invasiven Speichern fremde Bytes kopieren). Strg+C/V über
  die System-Zwischenablage: Copy serialisiert das Fragment (XML via `serializeXml` ohne
  Deklaration, JSON als Ein-Schlüssel-Objekt `{"name": …}` — rundreisefähig durch `parseJson`),
  Paste parst, klont und fügt als nächstes Geschwister ein (Wurzel: als letztes Kind);
  synthetische JSON-Wurzeln (`$root`) werden mit Fehlermeldung abgelehnt. Strg+Plus legt ein
  Kind an und springt SOFORT in die Namens-Eingabe.
- Suche als unten angedocktes Panel: klickbare Trefferliste (indizierter Pfad + Fundstelle,
  gedeckelt auf 200 gerenderte Einträge), Filtermodus (`tree/filter.ts`), Ersetzen wie gehabt.
- Datei-Dialog startet im zuletzt benutzten Ordner (`state/local-prefs.ts`, localStorage).
- **Architektur-Refactor**: `expanded`-State und die abgeflachte Zeilenliste sind von TreeView
  nach App gewandert (TreeView bekommt fertige `rows`) — nötig, damit Pfeiltasten-Navigation
  und Filter dieselbe sichtbare Liste sehen. Virtualisierung unverändert.

**AP7b — Optik** (`0e10701`):
- Theme-Rework beider Modi: warm-neutrale Flächen, 1px-Trennlinien, Petrol als EINZIGER Akzent
  (Orange entfernt), **Hell ist neuer Default** (CSS `:root`; Dunkel via `data-theme="dark"` —
  Logik in App.tsx entsprechend gedreht). Fokus-Ringe, Hover/Active-Feedback.
- Startscreen: Marke, normal großer Öffnen-Button, „Zuletzt geöffnet"-Liste, Tastenkürzel-
  Übersicht, Drag&Drop (Tauri `onDragDropEvent`, außerhalb Tauris automatisch inaktiv).
  Der bisherige Riesen-Button war ein CSS-Bug (`align-items: stretch` auf `.app-main`).
- Toolbar: Phosphor-Icon-Buttons (einzige neue Dependency `@phosphor-icons/react`) mit
  Tooltip inkl. Shortcut, immer sichtbar + deaktiviert statt versteckt; neu: Duplizieren-Button,
  Strg+O/Strg+S.
- **Verifikation**: 34/34 Editor-Tests (13 neue), 54/54 Core-Tests, `tsc` sauber. Real mit
  `tauri dev` verifiziert: Startscreen hell, Baum hell + dunkel per Screenshot; beim dunklen
  Screenshot sah die Tab-Leiste in der VERKLEINERTEN Vorschau hell aus — Pixelprobe (PIL) ergab
  korrektes `#191e24`, also kein Theme-Bruch. Dark-Theme-Test via direktem Schreiben von
  `jaxel.settings` in die WebKit-localStorage-SQLite (`~/.local/share/de.profiforms.jaxel/
  localstorage/…`), danach zurückgesetzt.
- **Bewusste Vereinfachungen / offen**: Strg+V und Drag&Drop real noch nicht geklickt (siehe
  „Hier weitermachen"); Strg+Plus erzeugt zwei Undo-Schritte (Einfügen + Umbenennen); Auswahl
  geht verloren, wenn ein Vorfahre zugeklappt wird; kein Kontextmenü (weiterhin offen);
  „Zuletzt geöffnet" füllt sich erst durch Öffnen mit der neuen Version.
- **Stolperfalle Dev-Server**: `npm run dev` scheitert mit „Port 1420 is already in use", wenn
  ein verwaister Vite aus einer früheren Session läuft — Prozess auf Port 1420 finden
  (`ss -tlnp | grep 1420`) und beenden. Tauri startet die App trotzdem kurz an (Fenster ohne
  funktionierenden Dev-Server) — dieses Zombie-Fenster ebenfalls schließen.

## AP6 — Linux-Packaging (abgeschlossen; Test auf sauberem System noch offen)

- **Build**: `npm run tauri -- build --bundles appimage,deb,rpm` im Projekt-Root. Das
  `--bundles`-Flag ist Absicht: `tauri.conf.json` listet auch `nsis` (Windows-Installer), das auf
  einem Linux-Host ohne Cross-Build-Toolchain nicht baubar ist — statt die Config zu ändern, wird
  das Ziel beim Linux-Build per Flag eingeschränkt. Build-Dauer: ca. 2 Minuten (Rust-Release-
  Compile), Frontend-`tsc`+`vite build` laufen automatisch vorher (`beforeBuildCommand`).
- **Artefakte** unter `apps/editor/src-tauri/target/release/bundle/`:
  `appimage/Jaxel_0.1.0_amd64.AppImage` (76 MB, portabel), `deb/Jaxel_0.1.0_amd64.deb` (4 MB),
  `rpm/Jaxel-0.1.0-1.x86_64.rpm` (4 MB).
- **Verifikation**: AppImage direkt (ohne Installation) mit einer XML-Datei als Argument
  gestartet — Fenster öffnet, Baum wird korrekt angezeigt, Toolbar/Tabs/Attribute-Panel da,
  per Screenshot bestätigt. Das CLI-Argument-Öffnen aus AP2 funktioniert also auch im
  Release-Bundle. deb-Inhalt geprüft (`dpkg-deb -c`): `/usr/bin/jaxel`, `Jaxel.desktop`,
  Icons 32/128/256px — vollständig.
- **Stolperfalle beim Screenshot-Verifizieren (erneut bestätigt)**: `wmctrl | grep -i jaxel`
  traf zuerst einen alten Browser-Tab namens „Jaxel" — immer die Fenster-ID des echten
  Tauri-Fensters (exakter Titel `Jaxel`, passende PID via `wmctrl -lp`) verwenden.
- **Offen / bewusst nicht gemacht**: Test auf einem sauberen System ohne Dev-Toolchain steht
  aus (auf dieser Maschine nicht möglich — kein VM-/Container-Setup mit Display eingerichtet);
  rpm-Inhalt nicht inspiziert (`rpm`-CLI hier nicht installiert), das Paket wurde aber vom
  selben Bundler-Lauf erzeugt wie das geprüfte deb; keine Signierung/kein Update-Mechanismus
  (nicht gefordert); Windows/macOS-Packaging bewusst NICHT Teil von AP6
  (`docs/entscheidungen.md` #7: Linux zuerst).

## AP5 — Tabs, Grundeinstellungen (abgeschlossen; „eigene Fenster"-Modus bewusst zurückgestellt)

- **Tabs** (`apps/editor/src/state/document-store.ts` umgebaut auf `useJaxelDocuments()`,
  `apps/editor/src/tabs/TabBar.tsx`): mehrere Dokumente gleichzeitig offen, je Dateipfad ein
  Tab. Datei erneut öffnen aktiviert den vorhandenen Tab statt einen Duplikat-Tab zu erzeugen.
  Tab schließen aktiviert automatisch den Nachbar-Tab. Undo/Redo, Suche, Auswahl etc. beziehen
  sich immer auf den AKTIVEN Tab (`activeDoc`); Auswahl/Editier-Zustand wird beim Tab-Wechsel
  zurückgesetzt.
- **Grundeinstellungen** (`apps/editor/src/state/settings-store.ts`, `.../settings/
  SettingsDialog.tsx`): Theme und Fenster-Modus jetzt in `localStorage` persistiert (`jaxel.
  settings`) statt nur als React-State (Theme ging bisher bei jedem Neuladen verloren — Sprache
  war bereits über den i18n-Provider persistiert). Dialog bündelt Theme, Sprache,
  Fenster-Modus an einer Stelle statt einzelner Toolbar-Buttons.
- **„Eigene Fenster"-Modus bewusst NICHT implementiert**: die Einstellung ist im Dialog
  sichtbar, aber als Radio-Option deaktiviert mit Hinweistext „kommt in einer späteren
  Version" — echte OS-Fenster pro Dokument brauchen Tauris `WebviewWindow`-API und eine
  pro-Fenster-State-Architektur, was den Rahmen dieses Arbeitspakets gesprengt hätte. Bewusst
  ehrlich sichtbar statt stillschweigend weggelassen, damit die Anforderung nicht vergessen wird.
- **Verifikation**: 21/21 Editor-Tests grün (3 neu für Tabs: öffnen/wechseln/schließen, 2 neu
  für Einstellungen: Theme-Persistenz, deaktivierte Fenster-Option), 52/52 Kern-Tests weiterhin
  grün, `tsc --noEmit` sauber in beiden Paketen, `cargo check` sauber. Real mit `tauri dev`
  gestartet und die neue Tab-Leiste + der „Einstellungen"-Button per Screenshot bestätigt.

## AP4 — Suchen/Ersetzen + Pfad-Kopieren (abgeschlossen; Tabellenansicht bewusst zurückgestellt)

- **Suchen/Ersetzen** (`apps/editor/src/search/SearchBar.tsx`): Suchleiste mit Scope
  (Name/Wert/Attribute/Alles), Groß-/Kleinschreibung, Regex, Treffer-Zähler ("3/7"),
  Weiter/Zurück (zyklisch), Ersetzen-durch-Feld, „Alle ersetzen". Nutzt `findAll`/`replaceAll`
  aus `packages/core`. `Strg+F` öffnet die Leiste.
- **„Alle ersetzen" ist ein einziger, echter Undo-Schritt**: `replaceAll` mutiert direkt (siehe
  AP1), daher wird vor dem Aufruf der Vorher-Zustand jedes betroffenen Feldes eingesammelt,
  nach dem Aufruf zurückgesetzt und über die bestehenden Mutations-Commands
  (`createRenameCommand`/`createSetValueCommand`/`createSetAttributeCommand`) innerhalb eines
  `createCompositeCommand` neu angewendet — dadurch bleibt Undo/Redo für Massen-Ersetzungen
  konsistent mit dem Rest der App, ohne `search.ts` selbst anzufassen.
- **Treffer-Navigation expandiert automatisch**: `TreeView` hat jetzt eine `revealNodeId`-Prop
  — beim Springen zu einem Treffer werden alle Vorfahren automatisch aufgeklappt und die
  Zeile in den sichtbaren Bereich gescrollt (auch bei virtualisierter Darstellung).
- **Pfad kopieren**: zwei Toolbar-Buttons für den ausgewählten Knoten (indiziert
  `person[1].city` / statisch `person.city`), nutzt `computePaths` aus `packages/core` und
  `navigator.clipboard.writeText`.
- **Test-Stolperfalle gefunden und dokumentiert** (kein App-Bug): `@testing-library/user-event`s
  `setup()` installiert unconditional einen eigenen Clipboard-Stub auf `navigator.clipboard`
  (via Getter), der NACH einem in `beforeEach` gesetzten Mock läuft und diesen überschreibt.
  Der Clipboard-Mock muss daher NACH `userEvent.setup()` (implizit in `openSampleFile()`)
  gesetzt werden — siehe `stubClipboard()`-Kommentar in `App.test.tsx`.
- **Verifikation**: 16/16 Editor-Tests grün (4 neu für Suche/Ersetzen, 1 neu für Pfad-Kopieren),
  52/52 Kern-Tests weiterhin grün, `tsc --noEmit` sauber in beiden Paketen, `cargo check`
  sauber. Real mit `tauri dev -- sample.xml` gestartet und die neue „Suchen"-Toolbar-Schaltfläche
  per Screenshot bestätigt.
- **Bewusst zurückgestellt**: die aus den Referenz-Screenshots inspirierte Tabellenansicht der
  Kindknoten ("Daten in Tabelle") wurde NICHT gebaut — sie war kein expliziter Kernwunsch (im
  Gegensatz zu Suchen/Ersetzen und Pfad-Kopieren) und wird als spätere Ausbaustufe geführt.

## AP3 — Editieren (abgeschlossen, per Screenshot + Interaktionstests verifiziert)

- **Wert editieren**: Doppelklick auf einen Blattwert → Inline-Input, Enter/Blur übernimmt
  (`createSetValueCommand`), Escape bricht ab.
- **Umbenennen**: Klick auf den Namen eines BEREITS ausgewählten Knotens (Finder-Stil,
  zweiter Klick) ODER `F2` → Inline-Input für den Namen, Enter/Blur übernimmt
  (`createRenameCommand`).
- **Attribute-Panel** (`apps/editor/src/panels/AttributesPanel.tsx`): zeigt Attribute des
  ausgewählten Knotens, jedes per Input direkt änderbar, `×` entfernt, eigene Zeile zum
  Hinzufügen — alles über `createSetAttributeCommand`.
- **Undo/Redo**: `Strg+Z`/`Strg+Shift+Z`/`Strg+Y` global verdrahtet (ignoriert Tastendrücke,
  während ein Textfeld fokussiert ist, damit natives Text-Undo dort nicht überschrieben wird).
- **Knoten einfügen/löschen**: Toolbar-Buttons „Kind hinzufügen" (`createInsertNodeCommand`,
  neuer Knoten namens `node`) und „Löschen" (`createRemoveNodeCommand`, plus `Delete`/
  `Backspace`-Hotkey). Wurzelknoten kann nicht gelöscht werden.
- **Wichtiger Bug gefunden und behoben** (durch die neu eingeführten Interaktionstests, nicht
  durch bloßes Ansehen): `TreeView`s `useMemo` für die abgeflachte Zeilenliste hing nur an
  `[root, expanded]`. Da Commands den Baum IN PLACE mutieren, ändert sich `root` bei keiner
  Mutation die Referenz — Name-/Wert-Änderungen wirkten trotzdem sichtbar (weil jede bereits
  gerenderte Zeile ihr lebendes `DocNode`-Feld direkt liest), aber STRUKTURELLE Änderungen
  (Kind einfügen/löschen) erschienen im Baum überhaupt nicht, weil die Zeilenliste nie neu
  berechnet wurde. **Fix**: `revision` (von `CommandBus`/`JaxelDocument.revision`) wird jetzt
  als Prop durchgereicht und ist Teil der `useMemo`-Dependency-Liste.
- **Test-Infrastruktur neu**: `apps/editor` hat jetzt vitest + jsdom + React Testing Library
  (`npm test` in `apps/editor`, 12 Tests, alle grün) — nötig, weil in dieser Umgebung keine
  GUI-Automatisierung (kein xdotool o.ä.) zur Verfügung steht, um echte Klicks zu simulieren.
  Diese Tests decken exakt die AP3-Interaktionen ab (Auswahl, Umbenennen inkl. Escape-Abbruch,
  F2, Wert-Doppelklick, Undo/Redo, Attribute hinzufügen/ändern/entfernen, Kind einfügen/löschen)
  und sind die Regressionssicherung für spätere AP4/AP5-Arbeit an derselben UI.
- **Verifikation**: `apps/editor`-Tests grün (12/12), `packages/core`-Tests weiterhin grün
  (52/52), `tsc --noEmit` sauber in beiden Paketen, `cargo check` sauber. Zusätzlich real mit
  `tauri dev -- sample.xml` gestartet und per Screenshot bestätigt (sauberer Neustart nach den
  Fixes zeigt den Baum korrekt).
- **Offen für AP4+**: kein Kontextmenü (nur Toolbar-Buttons), neu eingefügte Knoten werden
  nicht automatisch ausgewählt/in Rename-Modus versetzt, Elternknoten wird beim Einfügen des
  ersten Kindes nicht automatisch aufgeklappt — bewusste Vereinfachungen für „Feinschliff
  später" (PO-Freigabe).

## AP2 — Baumansicht + Datei öffnen (abgeschlossen, vom PO live bestätigt)

- **State** (`apps/editor/src/state/document-store.ts`): `useJaxelDocument()`-Hook. Öffnet eine
  Datei über den Rust-Command `read_text_file`, erkennt XML/JSON per Endung (Fallback: erstes
  Nicht-Whitespace-Zeichen), parst über `@jaxel/core`, hält `CommandBus` + `JaxelDocument`.
  `saveFile()` nutzt `serializeXmlMinimal`/`serializeJson` und schreibt über `write_text_file`.
- **Baum** (`apps/editor/src/tree/`): `flattenTree` (reine Funktion, Tiefensuche über
  eingeklappte/ausgeklappte Knoten) + `TreeView.tsx` (virtualisiert: nur sichtbare Zeilen +
  Overscan werden gerendert, `ResizeObserver` für Viewport-Höhe, keine externe Library).
- **Datei-Öffnen-Workflow**: Tauri-Dialog-Plugin für „Datei öffnen…“; zusätzlich nimmt die
  Rust-Seite jetzt auch Kommandozeilen-Argumente entgegen (`jaxel some.xml`) und die
  Frontend-Seite holt sie beim Start über `take_pending_open_paths` ab (Pull- statt
  Event-Push-Modell, da der Event-Listener beim App-Start noch nicht sicher registriert ist —
  gleiches Muster wie bei xdp-designer). Nützlich sowohl als spätere Dateiverknüpfung als auch
  für Tests.
- **Zwei ernsthafte Bugs bei der Verifikation mit einer 184-MB-Testdatei (1,2 Mio. `<person>`,
  6.000.001 Knoten) gefunden und behoben, BEVOR sie in Produktion aufgefallen wären:**
  1. `buildByteOffsetTable` in `xml-import.ts` nutzte eine normale JS-`Array` (vorab dimensioniert
     auf die Zeichenlänge) — das wirft nachweislich `RangeError: Invalid array length` nach ca.
     11 Mio. sequenziellen Schreibzugriffen auf ein groß deklariertes Array (ein reales,
     reproduzierbares V8/Node-Verhalten, unabhängig vom verfügbaren Heap; nicht dokumentiert,
     empirisch verifiziert). Jede Datei über ca. 11 MB Zeichenlänge hätte den Parser abstürzen
     lassen — ein Totalausfall für genau das Kernfeature "große XML-Dateien", das explizit
     gefordert war. **Fix**: `Uint32Array` statt `Array` (keine Holey/Packed-Transition, zudem
     kompakter).
  2. Dieselbe Funktion baute die Byte-Länge jedes Zeichens per `TextEncoder().encode(...)` PRO
     Zeichen auf — bei ~193 Mio. Zeichen (184 MB Datei) lief das nicht in vertretbarer Zeit durch
     (Abbruch nach >60s ohne Ergebnis). **Fix**: direkte Arithmetik über UTF-16-Codepunkte/
     Surrogatpaare statt Objekterzeugung pro Zeichen. Ergebnis: komplettes `parseXml` auf der
     184-MB-Datei jetzt in ca. 8s (Node/tsx, ohne Bundling-Optimierung), korrekte Knotenzahl.
  Beide Fixes committet, alle 52 Kern-Tests weiterhin grün, `tsc --noEmit` fehlerfrei.
- **Verifikationsstatus**: `cargo check` und `tsc --noEmit` sauber für Rust- und TS-Seite.
  Vom PO live bestätigt: Baumansicht funktioniert.
- **Stolperfalle beim Start (behoben in der Doku, kein Code-Bug)**: `apps/editor/package.json`
  hat ein eigenes `"dev": "vite"`-Skript, das NUR den Vite-Server ohne Tauri-Fenster startet.
  Wird die resultierende URL (`localhost:1420`) dann in einem normalen Browser statt im
  Tauri-Fenster geöffnet, fehlt `window.__TAURI_INTERNALS__` und jeder `invoke()`-Aufruf
  (z.B. beim Klick auf „Datei öffnen") schlägt mit `Cannot read properties of undefined
  (reading 'invoke')` fehl. **Richtig ist `npm run dev` im Projekt-Wurzelverzeichnis** (startet
  Tauri inkl. eingebettetem Vite). In README.md und AGENTS.md als Warnung ergänzt.
- **Noch offen für AP3+**: Editieren ist noch nicht verdrahtet (Baum ist reine Anzeige), Attribute
  werden zwar angezeigt aber nicht editierbar, kein Kontextmenü, keine Pfad-Kopieren-UI.

## AP1 — Modellkern (abgeschlossen)

`packages/core` steht vollständig, headless getestet, 52/52 vitest-Tests grün, `tsc --noEmit`
fehlerfrei (in `packages/core` und `apps/editor`).

- **Modell** (`src/model/`): `DocNode` (gemeinsamer Baum für XML+JSON), `JaxelDocument`.
- **CommandBus** (`src/commands/`): Undo/Redo, `createCompositeCommand`, sechs Mutations-Commands
  (rename, set-value, set-attribute, insert/remove/move-node).
- **XML** (`src/format/xml-import.ts`, `xml-export.ts`): selbstgebauter Pull-Parser mit exakten
  Byte-Offsets (UTF-8-korrekt), Entity-Dekodierung, CDATA/Kommentare/PIs werden toleriert aber
  nicht modelliert, Namespace-Präfixe bleiben als Text erhalten. `serializeXmlMinimal` kopiert
  unveränderte Knoten byte-genau aus dem Original, geänderte werden aus dem Modell neu gebaut.
  Bekannte V1-Einschränkung: echter Mischinhalt (Text + Kindelemente gemischt) wird nicht als
  eigener Knotentyp abgebildet (dokumentiert im Code).
- **JSON** (`src/format/json-import.ts`, `json-export.ts`): eigener Parser (kein `JSON.parse` als
  Wahrheit, da das Zahlen-Rohtext und Objekt-Key-Reihenfolge verfälschen könnte). Wurzel-Sonderfälle
  (Einzel-Key, Multi-Key, nackter Array/Primitivwert) sauber gelöst und getestet. **Bekannte
  Einschränkung** (siehe `docs/entscheidungen.md`, Eintrag 2026-07-17): Arrays mit genau einem
  Element sind von einem nackten Einzelwert nicht unterscheidbar; leere Arrays als Property-Wert
  verlieren beim Speichern ihren Schlüssel. Bewusst in Kauf genommen (Konsequenz aus Entscheidung #4).
- **Pfade** (`src/format/path.ts`): `computePaths` liefert indizierten (`a[0].b`) und statischen
  (`a.b`) Pfad; Index nur unter gleichnamigen Geschwistern, keine `[0]` bei eindeutigen Namen.
- **Suche** (`src/search/search.ts`): `findAll`/`replaceAll` über Name/Wert/Attribute, Regex
  optional, case-insensitive per Default.
- **Korrektheitsfix während der Integration**: Die Mutations-Commands haben ursprünglich nur das
  `byteRange` des jeweils geänderten Knotens gelöscht. Da `serializeXmlMinimal` die Rekursion
  abbricht, sobald ein *Vorfahre* noch ein gültiges `byteRange` trägt (Vorfahre = "hier hat sich
  nichts geändert"), hätte das tief verschachtelte Änderungen beim minimal-invasiven Speichern
  still verschluckt. Behoben: alle Commands nehmen jetzt eine `ancestors`-Kette entgegen und
  invalidieren `byteRange` bis zur Wurzel (`src/commands/byte-range.ts`). `search.ts::replaceAll`
  hatte denselben Fehler (Knoten mutiert, `byteRange` nicht gelöscht) — ebenfalls behoben.
- **Arbeitsweise**: XML-Mapping, JSON-Mapping, Pfadberechnung und Suche wurden an vier parallele
  Subagenten delegiert (je eigene Dateien, eigene Tests, harte Erfolgskriterien). Modellkern,
  CommandBus, Mutations-Commands und die Integration/Review (inkl. des obigen Korrektheitsfixes)
  kamen aus dem Hauptkontext.

## AP0 — Gerüst & Doku (abgeschlossen)

- Monorepo mit npm-Workspaces angelegt (`packages/core`, `apps/editor`).
- `docs/architektur.md`, `docs/entscheidungen.md`, dieses Statusdokument, `docs/benutzerhandbuch.md`
  angelegt.
- Referenz-Screenshots vom Easy XML Editor nach `assets/screenshots/` verschoben.
- Git-Repo initialisiert (Branch `main`).
- Tauri-2-App (`apps/editor`) inkl. Rust-Backend (`read_text_file`/`write_text_file` mit
  Encoding-Erkennung über `encoding_rs`, BOM + XML-Deklaration), Theme (Petrol/Navy, an
  profiforms-CI/xdp-designer angelehnt), i18n-Grundgerüst (de/en, Browser-Sprache als Default).
  Platzhalter-Icon generiert (`src-tauri/icons/`, später durch echtes Branding ersetzen).
- **Live verifiziert**: `npm run dev` gebaut und gestartet (lokale Toolchain: Node 18.19.1, rustc
  1.97.0, webkit2gtk-4.1 vorhanden), Fenster geöffnet und per Screenshot bestätigt — dunkles Theme,
  deutsche Spracherkennung, Petrol-Akzent-Button rendern korrekt. Prozess danach sauber beendet.
## Nachtrag 2026-09-01 — Tabs: Aktivierung, Kontextmenü, Reordering und Editierbreite

Die bestätigte Tab-Verbesserung ist umgesetzt: Dateiöffnen aktiviert den geöffneten bzw. bereits
vorhandenen Tab; Tabs sind per Drag & Drop mit halbtransparentem Ghost verschiebbar. Das neue
Tab-Kontextmenü bietet Schließen einzelner, aller, linker, rechter und aller übrigen Tabs sowie
Dateipfad kopieren und Parent-Ordner öffnen. Unbenannte Tabs deaktivieren die beiden Dateiaktionen.
Die Aktionen wirken auch auf Fokus-Tabs; die Sitzung speichert weiterhin die Vollansichts-Reihenfolge
und den aktiven Tab. Beim Schließen mehrerer Tabs stoppt der Ablauf sicher an der ersten
ungespeicherten Datei und öffnet die bestehende Speichern/Verwerfen/Abbrechen-Abfrage.

Zusätzlich nutzt das Inline-Feld für Elementinhalte jetzt die verfügbare Breite der Inhalts-Spalte,
ohne die Baumstruktur oder die bestehenden Enter/Escape-Regeln zu verändern. Die native
Ordneröffnung markiert die Datei unter Windows/macOS, unter Linux öffnet sie den Parent-Ordner.
Bewusste Vereinfachung: Die bestehende Close-Dialog-Komponente fragt bei einer Mehrfachaktion
weiterhin mit ihrem vorhandenen Save-all/Discard-Modell ab; eine Datei-für-Datei-Auswahl bleibt
ein separater UI-Ausbau.

## Nachtrag 2026-09-01 — Lesbarkeit: mehrzeilige Werte, Schriftgröße und Attribute-Panel

Lange Elementwerte umbrechen jetzt innerhalb der Baumansicht und werden mit variablen, gemessenen
Zeilenhöhen virtualisiert. Sichtbar sind maximal vier Zeilen; längere Werte erhalten eine
Auslassung und zeigen den vollständigen Inhalt im Tooltip. Die feste 22‑px-Schätzung bleibt für
nicht sichtbare Zeilen bestehen, damit große Dokumente weiterhin virtualisiert werden.

Die neue persistente Einstellung „Editor-Schriftgröße“ reicht von 10 bis 20 px und gilt für Baum,
Inline-Editor und Attributwerte. Das Attribute-Panel kann per Toolbar-Schalter oder `Strg+Alt+A`
ausgeblendet werden; die rechts angedockte Suche bleibt dabei erhalten. Bewusste Vereinfachung:
Die bestehende Such-/Baum-Navigation rechnet weiterhin mit der bisherigen Standardzeilenhöhe;
die normale Darstellung und das Scrollen verwenden die gemessenen Höhen.

Nach einem Sichttest wurde die Attributdarstellung nachgebessert: Lange Attribute sind nun selbst
flexibel und umbrechbar und können den freien Inhaltsbereich nicht mehr durch eine ungekürzte
Einzeilenbreite verdrängen. Auch sie werden auf vier Zeilen begrenzt und durch die variable
Zeilenhöhenmessung korrekt berücksichtigt.

Beim Bearbeiten eines Elementwerts wird jetzt ebenfalls ein vierzeiliges `textarea` mit flexiblem
Umbruch angezeigt. Damit bleibt der verfügbare Platz auch während der Eingabe erhalten; der
Namens-Editor bleibt bewusst einzeilig. Der bestehende UI-Test prüft diesen Editor-Typ.

## Nachtrag 2026-09-02 — Tab-Leiste bei Überlauf

Die Tab-Leiste verwendet bei Überlauf keinen sichtbaren nativen Horizontal-Scrollbalken mehr,
der die Tabs verdecken könnte. Ein eigener Scrollbereich mit Rand-Navigationsbuttons, horizontaler
Mausradbedienung und Auto-Scroll während Drag&Drop hält die Tabs sichtbar und verschiebbar.
Zusätzlich gibt es ab zwei Tabs eine durchsuchbare Übersicht mit Pfad, Änderungsstatus und
Einzel-Schließen. Die Tastaturkürzel `Strg+Tab`, `Strg+Shift+Tab` und `Strg+P` sind ergänzt.

## Nachtrag 2026-09-02 — Fensteraktivierung bei Dateiübergabe

Die Tauri-App aktiviert ihr Hauptfenster jetzt explizit, wenn eine gültige Datei über die
Dateiverknüpfung geöffnet wird — sowohl beim ersten Start als auch beim Weiterreichen an eine
bereits laufende Single-Instance. Das Fenster wird sichtbar gemacht, entminimiert und fokussiert;
wenn der Window Manager den Fokus nicht synchron bestätigt, wird eine Aufmerksamkeit-Anforderung
ausgelöst. Always-on-top wird bewusst nicht verwendet. Ungültige Pfade lösen keine Aktivierung
aus; mehrere gültige Pfade werden unverändert über die bestehende Queue verarbeitet.

## Nachtrag 2026-09-02 — Korrekturen nach Release 0.7.0

Die Dateiübergabe beim Start ist jetzt gegenüber der Sitzungswiederherstellung priorisiert:
übergebene Dateien werden erst nach Abschluss der Wiederherstellung und anschließend
sequenziell geöffnet, sodass die zuletzt per Doppelklick angeforderte Datei zuverlässig aktiv
bleibt. Zusätzlich sitzt das Schließen-`x` mit flexiblem Abstand am rechten Rand jedes Tabs.
Bewusste Vereinfachung: Die Aktivierungsreihenfolge gilt für die Dateiübergabe-Queue; manuelle
Klicks während des Öffnens werden nicht künstlich blockiert.

## Nachtrag 2026-09-04 — Inline-Editor wächst nur bei Bedarf

Das Inline-Textarea für Elementwerte startet wieder mit einer Zeile und wächst während der Eingabe
anhand des tatsächlichen Inhalts automatisch bis maximal vier Zeilen. Längere Inhalte bleiben in
der Box scrollbar. Die bestehende Mehrzeilenbearbeitung und die Enter/Escape-Regeln bleiben erhalten;
der Namens-Editor bleibt einzeilig.

## Nachtrag 2026-09-11 — Live-Suche ab drei Zeichen

Die Suche aktualisiert Trefferliste und optionalen Baumfilter nun automatisch beim Tippen und
beim Einfügen aus der Zwischenablage, sobald der Suchbegriff mindestens drei Zeichen umfasst.
Unterhalb dieser Grenze werden alte Treffer entfernt. Suchoptionen sowie Änderungen am Dokument
lösen ebenfalls eine erneute Suche aus. Der erste Treffer wird markiert, aber erst durch Enter
oder einen Klick im Baum angesprungen; bei einem ungültigen Regex bleiben die letzten gültigen
Treffer erhalten und die Fehlermeldung wird angezeigt.

Bewusste Vereinfachung: Die Suche wartet 150 ms nach der letzten Eingabe, um bei großen Bäumen
keine Suche für jedes einzelne schnell eingegebene Zeichen auszuführen. Verifiziert mit
`npm test` (Core 259/259, Editor 269/269) und `npm run typecheck` (Core und Editor sauber).

## Nachtrag 2026-09-14 — Bestätigtes Kollegenfeedback (Planung)

Das Feedback zur Desktop-Reife wurde per Grilling konkretisiert: Für die portable Windows-Tauri-
Version soll „Logdatei öffnen“ Datei, ersatzweise Ordner und bei Fehlern den Zielpfad melden. Die
Liste „Zuletzt geöffnet“ erhält eine einstellbare Anzahl von 0 bis 50 (Standard 8); 0 leert und
verbirgt sie. Der deutsche Base64-Menütext wird auf „Base64 dekodieren“ vereinheitlicht. Für den
Baum kommen „Alles aufklappen“/„Alles zuklappen“ für die aktuelle sichtbare Wurzel hinzu, mit
NumPad `*` und NumPad `/` nach dem Spooler-Vorbild. Eine freie Kürzelbelegung bleibt bewusst ein
separates späteres Arbeitspaket.

Bewusste Vereinfachungen: Es gibt zunächst keine eigene Löschaktion für den Verlauf und keine
Shortcut-Einstellungsoberfläche. Offener Punkt: Das konkrete Nichtöffnen der Logdatei unter
Windows muss in der portablen Tauri-Version reproduziert werden, bevor die Ursache behoben wird;
die bestehende Implementierung ist bisher nur durch UI-Tests, nicht durch echtes Windows-
Standardprogramm-Öffnen abgesichert.

## Nachtrag 2026-09-14 — Kollegenfeedback umgesetzt

Die geplanten Punkte sind umgesetzt und durch Editor-Tests sowie Typecheck abgesichert: Die
Verlaufslänge ist in den Einstellungen konfigurierbar und wird bei `0` sofort geleert; der
deutsche Base64-Menütext ist vereinheitlicht. „Alles aufklappen“ und „Alles zuklappen“ wirken im
aktuellen sichtbaren Baum (inklusive Fokusansicht) und sind über das Ansichtsmenü sowie NumPad `*`
und `/` erreichbar. Die Logdatei-Auflösung berücksichtigt die Dateinamensvarianten bestehender
Installationen. Ein echter Windows-Lauf mit der portablen Version steht weiterhin aus.

## Nachtrag 2026-09-14 — Release 0.7.3

Die Änderungen aus dem Kollegenfeedback sowie die zuvor unter „Unreleased“ gesammelten Embedded-
Verbesserungen sind als Version 0.7.3 vorbereitet. Root-Paket, Editor-Paket und Tauri-Konfiguration
sind auf 0.7.3 synchronisiert; der Release-Workflow prüft diese Werte gegen den Tag. Tests,
Typechecks, Produktionsbuild und `cargo check` wurden vor dem Release ausgeführt. Der Windows-
Portable-Build wird vom Tag-Workflow auf `windows-latest` erzeugt und kann hier nicht lokal
ausgeführt werden.

## Nachtrag 2026-09-15 — Portable Datenpfade

Die portable Windows-ZIP enthält neben `jaxel.exe` jetzt die Markierungsdatei
`jaxel.portable`. Erkennt Jaxel diese Datei beim Start, verwendet es das
Verzeichnis der EXE als WebView-Datenverzeichnis und als Logordner. Dadurch
bleiben Einstellungen, sonstige WebView-Daten und die Logdatei im portablen
Verzeichnis; installierte Varianten verwenden weiterhin die normalen
Windows-AppData-Pfade. Die portable Markierung ist nötig, weil beide Varianten
bislang denselben EXE-Namen verwenden.

## Nachtrag 2026-09-24 — Baumaktionen im Core (Architektur-Review, Kandidat 2)

Die Entscheidung, ob eine Baumaktion (CONTEXT.md) erlaubt ist, und der Bau ihres Commands liegen
jetzt in `packages/core/src/commands/tree-actions.ts` (`treeActionBlocker`, `planTreeAction`,
`isInsideComment`); `App.tsx` ruft nur noch `runTreeAction` auf und übernimmt Auswahl,
Aufklappen und Inline-Editor aus dem Plan. Dabei behoben: `Strg+V` hinter einer Zeile im
auskommentierten Teilbaum und „Kind anlegen“/„Kommentar als Kind“ unter einem Kommentar fügten
Knoten ein, die beim Speichern verloren gingen. Neue Node-Tests: `packages/core/tests/tree-actions.test.ts`
(31 Fälle); zwei neue UI-Tests in `App.test.tsx` belegen die behobenen Lücken. Sichtbar geändert:
„Einfügen“ ist im Kontextmenü ohne Auswahl bzw. im Kommentar ausgegraut, die Menüleiste graut
„Kind hinzufügen“/„Geschwister hinzufügen“ im Kommentar aus.

Offene Punkte: (1) CONTEXT.md nennt Kommentarknoten „verschiebbar“, das Ziehen einer
Kommentarzeile war aber schon vorher gesperrt und bleibt es — PO-Entscheidung nötig, ob
Kommentare per Drag&Drop verschiebbar sein sollen. (2) Das Attribute-Panel zeigt für Knoten im
Kommentar weiterhin Eingabefelder; Änderungen werden verworfen statt die Felder zu sperren
(unverändertes Verhalten, reine UI-Frage). Nicht in `npm run dev` ausprobiert: die Session läuft
in einem Container ohne Desktop, Nachweis über die Browsertests in Chromium.

## Nachtrag 2026-09-24 — Workspace ohne React (Architektur-Review, Kandidat 1)

Die Dokument- und Tab-Verwaltung liegt jetzt in der React-freien Klasse `Workspace`
(`apps/editor/src/state/workspace.ts`); `useJaxelDocuments` in `document-store.ts` ist nur noch
der Adapter über `useSyncExternalStore`. Typen und Helfer (`OpenDocumentState`, `TabState`,
`tabKey`, `formatOfExtension`, `serializeForSave`) sind mit umgezogen. Neue Node-Tests
`workspace.test.ts` (21 Fälle) mit einem In-Memory-Host decken Öffnen/Deduplizieren,
Tab-Schließen und Nachbarwahl, Fokus-Tab-Verschmelzen, Speichern (inkl. der Regressionen
„Byte-Offsets nach dem Speichern“ und „Save-Epoche“, gegengeprüft per absichtlich eingebautem
Defekt), Speichern unter, VS-Code-Speicherbestätigung, Neuladen mit Pfad-Auflösung und
Konvertieren ab. Alle 276 bestehenden Editor-Tests liefen ohne Anpassung durch.

Bewusste Vereinfachungen: `App.tsx` nutzt weiterhin den Hook in unveränderter Form; die
Host-Injektion über React-Context (Kandidat 4) und das Modul für externe Dateiänderungen
(Kandidat 3) sind nicht Teil dieses Pakets. Einzige Verhaltensänderung: Öffnen einer bereits
geladenen Datei parst sie nicht mehr erneut (vorher geparst und verworfen).

Offen: Der Kompatibilitätszweig in `App.tsx` (`host.onSaved` ohne Text, ältere
Extension-Versionen) ruft weiterhin nur `markSaved()` auf; `isDirty` im Snapshot bleibt dort bis
zum nächsten Command auf `true` stehen (Verhalten unverändert). Nicht in `npm run dev`
ausprobiert (Container ohne Desktop); Nachweis über die Browsertests in Chromium.

## Nachtrag 2026-09-24 — Kommentare ziehen, Attribute im Kommentar schreibgeschützt

Beide offenen Punkte aus „Baumaktionen im Core“ nach PO-Entscheidung umgesetzt (siehe
`docs/entscheidungen.md`): Kommentarzeilen lassen sich per Drag&Drop verschieben; Zeilen im
Kommentar sind nicht mehr `draggable`, und die Drop-Anzeige nutzt die Core-Regel
`moveTargetBlocker`. Das Attribute-Panel erhält `readOnly`, gesteuert über
`treeActionBlocker(…, "set-attribute")`. Tests: drei neue UI-Tests in `App.test.tsx` (vorher rot),
drei neue Core-Fälle in `tree-actions.test.ts`. Nicht in `npm run dev` ausprobiert (Container
ohne Desktop).

## Nachtrag 2026-09-25 — App-Aktionen (Architektur-Review 2, Kandidat 1)

Neue Tabelle `apps/editor/src/actions.ts` (20 App-Aktionen) mit Node-Test `actions.test.ts`
(Beschriftung in beiden Sprachen vorhanden, keine doppelten Kürzel, Aktiv-Regeln). Menüleiste,
Kontextmenü und Toolbar erzeugen ihre Einträge über `actionProps(id)`, die Tastatur leitet alle
Tabellen-Aktionen über `runAction(id)`. Behoben (zwei UI-Tests, vorher rot): „Suchen“ in Toolbar
und Menü bei rechts angedockter Suche, „Knoten kopieren“ in der Menüleiste bei Mehrfachauswahl.
`App.tsx` schrumpft um 50 Zeilen (1752 → 1702).

Bewusst nicht Teil: die Kommentar-Menüeinträge (nur im Kontextmenü, mit eigenem Tooltip-Grund)
und „Fokus hier öffnen“/„Base64 dekodieren“ (nur ein Einstieg). Nicht in `npm run dev`
ausprobiert (Container ohne Desktop).

## Nachtrag 2026-09-25 — Schließen-Plan im Workspace (Review 3, Kandidat 1)

Datenverlust beim Schließen mehrerer Tabs behoben (siehe `docs/entscheidungen.md`): neue
Workspace-Methoden `planClose`/`closeTabs`, `closeTabSet` in `App.tsx` fragt einmal für alle
geänderten Dokumente. Tests: vier Node-Fälle in `workspace.test.ts`, zwei UI-Tests in
`App.test.tsx` (gegen den alten Code rot, gegengeprüft).

## Nachtrag 2026-09-25 — Nichts läuft hinter einem Dialog (Review 3, Kandidat 2)

`visibleDialog` ersetzt `otherDialogOpen`/`modalDialogOpen` (jetzt inkl. Konvertieren-Dialog),
`ActionContext.modalOpen` sperrt alle App-Aktionen, die Tastatur kehrt hinter einem Dialog sofort
zurück. Tests: zwei UI-Tests (vorher rot), ein Node-Fall in `actions.test.ts`.

## Nachtrag 2026-09-25 — Stabile Tab-Identität (Review 3, Kandidat 3)

`TabState.id` (Workspace), Ansichtsspeicher/Tab-Wechsel-Effekt/Suchpanel in `App.tsx` daran
gebunden, `captureViewSegments`/`applyResolvedViews` lösen bei Neuladen und Konvertieren alle Tabs
des Dokuments neu auf. Tests: vier Node-Fälle, zwei UI-Tests (vorher rot).

## Nachtrag 2026-09-25 — Ein Dokument pro Pfad (Review 3, Kandidat 4)

`Workspace.closeReplacedDocument` schließt nach „Speichern unter“/Konvertieren ein anderes offenes
Dokument am Zielpfad (PO-Entscheidung, siehe `docs/entscheidungen.md`). Tests: zwei Node-Fälle,
ein UI-Test (vorher rot). Bewusste Vereinfachung: Die gemerkte Ansicht der dabei geschlossenen
Tabs bleibt in `App.tsx` als verwaister Eintrag im Speicher (klein, nur bis zum Neustart).

Offen aus Review 3: Kandidat 5 (VS-Code-Anbindung an das Host-Dokument binden) und die
fest verdrahteten deutschen Texte (Invariante #7) sind nicht Teil dieses Pakets.

## Nachtrag 2026-09-25 — Kodierung byte-genau (Review 4, Kandidat 1)

`io.rs`: eigenes `encode` (UTF-16 mit BOM, UTF-8-BOM erhalten), `DecodedFile.bom`, Deklaration
wird nur noch als Deklaration gelesen; `lib.rs` reicht `bom` durch (`write_text_file` nimmt es
optional); `host.ts`/`workspace.ts` führen es am Dokument mit. Tests: sechs neue Rust-Tests
(fünf Rundreisen, vier davon vorher rot, darunter der zusätzlich gefundene Latin-1-Fehler) und
zwei Node-Fälle.

**Einschränkung der Prüfung:** Die Rust-Tests liefen über ein Hilfsprojekt, das `io.rs` per Pfad
einbindet — der Tauri-Crate selbst lässt sich in dieser Umgebung nicht bauen (keine
WebKit-Bibliotheken). `lib.rs` ist deshalb nur syntaktisch geprüft (`rustfmt --check`), nicht
kompiliert: vor dem Release `cargo test`/`cargo check` lokal laufen lassen.

## Nachtrag 2026-09-25 — Unterbaum-Anker der Suche (Review 4, Kandidat 2)

`searchScopeNode` in `App.tsx` statt `selectedRow` für „Nur im ausgewählten Unterbaum“. Test: ein
UI-Test (vorher rot), der auch „Alle ersetzen“ in diesem Zustand prüft.

## Nachtrag 2026-09-25 — Fehler beim Öffnen/Neuladen melden (Review 4, Kandidat 3)

`openPath` fängt und meldet, Drop nutzt `openPathRef`, `performReload` fängt und meldet. Neue
i18n-Schlüssel `open.failed`, `reload.failed`. Tests: zwei UI-Tests (vorher rot).

## Nachtrag 2026-09-25 — Neu-laden-Frage am Dokument (Review 4, Kandidat 4)

`reloadPrompt` hält `{ commandBus }` statt `{ filePath }`; ein Effekt verwirft die Frage, sobald
ihr Dokument fehlt. Test: ein UI-Test (vorher rot). Die Bindung lebt in `App.tsx`, nicht im
Workspace: Die Frage ist UI-Zustand, und die CommandBus-Identität reicht für die Zuordnung.

## Nachtrag 2026-09-25 — VS-Code-Modus an das Host-Dokument gebunden (Review 4, Kandidat 5)

`hostDoc` statt `activeDoc` für die VS-Code-Verbindung, „Als neuen Tab öffnen“ im VS-Code-Modus
ausgeblendet, kein Fokus-Check dort, `App({ host })` injizierbar. Neue Testdatei
`App.vscode.test.tsx` mit nachgebautem VS-Code-Host (drei Tests, zwei davon vorher rot). Dazu die
Tastatur-Ref (siehe `docs/entscheidungen.md`): danach drei vollständige Testläufe grün; dass der
sporadische Fehlschlag damit sicher weg ist, ist nicht beweisbar, die gefundene Ursache ist
behoben.

## Nachtrag 2026-09-25 — i18n-Invariante (Review 4, Kandidat 6)

`hostErrorMessage` + Fehlercodes in `lib.rs`/`host.ts`, neue Schlüssel `error.*`, `vscode.*`,
`base64.handedToVscode`, `document.untitled`; `untitled-N` + `untitledNumber` im Workspace,
`untitledNames` für `TabBar`. Tests: drei Node-Fälle in `errors.test.ts`, ein UI-Test auf Englisch
(vorher rot). Ein Scan nach deutschen String-Literalen außerhalb von i18n findet nur noch
Kommentare. `lib.rs` nur syntaktisch geprüft (siehe Kandidat 1).

Offen aus Review 4, bewusst nicht umgesetzt (unter der Latte, keine Fehler belegt oder bewusste
Entscheidungen berührt): `open_log`-Rückfall auf eine beliebige `.log`-Datei (geht über 14.09.
hinaus, PO-Frage), manuelles Neuladen ohne `canCommit`, „Meine Version behalten“ merkt ggf. einen
neueren Dateistand, Fokus-Prüfung kurz vor dem eigenen Speichern, Core-Parsefehler nur Englisch.

## Nachtrag 2026-09-25 — Codec für XML-Zeichendaten (Review 5, Kandidat 2)

Neues Modul `xml-chars.ts`; `decodeEntities`/`escapeText`/`escapeAttr` ersetzt. Tests:
`tests/xml-chars.test.ts` (fünf Fälle, zwei vorher rot; der Klartext-Fall sichert, dass der neue
Schreiber nichts zur Referenz macht).

## Nachtrag 2026-09-25 — JSON-Werttyp (Review 5, Kandidat 1)

`jsonTypeAfterEdit` in `commands/set-value.ts`, genutzt von `tree-actions.ts` und
`replace-all.ts`. Tests: `tests/json-value-type.test.ts` (sieben Fälle, fünf vorher rot).

## Nachtrag 2026-09-25 — XML-Namensregel beim Bearbeiten (Review 5, Kandidat 3)

`invalid-name` in `tree-actions.ts`, `format`-Parameter + `skippedInvalidNames` in
`createReplaceAllCommand`, Meldungen `edit.invalidXmlName`/`search.skippedInvalidNames`. Tests:
`tests/xml-names-on-edit.test.ts` (fünf Fälle, drei vorher rot), ein UI-Test (vorher rot).

## Nachtrag 2026-09-25 — Kodierung beim Konvertieren (Review 5, Kandidat 4)

`conversionEncoding` in `workspace.ts`. Tests: zwei Workspace-Fälle (beide vorher rot); der
`InMemoryHost` merkt sich jetzt auch die geschriebene Kodierung.

## Nachtrag 2026-09-25 — Deklariertes UTF-16 ohne BOM (Review 5, Kandidat 5)

`io.rs`: UTF-16-Label aus der Deklaration → UTF-8. Test: ein Rust-Test (vorher rot), gelaufen über
das Hilfsprojekt wie bei Review 4 (Tauri-Crate hier nicht baubar).

Offen aus Review 5 (unter der Latte): Kommentartext mit „-“ am Ende ergibt `<!--x--->`; die
„--“-Regel steht dreimal im Code. Nicht darstellbare Zeichen in Ein-Byte-Kodierungen landen als
`&#NNNN;` auch in Kommentaren/Namen. `&#10;` in Attributen wird als echter Zeilenumbruch
geschrieben. Lese-/Schreibfehler beim Speichern erscheinen als rohe Betriebssystem-Meldung.

## Nachtrag 2026-09-25 — Kommentartext wohlgeformt

`isValidCommentText` in `comment.ts`, genutzt von `tree-actions.ts` (neuer Sperrgrund
`invalid-comment-text`, ersetzt beim Bearbeiten `contains-double-hyphen`) und `replace-all.ts`;
i18n-Schlüssel `comment.doubleHyphenRejected` → `comment.invalidText`. Tests:
`tests/comment-text.test.ts` (drei Fälle, vorher rot).


## Nachtrag 2026-09-25 — Sechstes Architektur-Review (nur Strong), alles umgesetzt

Drei Sub-Agents (Format-Layer, Commands, Editor/Tauri) haben mit ausgeführten Proben gesucht; A, C1
und E wurden zusätzlich unabhängig nachgestellt. Jeder Fix hat einen vorher roten Test.

- **A — Byte-Bereiche wieder eingehängter Teilbäume** (`command-bus.ts`, `byte-range.ts`): Ein
  Knoten, der während eines Speicherns nur im Undo-Verlauf lag (gelöscht, ersetzter Kommentar,
  Duplikat), behielt Bereiche in den alten Dateitext; nach Rückgängig/Wiederholen schrieb das
  nächste Speichern kaputtes XML. Der CommandBus merkt sich je Command die Save-Epoche seines
  letzten Laufs und entfernt bei Undo/Redo die Bereiche aller Teilbäume, die neu unter einem
  Knoten der `byteRangeChain` hängen, wenn seither gespeichert wurde. `syncByteRangesAfterSave`
  verwirft bei Strukturabweichung alle Bereiche (nächstes Speichern baut aus dem Modell), statt
  mittendrin zu werfen. Tests: `tests/reattached-byte-ranges.test.ts` (vier, vorher rot).
- **B — Kommentartext leitet Kinder neu ab** (`set-value.ts`, `parseCommentedOutSubtree` jetzt
  exportiert): Tests `tests/commented-subtree-edit.test.ts` (drei von vier vorher rot).
- **C — ehrlicher Dirty-Stand**: (1) `CommandBus.execute` verschmilzt nie in einen Eintrag auf oder
  unter der gespeicherten Tiefe (Test in `coalescing.test.ts`). (2) `Workspace.commitSaved` nimmt
  die Revision, zu der serialisiert wurde; hat sich das Dokument während des Schreibens geändert,
  wird nur der Dateistempel übernommen, das Dokument bleibt geändert und das nächste Speichern
  schreibt alles. Gilt auch für `acknowledgeSaved` (VS Code). **Annahme:** Die Extension sendet in
  `saved` die Revision zurück, die sie mit `currentContentResponse` bekommen hat; sendet sie
  keine, bleibt das alte Verhalten. Zwei Workspace-Tests (vorher rot).
- **E — JSON-Array-Markierung** (`DocNode.jsonArray`, siehe `entscheidungen.md`): Tests
  `tests/json-array-marker.test.ts`. Bewusste Vereinfachung: Wird ein anders benannter Knoten in
  ein markiertes Array gezogen, zählt er als weiteres Element (sein Name geht in JSON verloren) —
  vorher war das Ergebnis ebenfalls verlustbehaftet, nur anders.
- **D — `has-value`** (`tree-actions.ts`, PO-Entscheidung „sperren“): Tests
  `tests/value-xor-children.test.ts`; der UI-Test zu Strg+Shift+Plus nutzt jetzt ein Element mit
  Kindern, ein neuer UI-Test prüft die Sperre am Blatt mit Text. Die Aktion ist ausgegraut, ohne
  eigenen Tooltip (wie bei `read-only`).
- **F — windows-1252-Rückfall** (`io.rs`): zwei Rust-Tests, gelaufen über das Hilfsprojekt (Tauri-
  Crate hier nicht baubar). `rustfmt --check` meldet in `io.rs` schon vor dieser Änderung
  Abweichungen; CI prüft das nicht.
- **G — Prüfung beim Tab-Wechsel** (`App.tsx`): dieselbe Prüfung wie beim Fensterfokus, sobald ein
  schon offenes Dokument aktiv wird (frisch geöffnete nicht — sie wurden gerade gelesen). Ein
  UI-Test (vorher rot); der Test zum veralteten Prüfergebnis antwortet jetzt je Pfad.
- **H** — Undo einer Attribut-Entfernung setzt die alte Position (`set-attribute.ts`); die
  Namenssuche übergeht erfundene Namen (`#comment`, synthetisches `$root` samt geerbtem Namen der
  Array-Elemente), `search.ts`. Tests `attribute-order-undo.test.ts`,
  `invented-names-search.test.ts`.

Offen aus Review 6 (unter der Latte): Änderungsmarker zeigen Verschiebungen nicht, ein Grabstein
kann nach einer Verschiebung verschwinden (`diff.ts`); Groß-/Kleinschreibung-ignorierendes Ersetzen
mit längenändernder Kleinschreibung („İ“); CDATA-Inhalt in Entity-Form wird beim Neuaufbau des
Elements verändert; JSON→XML kann Steuerzeichen/Entity-förmigen Text nicht wohlgeformt schreiben;
Parser akzeptiert Inhalt nach dem Wurzelelement und doppelte Attribute; relativer Startpfad beim
ersten Start (`lib.rs`); Schließen-Dialog + Konvertieren-Dialog gleichzeitig mit Erfolgsmeldung
ohne Schreiben.

## Nachtrag 2026-09-16 — Portable-Erkennung wie beim XDP-Designer

Die portable Windows-ZIP enthält jetzt `jaxel-portable.exe` statt `jaxel.exe` plus
`jaxel.portable`. Der `-portable.exe`-Suffix ist damit die alleinige Kennzeichnung des
Portable-Modus; die bisherige Markerdatei wird nicht mehr unterstützt. Einstellungen,
WebView-Daten und Logdatei bleiben bei einem beschreibbaren EXE-Verzeichnis weiterhin dort.

Beim Start prüft Jaxel die Schreibbarkeit des EXE-Verzeichnisses. Bei einem schreibgeschützten
Verzeichnis fällt die Sitzung vollständig auf den normalen AppData-Datenpfad zurück und zeigt
eine Statusmeldung an. Ein Wechsel des WebView-Datenpfads während einer laufenden Sitzung findet
nicht statt. Linux-Pakete und der VS-Code-Modus bleiben unverändert.

## Nachtrag 2026-09-25 — README als Projektseite

Auf Wunsch des PO: `README.md` beschreibt jetzt, was Jaxel ist, die Funktionen, die Varianten
(AppImage, deb, rpm, Windows-Installer, Windows-portable, VS-Code-Einbettung) mit den Dateinamen
aus den GitHub-Releases, die Installation je Variante, Entwicklung, lokales Bauen und das
Veröffentlichen eines Releases. Die Dateinamen sind gegen das Release v0.8.0 geprüft. Offen:
Es gibt keine Lizenz (auch `Cargo.toml` hat `license = ""`); die README sagt das ausdrücklich.
Die Bilder unter `assets/screenshots/` zeigen den Easy XML Editor, nicht Jaxel, und wurden deshalb
nicht eingebunden; ein echter Jaxel-Screenshot fehlt noch.

## Nachtrag 2026-09-25 — UI-Wünsche umgesetzt

Per Grilling wurden das Wertefeld mit Kopieraktion im rechten Panel, blockweises Duplizieren
ausgewählter Geschwister, zwei Toolbar-Aktionen zum Einfügen, das asymmetrische Auf-/Zuklappen
und die Bearbeitung leerer Blattelemente spezifiziert und umgesetzt. Der Panel-Wert wird über den
CommandBus geändert und bleibt beim Tippen ein Undo-Schritt. Normale Container zeigen kein
Wertefeld; die Core-Aktion sperrt Wertänderungen an Knoten mit Kindern entsprechend der
Wert-XOR-Kinder-Regel. Kommentare behalten ihre Texteingabe. Duplikate mehrerer Geschwister landen
als geordneter Block hinter der Auswahl; verschiedene Eltern sind nicht unterstützt. Die
Tastenkürzel bleiben trotz des möglichen Konflikts im eingebetteten VS-Code-Modus erhalten.
Toolbar-Buttons, Klickverhalten und Doppelklick für leere Blätter entsprechen dem abgestimmten
Umfang. Handbuch und Entscheidungslog sind aktualisiert. Verifiziert: Core- und Editor-Tests
(345 + 350 bestanden), `npm run typecheck` und Root-`npm run dev` (Vite und Tauri-Prozess sind
gestartet). Graphify wurde inkrementell aktualisiert (1.289 Knoten, 2.719 Kanten); eine falsche
AST-Selbstkante für `host.destroyWindow()` wurde aus dem Graph entfernt, die Integritätsprüfung
findet keine offenen Endpunkte oder Selbstkanten.

## Nachtrag 2026-09-25 — Wertabstand bei Attributen

Ein Browser-Regressionstest reproduzierte den großen Abstand bei einem kurzen Attribut: Bei 420 px
Zeilenbreite lagen Attributtext und Wert 170 px auseinander. Ursache war `flex-grow: 1` auf
`.tree-row__attrs`, wodurch das Attributfeld auch bei kurzem Inhalt freien Platz verbrauchte.
`flex-grow` ist jetzt 0; das Feld kann bei Bedarf weiter schrumpfen. Der gezielte Layouttest ist
grün (Abstand unter 24 px). `npm test` (345 Core- und 350 Editor-Tests), Typecheck und Root-Dev-Start
waren erfolgreich. Die separate Theme-Screenshot-Suite meldet weiter Abweichungen bei den
Kommentar-Randmarkierungen; ihre Referenzbilder zeigen diese bereits vorhandenen Streifen nicht.

## Nachtrag 2026-10-02 — Neu aus Zwischenablage und Quelltextansicht (Stufe 1)

Per Grilling abgestimmt (`docs/entscheidungen.md` 2026-10-02), beides umgesetzt.

- **Neu aus Zwischenablage**: `Workspace.newDocumentFromClipboard` (Format am ersten Zeichen,
  `NotXmlOrJsonError`), App-Aktion `newFromClipboard`, Startscreen-Button, `Strg+Shift+V` und
  `Strg+V` ohne Dokument. `CommandBus` hat die Option `hasBaseline: false`; `newDocument` mit
  übergebenem Inhalt nutzt sie (auch die Base64-Vorschau). `host.readClipboardText` liest über
  `@tauri-apps/plugin-clipboard-manager` (JS ~2.3.3 passend zu `@tauri-apps/api` 2.11, Rust
  `tauri-plugin-clipboard-manager` ~2.3), Capability `clipboard-manager:allow-read-text`;
  Rückfall auf `navigator.clipboard`. Auch `Strg+V` im Dokument nutzt jetzt diesen Weg.
- **Quelltextansicht**: `source/source-rows.ts` (Zeilenindex, Scrollgeometrie, Färbung, Pfad),
  `source/SourceView.tsx`, `sourceTextOf` in `workspace.ts`, `sourceLineOf` im Core
  (`format/source-line.ts`; `json-import` kann Startpositionen melden, `jsonSourceOffsets`).
  Aktion `toggleSourceView` (`Strg+U`), `ActionContext.sourceView`, `IconButton.pressed`.
- Tests: Core `no-baseline`, `source-line`; Editor Workspace-, Aktions-, Host-, SourceView- und
  App-UI-Tests. Core 352, Editor 382, Typecheck und `vite build` grün. Der Zeilenindex braucht für
  rund 300 MB / 3,5 Mio. Zeilen deutlich unter einer Sekunde (gemessen samt Aufbau des Testtexts).
- **Nicht geprüft**: `lib.rs` mit dem neuen Plugin ist hier nicht kompilierbar (kein WebKitGTK) —
  `cargo check` lokal nötig; ebenso der reale Klick in Tauri (Zwischenablage unter Linux/Windows,
  Scrollen in großen Dateien), weil `npm run dev` hier kein Fenster hat.
- **Bewusste Vereinfachungen**: Die Färbung arbeitet zeilenweise (ein Kommentar über mehr als
  100 000 Zeichen wird ab dort als Text gefärbt; Tags über mehrere Zeilen als Text). Markieren
  reicht nur über die gezeichneten Zeilen (plus Puffer) — für alles gibt es „Quelltext kopieren“.
  Beim Kopieren über eine geteilte lange Zeile hinweg entsteht an der Teilungsstelle ein
  Zeilenumbruch. Kürzel sind fest (es gibt keine Kürzel-Einstellungen).
- Offen (Stufe 2): Suche im Quelltext, Zeile anklicken → Knoten auswählen.


## Nachtrag 2026-10-02 — README auf die Desktop-App ausgerichtet, Understand entfernt

Auf Wunsch des PO: Die README beschreibt Jaxel als XML-Editor für den Desktop. Die VS-Code-Einbettung
und die Links auf Architektur, Entscheidungen, Status und CLAUDE.md sind raus; verlinkt bleibt das
Benutzerhandbuch. Neu sind vier Screenshots unter `docs/bilder/` (Baum mit Attributen,
Quelltextansicht, Suche im dunklen Farbschema, Startscreen). Aufgenommen mit Playwright gegen den
Vite-Dev-Server und ein nachgebildetes Tauri-Backend, Beispieldateien erfunden (Bestellung). Der Text
folgt dem Skill „stop-slop“. Der Ordner `.ua` (Understand) und der Hinweis darauf in AGENTS.md sind
entfernt.


## Nachtrag 2026-10-22 — Portable: WebView2-Runtime neben der EXE

Auslöser: Ein Kollege startete die portable ZIP unter Windows ohne installierte WebView2-Runtime
(Loader-Dialog „Could not find the WebView2 Runtime“). Kein Jaxel-Fehler, aber die Zielgruppe
(Firmen-Images) trifft es real. Auf Wunsch des PO soll sich der Nutzer die „Fixed Version“-Runtime
selbst laden und neben die EXE legen können.

- `lib.rs`: `use_bundled_webview2_runtime()` läuft ganz am Start. Nur bei `*-portable.exe` und nur
  wenn `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER` nicht schon gesetzt ist, sucht
  `find_fixed_webview2_runtime` im EXE-Ordner nach `msedgewebview2.exe` (direkt oder in einem
  Unterordner, bei mehreren gewinnt der höchste Ordnername) und setzt die Variable, die der
  WebView2-Loader selbst auswertet.
- Die ZIP bleibt klein: Die Runtime (ca. 180 MB) wird nicht mitgeliefert und nicht aus dem Workflow
  geladen. Sie hat keine Auto-Updates; das steht im Handbuch.
- Doku: README, Handbuch, Changelog.
- **Annahme/offen:** Dass der Loader die Variable ohne weitere Tauri-Konfiguration berücksichtigt,
  folgt aus der Microsoft-Doku und ist **nicht auf einem echten Windows-Rechner ohne Runtime
  getestet**. Die Suchlogik ist per Unit-Test abgedeckt (isoliert mit `rustc` geprüft, der volle
  Tauri-Build ging in dieser Linux-Umgebung ohne GTK nicht). Bewusst keine eigene Fehlermeldung
  vor dem Loader-Dialog.


## Nachtrag 2026-11-05 — Maximiert starten, Vollbild, Zoom, Bezeichner kopieren

Was: Einstellung „Fenster maximiert starten“ (Frontend ruft beim Start `maximize()`, Capabilities
`allow-maximize`, `allow-set-fullscreen`, `allow-is-fullscreen` ergänzt); `F11` schaltet Vollbild
(Host-Methoden `maximizeWindow`/`toggleFullscreen`, im VS-Code-Host No-ops, Aktion
`toggleFullscreen` nur Standalone); `Strg`+Mausrad (nicht-passiver `wheel`-Listener) und `Strg+0`
verstellen die bestehende `editorFontSize` (10–20); Aktion `copyName` („Bezeichner kopieren“,
`Strg+Alt+C`, Menü, Kontextmenü, Startseite) mit reiner Logik in `tree/node-names.ts`.
Warum: Wünsche von Marcel, Entscheidungen siehe `entscheidungen.md` 2026-11-05.
Vereinfachungen: Maximieren erst nach dem Laden des Frontends (kurzes Aufblitzen); Einstellung liegt
wie alle anderen im localStorage der WebView; Attribute sind nicht einzeln kopierbar (keine
Baumknoten); der synthetische JSON-Wurzelname `$root` wird wie angezeigt kopiert.
Annahmen: „Maximieren wie beim Designer“ = Einstellung + F11 (Designer-Code nicht einsehbar).
Offen/nicht geprüft: kein echter Tauri-Lauf (weder Maximieren noch F11 unter Windows/Linux
getestet); `cargo check` scheitert hier an fehlenden GTK-Systembibliotheken (Rust unverändert,
nur `capabilities/default.json`). `graphify`-Skill nicht vorhanden, übersprungen.

**Release per manuellem Workflow-Start (2026-11-05).** `.github/workflows/release.yml`: neuer Input
`release` (boolean); Job `check` gibt `release`/`tag` als Outputs aus, prüft bei manuellem Release
main-Branch, Versionskonsistenz und dass der Tag fehlt, und legt den Tag nach Tests/Typecheck an;
`build` nutzt diese Outputs statt `github.ref`. Warum: Agent-Sitzungen können keine Tags pushen,
siehe `entscheidungen.md`. Annahmen: Branch-Schutz/Rulesets blockieren Tag-Pushes des
`GITHUB_TOKEN` nicht. Offen/nicht geprüft: Workflow lief noch nie real (nur YAML-Syntaxcheck,
`actionlint` nicht verfügbar); `graphify`-Skill nicht vorhanden, übersprungen.

## Nachtrag 2026-12-08 — JSONL (MongoDB-Logs) nur ansehen

Was: Neues `DocFormat` `"jsonl"` (Endungen `.jsonl`/`.ndjson`, Öffnen-Dialog und Tauri-
`fileAssociations`). `packages/core/src/format/jsonl-import.ts` bildet die Zeilen wie ein
JSON-Top-Level-Array ab (Parser pro Zeile über das neue `parseJsonRecord` aus `json-import.ts`),
defekte Zeilen werden zu `$root`-Knoten mit Rohtext und `DocNode.invalidLine`. Schreibschutz über
`isReadOnlyFormat` (Core: alle Baumaktionen `read-only`, kein Alles-Ersetzen; App: Speichern/
Speichern unter/Undo/Redo gesperrt, Inline-Edit, Drag&Drop und Ersetzen-Feld weg; Workspace
schreibt nie). Neue Leiste `ui/JsonlBanner.tsx` („Schreibgeschützt (JSONL)“, „N fehlerhafte
Zeile(n)“, „Zur ersten springen“). Quelltextansicht zeigt den Dateitext, der Sprung trifft die
Dateizeile. i18n DE+EN, Doku (Handbuch, Entscheidungen, CHANGELOG).
Warum: Marcel will MongoDB-Logs ansehen und durchsuchen (`entscheidungen.md` 2026-12-08).
Vereinfachungen: Fehlertext als Tooltip der Zeile (nicht im Attribute-Panel); „Zur ersten springen“
fehlt in Fokus-Tabs und ändert einen aktiven Suchfilter nicht (die Zeile kann dann ausgeblendet
sein); die Position im Parserfehler zählt ab Zeilenanfang; Dateien werden komplett geladen, keine
Streaming-Behandlung (Dateien sind „typischerweise nicht riesig“). Whitespace-Zeilen werden per
`String.trim()` erkannt (auch Unicode-Leerraum wie NBSP zählt dann als leer).
Annahmen: Der Name des Fehlerknotens ist `$root` (nicht z. B. `$invalid`), damit `$root[n]` dem
n-ten Datensatz entspricht; Fehlerzeilen zählen dabei mit. Der Leerzeilen-Index im Quelltext-Sprung
zählt Leerzeilen mit (echte Dateizeile). „Speichern unter“ mit `.jsonl` aus XML/JSON wird mit einer
Meldung abgelehnt statt still gespeichert. Der VS-Code-Host (Erweiterung selbst liegt nicht in
diesem Repo) braucht für `.jsonl` nur eine eigene Dateizuordnung dort; im Webview ist die Logik
dieselbe (`workspace.ts`), `pickOpenFile` im VS-Code-Modus hat keinen Endungsfilter.
Offen/nicht geprüft: kein echter Tauri-Lauf (Dateidialog-Filter, `fileAssociations`, „Öffnen mit“
nicht real getestet); `cargo check` unverändert nicht möglich (Rust nicht angefasst). Toleranz für
normales JSON bleibt separat offen. `graphify`-Skill nicht vorhanden, übersprungen.


## Nachtrag 2026-12-08 — Einrückung einstellbar, aus Datei erkannt

Was: Neue Einstellung „Einrückung“ (Abschnitt „Speichern“ im Einstellungsdialog): 1–8
Leerzeichen oder Tabulator, Standard 2 (`settings-store.ts`: `indent`, `normalizeIndent`,
`indentString`; ungültige gespeicherte Werte fallen auf 2 zurück), mit Hinweistext zum Vorrang
(DE+EN). Neue reine Core-Funktion `detectIndent(text)` (`packages/core/src/format/detect-indent.ts`):
Mehrheitsentscheid Tab vs. Leerzeichen über alle eingerückten Zeilen; Breite = häufigste
Einrückungs-Zunahme (1–8) zwischen aufeinanderfolgenden nicht leeren Zeilen, bei Gleichstand die
kleinere; nur die ersten 1 Mio. Zeichen werden betrachtet; einzeilig/minifiziert/ohne eingerückte
Zeile → `null`. `JaxelDocument.indent` ist ersetzt durch `detectedIndent: string | null` (nur das
Erkannte wird gemerkt, kein Spiegel der Einstellung); `indentOf(doc, fallback)` löst beim
Serialisieren auf. `Workspace.loadDocument` erkennt beim Öffnen, Neuladen, „Neu aus
Zwischenablage“ und nach Konvertierung (aus dem geschriebenen Text); `Workspace.setDefaultIndent`
bekommt die Einstellung (über `useJaxelDocuments`), `serializeForSave`/`sourceTextOf` bekommen sie
als Parameter. Konvertierung XML↔JSON schreibt mit der Einstellung. Auch Kopieren (Fragmente) und
„Auskommentieren“ nutzen die aufgelöste Einrückung. Die Quelltextansicht regeneriert sich bei
Änderung der Einstellung. Tests: Core `tests/indent.test.ts` (Erkennung, Serialisierung 4/Tab in XML
und JSON), Workspace-Tests (erkannt gewinnt, Einstellung ohne Erkennung inkl. späterer Änderung,
neues Dokument, Konvertierung, Neuladen), Einstellungsdialog in `App.test.tsx`.
Warum: Entscheidung #1 versprach eine „konfigurierbare Einrückungsregel“; geänderte Knoten wurden
immer mit 2 Leerzeichen geschrieben, auch in Dateien mit 4er-Einrückung oder Tabs.
Vereinfachungen: Erkennung ist bewusst statistisch (Zeilen in mehrzeiligen Werten, Kommentaren und
CDATA werden nicht ausgeschlossen, nur überstimmt); Breiten über 8 werden nicht erkannt (→ `null`
bzw. Einstellung). Gemischte Dateien: Mehrheit gewinnt für alle neu geschriebenen Knoten.
Annahmen: Nach „Speichern unter“ mit Formatwechsel wird die Einrückung aus dem geschriebenen Text
neu erkannt (entspricht dann der damaligen Einstellung und ist ab da „erkannt“). JSON wird beim
Speichern weiterhin komplett neu geschrieben (kein Minimal-Invasiv-Speichern wie bei XML): eine
minifizierte JSON-Datei wird daher beim Speichern mit der Einstellung eingerückt; mit erkannter
Einrückung bleibt das Layout gleich. Bei XML bekommen unveränderte Geschwisterknoten innerhalb
neu geschriebener Eltern weiterhin ihre Zeileneinrückung aus der geltenden Einrückung (bestehendes
Verhalten); ihr Inhalt bleibt byte-genau.
Offen/nicht geprüft: kein echter Tauri-Lauf (`npm run dev`); die 7 Screenshot-Tests in
`theme-screenshots.visual.test.tsx` schlagen in dieser Umgebung auch ohne diese Änderung fehl
(Pixeldifferenzen). `graphify`-Skill nicht vorhanden, übersprungen.

## 2026-12-09 — Format erhalten: JSON minimal-invasiv, Pretty-Print als Option, „Dokument formatieren“

Was: (A) JSON wird wie XML minimal-invasiv gespeichert. `parseJson` setzt auf jedem Knoten die
`byteRange` seines Wertes (UTF-8-Bytes über die nun gemeinsame `buildByteOffsetTable` in
`format/byte-offsets.ts`); Eigenschafts-Arrays (`"a": [..]`) bekommen über `DocNode.jsonArraySource`
ihre Gesamtspanne, damit sie unberührt verbatim bleiben. Neu `serializeJsonMinimal(source, {root,
indent|null})` in `json-export.ts` (teilt Schreibcode mit `serializeJson`, das dafür auf eine
`Style`-Struktur umgebaut wurde): Knoten mit Spanne werden kopiert, die anderen neu geschrieben —
mit erkannter Einrückung, bei minifizierten Dateien kompakt (mit dem `:`/`,`-Leerzeichenstil der
Datei), mit dem Zeilenende der Datei; Leerraum vor/nach dem Wert bleibt (`jsonFrameOf`). Wurzel mit
Spanne ⇒ Quelle unverändert zurück. Offsets werden nach dem Speichern über das bestehende
`syncByteRangesAfterSave` aufgefrischt (`Workspace.commitSaved` parst nun auch JSON neu; die
Funktion zieht `jsonArraySource` mit); Invalidierung unverändert im CommandBus. (B) Einstellung
`prettyPrintOnSave` (Standard aus, Einstellungsdialog „Speichern“, DE+EN): `serializeForSave`/
`sourceTextOf` bekommen den Parameter, Speichern schreibt dann `serializeXml`/`serializeJson` (mit
Rahmen) komplett; danach merkt sich das Dokument die geschriebene Einrückung. Befehl „Dokument
formatieren“ (`createFormatDocumentCommand`, Bearbeiten-Menü, `Strg+Alt+F`, Aktion
`formatDocument`): Command mit `byteRangeChain` = alle Knoten + `detectedIndent` := Einstellung,
Undo stellt zurück; Strg+F-Handler in App.tsx ignoriert Strg+Alt+F nun. Tests: Core
`tests/json-minimal-save.test.ts` (Spannen in Bytes, unverändert byte-identisch in 11 Layouts
inkl. CRLF/Emoji/minifiziert/leere Array-Eigenschaft, Wertänderung/Einfügen/Löschen/Umbenennen/
Verschieben, mehrere Speicherzyklen, Undo nach Speichern, Formatieren-Command inkl. Undo für JSON
und XML), Workspace-Tests (Default byte-identisch inkl. BOM, minifiziert bleibt einzeilig,
Pretty-Print an ohne Änderung, Befehl dirty/Undo), App-Tests (Einstellungsdialog, Strg+S,
Menü/Kürzel, JSONL ausgegraut, Quelltextansicht), `shortcuts.test.ts`.
Warum: Kundenfeedback Marcel (siehe entscheidungen.md „2026-12-09“).
Bewusste Vereinfachungen/Grenzen: Der Leerzeichenstil neu geschriebener Container folgt der
Einrückung (mehrzeilig) bzw. dem Dateistil (kompakt) — ein einzeiliges `[1, 2]`, dessen Element
geändert wird, wird in einer eingerückten Datei mehrzeilig. Neu geschriebene Objekte schreiben ihre
Schlüssel neu (Escape-Schreibweise und Leerraum um `:` unveränderter Geschwister gehen verloren;
deren Werte bleiben verbatim). Konvention-#4-Verluste bleiben: leeres Array als Eigenschaft
(`"b": []`) und ein Ein-Element-Array mit geändertem Element werden in neu geschriebenen Eltern
nicht als Array zurückgeschrieben (unverändert bleiben sie verbatim erhalten); ein verschobener
mehrzeiliger Knoten behält die Einrückung seiner alten Stelle. XML-Pretty-Print/Formatieren
nutzt unverändert `serializeXml`: Text-Whitespace in gemischtem Inhalt / `xml:space="preserve"`
wird nicht gesondert geschützt, und XML-Zeilenenden werden im neu geschriebenen Teil LF (CRLF nur bei
JSON berücksichtigt). Annahme: „Speichern freigegeben“ war bereits erfüllt — Speichern ist nie an
den Dirty-Zustand gebunden (Menü/Toolbar/Strg+S); nur im VS-Code-Modus entscheidet VS Code über
das Speichern bei sauberem Dokument (dort bei Pretty-Print an ohne Änderung nicht geprüft). Annahme:
nach „Format“ + Speichern + Undo schreibt das nächste Speichern die ganze Datei neu aus dem Modell
(Spannen sind nach dem Speichern nicht wiederherstellbar, Save-Epoche).
Offen/nicht geprüft: kein echter Tauri-Lauf (`npm run dev`), UI nur über die Vitest-Browsertests
(Chromium); die 7 Screenshot-Tests (visual) sind vorbestehend rot. `graphify`-Skill nicht
vorhanden, übersprungen.

## 2026-12-09 — Format am Inhalt erkennen, JSONL als Ausweichweg
Was: `detectAndParseDocument` (`packages/core/src/format/detect-format.ts`, React-frei) ersetzt
`detectFormat` in `workspace.ts`: Endung `.xml`/`.jsonl`/`.ndjson` entscheidet, sonst XML bei `<`
(nicht für `.json`), sonst JSON, bei JSON-Fehler JSONL-Versuch (≥ 2 gültige Zeilen und ≥ 80 %),
sonst der ursprüngliche JSON-Fehler. `Workspace.openFile` liefert `{ sniffedJsonl }`; `openPath`
in App.tsx zeigt dann die Statusmeldung `jsonl.detected` (DE/EN). `reloadFile` erkennt neu und
tauscht bei Formatwechsel über `swapDocument(newFormat)`. Öffnen-Dialog: `log`, `txt` + Filter
„All files“. Tests: Core `detect-format.test.ts` (9), Workspace-Tests (4: mongod.log, Neuladen,
Fehler, keine Meldung bei echtem JSON/.jsonl), App-Test (Info sichtbar).
Warum: PO-Entscheidung, siehe entscheidungen.md „2026-12-09 — Grilling: Format am Inhalt erkennen“.
Bewusste Vereinfachungen: Meldung nur über `openPath` (nicht bei Sitzungswiederherstellung/
Initialdokument); Filternamen im Dialog nicht übersetzt; ein BOM im bereits dekodierten Text
(Host entfernt ihn normalerweise) bricht den JSON-Parser wie vorher, JSONL toleriert ihn.
Offen/nicht geprüft: kein echter Tauri-Lauf (`npm run dev`), der „All files“-Filter im nativen
Dialog nicht von Hand gesehen; VS-Code-Modus-Dialog (Extension-Seite) nicht angepasst.

## 2026-12-10 — Kundenfeedback 0.13.0: Kindanzahl, Baum-Einzug, Zeilennummern im Baum
Was: (1) Kindanzahl als eigenes Element `.tree-row__count` hinter dem Namen (`TreeView.tsx`, auch
Tombstone), `nowrap`/`flex: none`. (2) Baum-Einzug aus der Einstellung `indent`
(`indentChars()` in `settings-store.ts`, Tab = 4) als `--tree-indent-chars` am `.tree-view`;
`styles.css` rechnet `--indent` = Gutter + `chars * 1ch * --depth` (Padding + Drop-Indikator), die
festen `depth * 16` px sind weg; Hinweistext der Einstellung DE/EN ergänzt. (3) Einstellung
`showTreeLineNumbers` (Standard aus; Dialog „Baum“, Menü „Ansicht“ mit Häkchen — `checked` in
`ContextMenuEntry`/`MenuBar`, Action `toggleTreeLineNumbers`). Kernlogik React-frei in
`packages/core/src/format/line-index.ts` (`createTreeLineLookup`, Zeilenanfangs-Tabelle in Bytes
passend zu `byteRange`, Binärsuche; JSONL über die Datensatzzeilen).
Tests: Core `line-index.test.ts` (14: XML, JSON, JSONL, CRLF, Mehrbyte, BOM, fehlender
`byteRange`); Editor `TreeView.test.tsx` (+9: Zähler einzeilig bei 260/360/520 px, Reihenfolge,
Einzug 2/5, Skalierung mit Schrift, Twisty 14 px, Drop-Indikator, Gutter) und `App.test.tsx` (+8:
Einzug 2/5/Tab, Menü-Schalter, Einstellungsdialog, XML/JSON/JSONL-Nummern, Gutter-Breite, neue
Knoten ohne Nummer bis Speichern). Zwei bestehende Tests rechnen jetzt mit dem berechneten statt
dem Inline-Padding.
Warum: Kundenfeedback Marcel, PO-Entscheidung, siehe entscheidungen.md „2026-12-10 — Grilling:
Baum-Einzug, Kindanzahl, Zeilennummern im Baum“.
Bewusste Vereinfachungen/Annahmen: JSON-Property-Zeile = Zeile des Werts (`byteRange` ist die
Wertspanne; weicht vom Schlüssel nur bei Umbruch zwischen `"key":` und Wert ab). Ein per Drag&Drop
verschobener, sonst unveränderter Knoten behält bis zum Speichern seine alte Zeile (sein
`byteRange` bleibt gültig, weil die Datei ihn so kopiert). Knoten innerhalb eines auskommentierten
Teilbaums haben keine Nummer. Zeilen werden an `\n` gezählt (wie die Quelltextansicht).
Offen/nicht geprüft: kein echter Tauri-Lauf (`npm run dev`), nur Vitest-Browsertests (Chromium)
und ein Screenshot der Zeile; die 7 visual-Tests sind vorbestehend rot, die Themenfarben des
Gutters (`--text-2`) nicht je Theme angesehen (gleiche Variable wie die Quelltext-Zeilennummern);
`graphify`-Skill nicht ausgeführt.

## 2026-12-11 — Einstellungsdialog neu (Kategorien, passt in kleine Fenster)
Was: `SettingsDialog.tsx` komplett neu: Kopfzeile + Kategorie-Navigation (`role=tablist`, Pfeiltasten/
Home/End) + scrollender Inhalt; Zeilen mit Titel/Kurzbeschreibung/Steuerelement; Theme-Kacheln mit
Vorschau (`data-theme-preview`, in `styles.css` an die Theme-Selektoren gehängt), Sprache als
Segmented Control, Schalter, Schriftgrößen-Regler mit Wertanzeige und „Zurücksetzen“-Link. Escape,
Overlay-Klick und X schließen; Fokus-Falle, Fokus rein/zurück (Muster ReloadDialog). i18n (DE/EN):
neue Kurzbeschreibungen, `settings.indentHint` entfällt. Schmal (< 672 px) = Tab-Leiste.
Nachtrag: Der Schleier hinter Dialogen (`.settings-overlay`) kommt jetzt aus der Theme-Variable `--overlay-scrim` (hell/Terrakotta 0.35, alle dunklen Themes 0.6), damit sich der Dialog in dunklen Themes besser abhebt.
Teil B: Alle anderen Dialoge nutzen `.settings-dialog`; dort `max-width/max-height: calc(100% − 32px)` +
`overflow: auto` ergänzt und `.close-dialog__files` (max. 30vh, scrollt), `.context-menu`/`.menu-bar__dropdown` mit
`max-height` + Scroll (vorsorglich; bei 800×500 passten sie knapp: Bearbeiten-Menü 485 von 500 px).
Geprüft bei 800×500 (Playwright, gemocktes Tauri): alle fünf Menüs, About, Neues Dokument,
Kontextmenü der Baumzeile = im Fenster; Konvertieren/Reload/Base64-Vorschau/Toasts/JSONL-Banner nur per
Code-Durchsicht (kurzer Inhalt bzw. `max-height`/Breitenbegrenzung vorhanden).
Tests: neue `SettingsDialog.test.tsx` (16: Kategorien/alle Optionen, Pfeiltasten, sofortige Wirkung,
Theme-Vorschau, Escape/X/Overlay, Fokus-Falle/Rückgabe, 800×500 je Kategorie, 640 px Tab-Leiste,
Scroll bei 800×300); `App.test.tsx` wechselt vor Optionen zuerst die Kategorie (Tab-Klick), ein Text
angepasst (Pretty-Print-Hinweis).
Bewusste Vereinfachungen: Kategorie wird nicht gemerkt; keine Schalter-Rolle `switch`; die
Reglerspur ist die native Chromium/WebView-Darstellung (`accent-color`).
Offen/nicht geprüft: kein echter Tauri-Lauf (`npm run dev`), nur Vite + gemocktes Tauri in Playwright;
die 7 visual-Tests sind vorbestehend rot; `graphify`-Skill nicht ausgeführt.

## Nachtrag 2026-12-21 — Lizenz festgelegt (MIT)

Auf Entscheidung des PO steht Jaxel unter der MIT-Lizenz (`LICENSE`, Copyright „Joey“). Manifest-
Felder (`package.json` ×3, `package-lock.json`, `Cargo.toml`) und der README-Abschnitt „Lizenz“
sind nachgezogen; der offene Punkt aus dem Nachtrag 2026-09-25 ist damit erledigt. Annahme: Als
Copyright-Name genügt „Joey“ wie in der Git-Historie; der volle Name kann jederzeit ergänzt werden.
Offen: `Cargo.toml` führt `authors = ["profiforms"]`; das widerspricht der Freizeit-Urheberschaft
nicht rechtlich, ist aber missverständlich und wurde bewusst nicht ohne Rückfrage geändert.

## Nachtrag 2026-12-22 — npm-Sicherheitsmeldungen behoben

`npm audit` meldete 13 Funde (1 kritisch, 4 hoch, 8 mittel), alle in Entwicklungswerkzeugen; jetzt 0,
ohne `overrides`. vite 5 → 8, vitest samt Browser-Paketen 4 → 5, `@vitejs/plugin-react` 4 → 6,
`@types/node` in `packages/core` 18 → 22 (Peer-Vorgabe von vitest 5). Babel und browserslist sind
dadurch ganz entfallen. Zwei Testdateien importieren `page` jetzt aus `vitest/browser` (alter Pfad
entfernt). vitest 5 verlangt Node ≥ 22.12, deshalb `release.yml` und README auf Node 22. Der reine
Build läuft weiterhin auch mit Node 20 (≥ 20.19).

Geprüft: alle Tests, Typprüfung, `npm ci --ignore-scripts` + Editor-Build, gebaute Oberfläche in
Chromium mit nachgebautem Tauri- und VS-Code-Host; alter und neuer Build in allen sieben Themes
pixelgleich. Offen: kein echter Tauri-/Windows-Lauf; `release.yml` mit Node 22 lief noch nicht.
Die sieben Referenzbilder (`npm run test:visual`) waren vorher schon rot und müssen auf dem
Entwicklungsrechner neu erzeugt werden: vitest 5 nimmt sie unskaliert auf (420×132 statt 338×107).
Tauri-Pakete bewusst nicht angehoben (müssen zur Rust-Seite passen, keine Funde). Merge nach `main`
erst nach Veröffentlichung von vscode-tci 1.46.0 (dessen Pipeline baut den neuesten Jaxel-Stand
gegen eine feste Prüfsumme).

## Nachtrag 2026-12-22 — Bildvergleich auf GitHub

Neuer Workflow `visual.yml` (siehe `docs/entscheidungen.md`). Die sieben Referenzbilder stammen jetzt
aus dessen Container; der offene Punkt aus dem vorigen Nachtrag ist damit erledigt. Die alten Bilder
waren vom Juli 2026 und zeigten bei „Hell“ und „Dunkel“ noch die Farben vor dem CI-Theme
(2026-09-25). Lokal weicht `npm run test:visual` je nach installierten Schriften ab.

## Nachtrag 2026-12-25 — Sicherheitshärtung

Umsetzung siehe `docs/entscheidungen.md`. Aktualisiert: serde_json, tokio, url, cookie, rustix,
event-listener. Geprüft: Rust-Tests (24, davon 2 neu), Oberfläche in Chromium mit der Policy ohne
Verstöße und pixelgleich, echte Tauri-App unter Linux (Xvfb): Datei öffnen, Base64 öffnen, ändern,
speichern, Aufräumen beim Start. Offen: Lauf unter echtem Windows (WebView2); `glib` und `tao` haben
Meldungen („unsound“), die erst mit neueren Tauri-Versionen verschwinden.

## Nachtrag 2026-12-25 — Tauri 2.13

Tauri 2.11.5 → 2.13.1 samt Plugins, CLI und JS-API; Begründungen in `docs/entscheidungen.md`. Die
Meldungen zu `glib` und `tao` aus der Sicherheitshärtung sind damit erledigt, ebenso `unic-*` und
`proc-macro-error`. Es bleiben drei Hinweise „nicht mehr gepflegt“ (`zbus_names`, `zvariant`,
`zvariant_derive`, nur Linux). Geprüft: alle Tests, Typecheck, echte Tauri-App unter Linux (Xvfb) mit
Öffnen, Base64, Ändern, Speichern, Einstellungen. Offen: Lauf unter echtem Windows; ob Dependabot die
Gruppe wie gewünscht als eine PR anlegt, zeigt erst der erste Lauf auf `main`.

## Nachtrag 2026-12-25 — Alles aktuell

Versionen siehe `docs/entscheidungen.md`. Am Anwendungscode war keine Änderung nötig. Geprüft unter
Node 26: Core 461, Editor 480, Rust 24, Typecheck; Oberfläche alt gegen neu in allen 7 Themes
pixelgleich; echte Tauri-App unter Linux (Xvfb). Der Bildvergleich lädt den zur playwright-Version
passenden Browser jetzt selbst nach, sonst scheiterte jede playwright-Aktualisierung am Container.
Referenzbilder neu erzeugt: Der neue Container bringt eine andere Monospace-Schrift mit, und die
alten Bilder zeigten in der ersten Zeile versehentlich den Hover-Zustand. CSS und UI-Code sind
unverändert. Offen: Lauf unter echtem Windows; drei nicht mehr gepflegte Rust-Pakete (nur Linux, über Tauri).

## Nachtrag 2026-12-25 — Scrollposition je Tab

Umsetzung und Messwerte siehe `docs/entscheidungen.md`. Zwei neue Tests, die ohne die Lösung
fehlschlagen. Geprüft auch in der echten Tauri-App unter Linux. Offen: Wird eine Datei extern geändert
und neu geladen, wurde die Scrollposition nicht untersucht.

## Nachtrag 2026-12-25 — Suche und Auswahl je Tab

Umsetzung und Messwerte siehe `docs/entscheidungen.md`. Fünf neue Tests, die gegen den alten Code alle
fehlschlagen; ein bestehender zählt jetzt nur Baumzeilen, weil die erhaltene Auswahl zusätzlich im
Breadcrumb steht. Annahme: Beim Umschalten der Suchleiste (unten/rechts) bleibt die Suche jetzt
ebenfalls erhalten. Bewusst nicht je Tab: ob das Suchpanel offen ist. Geprüft im Browser, nicht in der
echten Tauri-App.

## Nachtrag 2026-12-28 — `zbus` 5.19.1

Fund des wöchentlichen Security-Scans: RUSTSEC-2026-0724 (mittel, Denial of Service, nur Linux; kommt
über `tauri-plugin-single-instance`). `zbus`/`zbus_macros` auf 5.19.1, das zurückgezogene
`field-offset` 0.3.7 auf 0.3.8. Von `cargo update` nebenbei umgehängte ältere Unterpakete
(`windows-sys`, `getrandom`) bewusst zurückgenommen. Weiter offen: drei ungepflegte Crates
(`zbus_names`, `zvariant`, `zvariant_derive`), ohne verfügbare Korrektur.
