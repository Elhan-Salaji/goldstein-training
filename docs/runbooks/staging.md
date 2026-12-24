# Staging

https://staging.goldsteinpt.de zeigt den aktuellen Stand von `main`. Die Seite liegt bei Hostinger im Ordner `domains/goldsteinpt.de/public_html/staging` neben dem Live-WordPress und teilt sich nichts mit ihm außer dem Hosting-Konto.

## Ablauf

1. Push auf `main`, der die Website betrifft, startet den Workflow `Staging`.
2. Der Workflow baut die Website wie für live und sperrt sie für Suchmaschinen (`robots.txt` mit `Disallow: /`, Header `X-Robots-Tag: noindex, nofollow`).
3. `rsync --delete` lädt den Build per SSH hoch. Dateien, die es im Build nicht gibt, werden auf Staging gelöscht. `.well-known/` bleibt für die Zertifikate von Hostinger. Bei Verbindungs- und Zeitfehlern versucht es der Workflow bis zu dreimal (Pausen 15 s und 45 s), erst danach wird er rot und der Job muss von Hand neu gestartet werden. Nennt das Log den Hostkey (`Host key verification failed` oder `REMOTE HOST IDENTIFICATION HAS CHANGED`), den Job nicht neu starten, sondern erst den Fingerabdruck des Servers prüfen.
4. `tools/staging/pruefen.sh` prüft auf dem Server Statuscodes, Weiterleitungen und Sicherheits-Header. Schlägt eine Prüfung fehl, wird der Workflow rot.

Von Hand: GitHub → Actions → Staging → Run workflow. Prüfen ohne Deploy: `tools/staging/pruefen.sh`.

## Zugang

| Was               | Wo                                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| SSH-Schlüssel     | nur für den Deploy erzeugt, privat auf Elhans Mac unter `~/.ssh/goldstein_staging_deploy` und als Secret |
| GitHub-Umgebung   | `staging`, Deploy nur von `main`                                                                         |
| Secrets           | `STAGING_SSH_KEY`, `STAGING_SSH_HOST`, `STAGING_SSH_USER`, `STAGING_KNOWN_HOSTS`                         |
| öffentlicher Teil | in hPanel unter SSH-Zugang → SSH-Schlüssel, Name `github-deploy`                                         |
| Passwortschutz    | keiner (Entscheidung Elhan, 03.12.2026). Formulare senden auf Staging nichts                             |

## Restrisiko

Der Schlüssel öffnet das ganze Hosting-Konto, also auch das Live-WordPress. Hostinger erlaubt keine Beschränkung auf einen Ordner, und hochgeladenes PHP liefe mit denselben Rechten. Schutz: Das Secret gibt es nur in der Umgebung `staging`, die nur `main` nutzen darf, Workflows aus Forks bekommen es nie.

## Schlüssel tauschen

1. Neues Paar erzeugen: `ssh-keygen -t ed25519 -N "" -C goldstein-staging-deploy -f ~/.ssh/goldstein_staging_deploy`
2. Öffentlichen Teil in hPanel eintragen, alten löschen.
3. `gh secret set STAGING_SSH_KEY --env staging < ~/.ssh/goldstein_staging_deploy`
4. Workflow `Staging` von Hand starten.
