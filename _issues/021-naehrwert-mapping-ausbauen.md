Die Nährwertberechnung deckt nur einen kleinen Teil der Sammlung ab: Von 447 Zutatennennungen in 42 Rezepten finden 159 ein Mapping (36 %). 204 verschiedene Zutatennamen haben keinen BLS-Code.

## Betroffene Services

- backend

## Notizen

Stand nach dem Mapping der Cremigen Gnocchi-Suppe (`rezepte/naehrwerte-mapping.json`, 26 Einträge).

Häufigste ungemappte Zutaten:

| Nennungen | Zutat |
|---|---|
| 10 | Zwiebel |
| 9 | Wasser |
| 7 | Zitronensaft |
| 7 | Butter |
| 5 | Milch |
| 5 | Senf |
| 5 | Oregano |
| 4 | Kreuzkümmel |
| 4 | Sake |
| 3 | Sojasauce, Lorbeerblätter, Paprikapulver edelsüßes, Schnittlauch, Sesamöl, Champignons |

Drei verschiedene Ursachen, die getrennt behandelt werden sollten:

1. **Wortform statt fehlender Daten.** `Zwiebel` (10x) scheitert nur am Singular, der Mapping-Key heißt `Zwiebeln`. `findMapping` vergleicht exakt und case-insensitiv, sonst nichts. Solche Fälle lösen sich über `synonyme.json` — sobald Issue #022 behoben ist, denn aktuell wirken Synonyme bei den Nährwerten nicht.
2. **Echte Lücken.** Butter, Milch, Senf, Sojasauce, Champignons usw. brauchen schlicht einen Eintrag.
3. **Ohne BLS-Datensatz.** Für Oregano, Lorbeerblätter, Kreuzkümmel, Paprikapulver und Chili existiert kein Eintrag — die BLS-Gruppe R enthält 97 Datensätze, davon genau drei Gewürze (Ingwer, Basilikum, Pfeffer). Diese Zutaten bleiben dauerhaft ungemappt und sollten die Coverage nicht drücken.

Fallstricke aus dem Gnocchi-Mapping, die beim Ausbau wieder auftreten:

- **Zubereitet vs. Pulver.** `Gemüsebrühe` zeigt bewusst auf `X416243` (zubereitete Brühe, 4 kcal/100 g), nicht auf `R821000` (Brühwürfel/Pulver, 51,7 g Salz/100 g). Bei `1 L` hätte der Pulver-Code über 500 g Salz ergeben. Dieselbe Falle droht bei `Wasser`, `Milch` und allem, was als Flüssigkeit in Litern im Rezept steht.
- **Die Fuzzy-Vorschläge sind unzuverlässig.** `suggestBlsFoods` lieferte für `Paprika, rot` als besten Treffer "Papaya roh", für `Sahne` "Sahnestandmittel", für `Chili` "Chili con carne". Jeder Code gehört vor dem Eintragen gegen `getFood` und `getNutrients` geprüft. Siehe auch Issue #020.
- **Einheiten.** Unbekannte Einheiten führen zu `grams = null` und damit zum Fehlschlag, auch wenn der Code stimmt. `Handvoll` musste für Petersilie über `gramsPer` ergänzt werden.

Nebenbefund an der Kennzahl selbst: `coverage` ist `matchedCount / ingredients.length`, und `matched` setzt eine Mengenangabe voraus. Zutaten wie `@Salz` ohne Menge sind gemappt, zählen aber als Fehlschlag. Die Coverage ist dadurch systematisch pessimistisch.

## Stand (2026-12-17)

Gemessen an den 50 Rezepten vom Raspi (541 Zutatennennungen): **berechnet 25 % → 58 %**
(vorher 23 %; die Einheiten allein brachten 2 Punkte). Zuordnungen 27 → 111, Synonymgruppen 3 → 48.

- **Einheiten** (Code): „Liter“, „dl“, „Esslöffel“, „Teelöffel“, Zehe/Zehen, bloße Stückzahl
  (nutzt das `Stück`-Gewicht der Zutat, ohne eines bleibt sie offen) und „500g“.
- **Wortformen** über `synonyme.json` (Zwiebel/Zwiebeln, Karotte/Möhre, Ei/Eier, TK-Varianten,
  Nudelsorten …). Wirkt zugleich in der Einkaufsliste.
- **Codes** einzeln gegen die BLS geprüft (Name, kcal, Salz); Flüssigkeiten auf zubereitete
  Produkte (Brühe, nicht Pulver). `Stück`-Gewichte sind Haushaltsschätzungen.
- Plausibilität pro Rezept über die Route: keine Ausreißer, die auf falsche Codes zeigen.

Offen:
- **Ohne BLS-Datensatz:** Gewürze (Oregano, Kreuzkümmel, Paprikapulver …), Sake, Mirin,
  Worcestersauce, Dashi, Kombu, Katsuobushi, Lychees, Xylit, HOLY-Pulver.
- **Unbestimmte Einheiten:** Becher, Glas, Schuss, Spritzer, Handvoll ohne `gramsPer`, Spannen.
- **Marinaden** zählen voll mit (Sauerbraten: 500 ml Rotweinessig).
- **Freitext ohne Cooklang-Auszeichnung:** Currysauce und HOLY Eiscreme haben keine `@`-Zutaten.

Seit dem Stand erledigt (2026-12-17):
- **Kennzahl:** Zutaten ohne Menge („Salz nach Geschmack“) zählen nicht mehr gegen `coverage`
  und erscheinen nicht unter „Nicht erfasste Zutaten“. Mittlere Abdeckung über 50 Rezepte
  60 % → 74 %, Rezepte mit 100 %: 7 → 13.
- **Rezeptdaten:** `servings` in den Rezepten ohne Angabe nachgetragen, `Salz{5%g}` im Pizzateig
  mit `@`.
- **Vorschläge** für ungemappte Zutaten sortieren nach BLS-Codegruppe und Wortabgleich (#020).
