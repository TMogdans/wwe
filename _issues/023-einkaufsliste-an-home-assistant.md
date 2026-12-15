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
