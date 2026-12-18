# Einkaufsliste an Home Assistant senden, Mengen zusammenzählen

**Priorität:** Mittel
**Bereich:** Backend, Frontend
**Bezug:** #010 (Kategorien), #022 (Synonyme)

## Beschreibung

Die Einkaufsliste des Haushalts liegt künftig in Home Assistant (`todo.einkaufsliste`) und wird per
Sprache gefüllt („setz Milch auf die Einkaufsliste“). Der Einkaufslisten-Dialog soll seine Zutaten
dorthin schicken können, statt sie nur in die Zwischenablage zu kopieren.

## Aktuelles Verhalten

`aggregateIngredients` (`packages/backend/src/schemas/shopping-list.ts`) gruppiert Zutaten nach Name
(mit Synonymen), summiert aber nicht: Mehl aus zwei Rezepten erscheint als „800 g (Brot)“ und
„500 g (Pizza)“. Der Dialog (`ShoppingListDialog.tsx`) bietet nur „Kopieren“.

## Erwartetes Verhalten

1. **Mengen zusammenzählen.** Im Laden zählt die Gesamtmenge, weil sie die Packungsgröße bestimmt
   (1300 g Mehl → 1 kg reicht nicht).
   - Gleiche Einheit wird addiert: 800 g + 500 g = 1300 g.
   - Verwandte Einheiten werden umgerechnet: 1 kg + 300 g = 1,3 kg; ebenso l/ml.
   - Unvereinbare Einheiten bleiben nebeneinander stehen: „Mehl, 100 g + 2 EL“. Keine geschätzte
     Umrechnung von EL/TL/Stück in Gramm.
   - Zutaten ohne Menge („etwas Salz“) erscheinen ohne Zahl.
   - `amount` ist im Parser ein String: Brüche („1/2“), Dezimalkomma und nicht-numerische Angaben
     müssen behandelt werden. Was sich nicht als Zahl lesen lässt, wird nicht addiert, sondern wie
     eine fremde Einheit daneben gestellt.
   - Packungsgrößen rechnet die App nicht aus; die Wahl der Packung trifft der Mensch.
2. **Auswahl per Häkchen.** Jede Zutat im Dialog hat ein Häkchen, voreingestellt an. Was schon im
   Vorrat ist (Salz, Öl), wird abgewählt und nicht gesendet.
3. **Form der Einträge:** „Mehl, 1300 g“. Ohne Rezeptnamen.
4. **Knopf „An Home Assistant senden“** neben „Kopieren“. Rückmeldung im Dialog, ob das Senden
   geklappt hat; bei Fehler bleibt „Kopieren“ als Ausweg.

## Anbindung an Home Assistant

- **Kein HA-Token in der App.** Ein langlebiger HA-Token gibt Vollzugriff auf das ganze Haus; eine
  Rezepte-App braucht nur „Einträge hinzufügen“.
- Stattdessen ruft das **Backend** einen HA-Webhook auf (Automation mit Webhook-Auslöser, nur aus
  dem LAN). Die Automation setzt die Einträge auf `todo.einkaufsliste`. Die Automation selbst liegt
  im Home-Assistant-Projekt, nicht hier.
- Die Webhook-URL kommt aus einer Umgebungsvariable (z. B. `HA_EINKAUFSLISTE_WEBHOOK`). **Dieses Repo
  ist öffentlich:** Die URL gehört in die `.env` auf dem Deploy-Ziel, nie in den Code oder in
  Beispieldateien. Ohne gesetzte Variable wird der Knopf nicht angezeigt.
- Nutzlast: Liste von Einträgen `{ name, menge }` (Menge als fertig formatierter Text, darf fehlen).
- **Doppelte Einträge** behandelt die Automation: Steht „Mehl“ schon auf der Liste, wird nicht ein
  zweites „Mehl“ angelegt. Die Menge eines bestehenden Eintrags ohne Menge bleibt unverändert;
  hat der bestehende Eintrag eine Menge, wird sie ergänzt. Die genaue Regel legt die
  HA-Seite fest; die App sendet nur.

## Tests

- Summierung: gleiche Einheit, kg+g, l+ml, unvereinbare Einheiten, ohne Menge, Bruch, Dezimalkomma,
  nicht-numerische Menge.
- Mutationsprobe: Umrechnungsfaktor verfälschen bzw. Addition durch „ersten Wert nehmen“ ersetzen,
  ein Test muss rot werden.
- Senden: Backend-Route mit gemocktem Webhook; ohne Umgebungsvariable kein Knopf und 404/503 auf der
  Route.

## Stand (2026-12-17)

**Erledigt: Mengen zusammenzählen (Punkt 1) und Form der Einträge (Punkt 3).**
`sumAmounts` (`packages/backend/src/utils/sum-amounts.ts`) liefert pro Zutat `total`, etwa
„1300 g“ oder „100 g + 2 EL“. Der Dialog zeigt die Summe; „Kopieren“ gibt Zeilen der Form
„Mehl, 1300 g“ aus, ohne Rezeptnamen.

Über den Issue-Text hinaus entschieden:
- g/kg und ml/dl/l werden in die größte vorkommende Einheit umgerechnet (800 g + 500 g = 1300 g,
  1 kg + 300 g = 1,3 kg).
- Gleiche Einheit in anderer Schreibweise wird addiert: Zehe/Zehen, Dose/Dosen, Scheibe(n),
  Prise/Priese, EL/Esslöffel, TL/Teelöffel, Liter/L/l; bloße Zahl und „Stück“ ebenso.
- An die Zahl geklebte Einheiten („100g“) werden gelesen; Spannen („1-2“) nicht addiert.
- Kommt zu einer summierten Menge ein Eintrag ohne Menge, steht „+ etwas“ dahinter, damit die
  Summe nicht zu knapp wirkt.

Bekannte Grenze: Getrennte Zutatennamen (Zwiebel/Zwiebeln, Frühlingszwiebel/Frühlingszwiebeln)
bleiben getrennte Einträge, solange `synonyme.json` sie nicht verbindet (Datenpflege, #021).

**Erledigt: Häkchen (Punkt 2).** Jede Zutat im Dialog hat ein Häkchen, beim Öffnen alle an.
Abgewählte Zutaten erscheinen durchgestrichen und fehlen im kopierten Text; „Kopieren (n von m)“
zeigt die Auswahl, ohne Auswahl ist der Knopf gesperrt. Die Auswahl gilt nur für das eine Öffnen
und wird nicht gespeichert. Ein dauerhaftes „haben wir immer“ (Salz, Öl) wäre ein eigener Schritt.

**Offen:** Knopf und Webhook (Punkt 4, Anbindung); der Knopf sendet dann dieselbe Auswahl.

### Voraussetzung geprüft (2026-12-17 abends)

Die Beschreibung oben setzt voraus, dass die Liste in Home Assistant liegt. Das stimmt im Alltag
noch nicht: `todo.einkaufsliste` ist leer und ungenutzt. Per Sprache landet weiterhin alles über
den bisherigen Sprachassistenten in der alten Notiz-Liste; von dort müsste man von Hand kopieren,
und das unterbleibt. Die geplanten Testtage mit der HA-Liste haben deshalb nicht stattgefunden.

**Entschieden:** Die HA-Liste wird die eine Einkaufsliste; der Sprachweg läuft künftig über den
eigenen Lautsprecher. Verworfen: die alte Liste behalten und nur kopieren (bindet nichts an), und
ein inoffizieller Abgleich zwischen alter Liste und HA (hängt an einer Schnittstelle, die der
Anbieter nicht zusagt).

**Punkt 4 wartet damit auf die HA-Seite, nicht auf Code hier:** erst wenn die Liste per Sprache
gefüllt und am Telefon bequem geöffnet wird, hat der Knopf ein Ziel, das jemand liest. Reihenfolge:
Lautsprecher im Alltag, Liste am Telefon erreichbar, alte Liste einmalig übertragen, dann Knopf und
Webhook.

### App-Seite von Punkt 4 erledigt (2026-12-18)

Backend: `GET /api/einkaufsliste/ziele` meldet, ob `HA_EINKAUFSLISTE_WEBHOOK` gesetzt ist;
`POST /api/einkaufsliste/senden` validiert (1 bis 200 Einträge, Name und Menge höchstens 200 Zeichen),
ruft den Webhook mit `{ "eintraege": [{ "name", "menge"? }] }` auf (Zeitlimit 5 s) und antwortet
503 ohne Variable, 502 bei Fehler oder Zeitlimit der Gegenstelle. Dialog: Knopf „An Home Assistant
senden“ nur bei gesetzter Variable, sendet dieselbe Auswahl wie „Kopieren“; Rückmeldung „Gesendet (n)“
bzw. Fehlermeldung, „Kopieren“ bleibt benutzbar. Compose-Dateien reichen die Variable durch, das README
beschreibt sie.

### HA-Seite von Punkt 4 erledigt (2026-12-18)

Die Automation mit Webhook-Auslöser (nur lokales Netz, nur POST) läuft in Home Assistant und liegt
im Home-Assistant-Projekt. Regel je Eintrag, verglichen wird der Name ohne Groß/Klein mit dem Teil
eines offenen Listeneintrags vor dem ersten „, “:

- steht nicht drauf → neuer Eintrag „Mehl, 1300 g“ bzw. „Salz“
- steht drauf, App sendet keine Menge → nichts
- steht ohne Menge drauf → wird zu „Mehl, 1300 g“
- steht mit Menge drauf → Menge wird angehängt: „Mehl, 500 g + 1300 g“ (HA rechnet nicht)

**Abweichung von der Beschreibung oben:** Dort bleibt ein bestehender Eintrag ohne Menge
unverändert. Umgesetzt ist, dass er die Menge bekommt, weil sonst genau die Angabe verloren geht,
die über die Packungsgröße entscheidet.

Geprüft: Die ganze Kette lief einmal gegen das echte Home Assistant (Backend aus diesem Branch,
Route `/senden`, Webhook, Liste): vier Einträge kamen in der erwarteten Form an. Ohne Variable 503,
bei nicht erreichbarem Home Assistant 502.

Bekannte Grenzen:

- Home Assistant bestätigt den Empfang, nicht das Eintragen. Auch eine falsche Webhook-ID wird mit
  Erfolg beantwortet; „Gesendet“ heißt also „angenommen“. Nach dem ersten Deploy einmal in der
  Liste nachsehen.
- Zweimal dieselbe Liste senden hängt die Mengen zweimal an. Der Knopf sperrt nach dem Senden, bis
  die Auswahl geändert oder der Dialog neu geöffnet wird.
- Per Sprache angelegte Einträge mit der Menge vorn („2 Liter Milch“) gelten als eigener Name;
  „Milch, 1 l“ aus der App steht dann daneben.

### Deployt und geprüft (2026-12-18)

Auf dem Zielrechner steht die Variable in einer `.env` neben der Compose-Datei, die Compose-Datei
hat die `environment`-Zeile. Geprüft gegen die laufende App:

- `GET /api/einkaufsliste/ziele` meldet `homeAssistant: true` (mit dem alten Image kam dort die
  Startseite zurück).
- Zwei Sendungen über `/api/einkaufsliste/senden`: drei neue Einträge, danach Menge angehängt,
  Menge nachgetragen und ein Eintrag ohne Menge unverändert gelassen.
- Ein Klick im Browser: ein Rezept angehakt, Dialog geöffnet, „An Home Assistant senden“ gedrückt,
  Knopf zeigt „Gesendet (7)“, alle sieben Zutaten standen mit Menge auf der Liste.

Die Testeinträge sind wieder gelöscht. Damit ist das Issue abgeschlossen.
