Im Editor die Meta-Informationen (Titel, Quelle, Tags, Portionen etc.) in ein zusammenklappbares Element (Collapsable/Accordion) packen, um Platz zu sparen und den Fokus auf die Zutaten und Zubereitungsschritte zu legen.

## Betroffene Services

- editor

## Erledigt (2026-12-17)

Die Meta-Felder im Editor liegen jetzt in einem nativen details/summary-Element (MetadataForm). Bei einem neuen Rezept ist der Bereich offen, beim Bearbeiten zugeklappt; Eingaben bleiben erhalten, weil der DOM bestehen bleibt. Die Summary-Zeile zeigt eine Kurzfassung (z. B. "Rezeptdaten · 4 Portionen · dinner · 30 Minuten"), deren Logik als reine Funktion in utils/metadata-summary.ts mit Vitest-Tests liegt. Styling über CSS-Variablen in editor.css, daher Light und Dark.
