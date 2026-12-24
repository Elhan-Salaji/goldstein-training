# Bildvergleich

Vergleicht Screenshots des Neubaus mit der alten Live-Seite und schreibt einen Bericht nach
`reports/vergleich/`.

Seit dem geschärften Design der Website weicht die Optik absichtlich ab. Der Vergleich mit der
alten Seite dient nur noch der Inhaltskontrolle: Sind Texte, Bilder und ihre Reihenfolge noch da?
Die Prozentwerte sagen nichts über Fehler aus. Der Workflow `Bildvergleich` läuft deshalb nur,
wenn man ihn von Hand startet. Einige Ausblendungen in `src/deviations.ts` nennen noch Klassen
des alten Aufbaus. Eigene Referenzbilder gibt es noch nicht.

```sh
pnpm --filter @gt/website build
pnpm --filter @gt/website preview
pnpm --filter @gt/visual-regression compare
```
