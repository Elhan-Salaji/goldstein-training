# Analyse der Live-Seite goldsteinpt.de

Abgerufen am 02.12.2026 mit `curl`. Quellen sind das HTML der Seiten, das Avada-Stylesheet `wp-content/uploads/fusion-styles/fab7a6c054a9702264d921730ab5f56e.min.css` (Version 3.13.3), die Yoast-Sitemaps und die öffentliche REST-API (`/wp-json/wp/v2/`).

## Technik

| Bereich          | Befund                                                                                                                             |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| CMS              | WordPress 6.8.13 (Meta-Generator)                                                                                                  |
| Theme            | Avada 3.13.3 mit Avada Builder, Layouts für Header und Footer                                                                      |
| Server           | LiteSpeed, PHP 8.2.36, Hostinger                                                                                                   |
| Plugins          | Yoast SEO, Complianz GDPR, Click to Chat for WhatsApp 4.45, GTranslate 5.0.1, Avada Forms                                          |
| Inhalte          | 7 Seiten, 1 Beitrag, 65 Medien, 0 Kommentare                                                                                       |
| TLS              | Let's Encrypt, gültig bis 09.01.2027                                                                                               |
| Security-Header  | nur `content-security-policy: upgrade-insecure-requests`. HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy fehlen |
| Offene Endpunkte | `/wp-json/wp/v2/users` antwortet 403, `xmlrpc.php` 405                                                                             |

## Design-Tokens

### Farben

Avada definiert acht globale Farben als CSS-Variablen `--awb-color1` bis `--awb-color8`. Die Theme-Optionen verweisen darauf.

| Token  | Wert      | Avada-Verwendung (Variable)                                                                                                                                                               |
| ------ | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| color1 | `#ffffff` | `--h1_typography-color` bis h6, `--link_color`, `--nav_typography-color`, `--menu_sub_color`                                                                                              |
| color2 | `#ebeaea` | heller Akzent                                                                                                                                                                             |
| color3 | `#999999` | `--body_typography-color`, `--footer_text_color`, `--footer_link_color`                                                                                                                   |
| color4 | `#f9a22b` | `--primary_color`, `--link_hover_color`, `--menu_hover_first_color`, `--menu_highlight_background`, Button-Verlauf oben und unten, `--logo_background_color`, `--footer_link_color_hover` |
| color5 | `#747474` | Sekundärtext                                                                                                                                                                              |
| color6 | `#25292b` | `--form_border_color`, `--form_focus_border_color`, `--footer_divider_color`, `--menu_h45_bg_color`; Formular-Hintergrund mit 50 % Deckkraft                                              |
| color7 | `#1e2123` | `--bg_color`, `--content_bg_color`, `--header_bg_color`, `--footer_bg_color`, `--copyright_bg_color`, `--menu_sub_bg_color`                                                               |
| color8 | `#000000` | Basis für `--form_text_color` (Helligkeit +80 %, ergibt `#cccccc`)                                                                                                                        |

Gold `#f9a22b` entspricht HSL 35° 94 % 57 %. Avada leitet daraus transparente Varianten ab (`--primary_color-2a` bis `-85a`).

### Schriften

Avada hostet die Schriften selbst unter `/wp-content/uploads/fusion-gfonts/`. Google wird nicht angefragt.

| Familie    | Geladene Schnitte | Einsatz                                                                  |
| ---------- | ----------------- | ------------------------------------------------------------------------ |
| Montserrat | 300, 400, 700     | Überschriften (Typo 1), Untertitel (Typo 2), Buttons und Labels (Typo 3) |
| Open Sans  | 400, 700          | Fließtext (Typo 4)                                                       |
| Inter      | keiner            | als Typo 5 eingetragen, Browser fällt auf Arial zurück                   |

Icon-Fonts: Font Awesome 5 (Free, Brands), Avada-Icons (icomoon), „Gym-Icon-Set“ unter `/wp-content/uploads/fusion-icons/Gym-Icon-Set-v1.0/`.

### Typografie

| Stil                     | Familie        | Größe | Gewicht | Zeilenhöhe | Sonstiges                            |
| ------------------------ | -------------- | ----- | ------- | ---------- | ------------------------------------ |
| Typo 1 / H1              | Montserrat     | 100px | 700     | 1.2        |                                      |
| H2                       | Montserrat     | 36px  | 700     | 1.2        | margin-bottom .95em                  |
| H3                       | Montserrat     | 22px  | 700     | 1.2        | margin-bottom .75em                  |
| H4                       | Montserrat     | 15px  | 700     | 1.2        |                                      |
| H5                       | Montserrat     | 14px  | 700     | 1.2        |                                      |
| H6                       | Montserrat     | 13px  | 700     | 1.2        |                                      |
| Typo 2 (Untertitel)      | Montserrat     | 20px  | 300     | 1.1        | letter-spacing 1px                   |
| Typo 3 (Buttons, Labels) | Montserrat     | 18px  | 400     | 1.2        | uppercase, letter-spacing 0.015em    |
| Typo 4 / Body            | Open Sans      | 15px  | 400     | 2          | Farbe `#999999`                      |
| Typo 5                   | Inter          | 13px  | 400     | 1.72       | letter-spacing 0.015em               |
| Navigation               | Fallback-Kette | 15px  | 400     |            | Farbe weiß, Hover gold, Padding 42px |
| Footer-Überschriften     | Fallback-Kette | 14px  | 400     | 1.5        | Farbe `#999999`                      |

Die Großschreibung der Überschriften steckt in den Texten selbst und in einzelnen Elementen, global setzt Avada nur Typo 3 auf uppercase. Das prüft Phase 1 mit berechneten Styles.

### Komponenten

| Element                       | Werte                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Button                        | Hintergrund gold, Text weiß, Rahmen 0, Radius 0, Padding 17px 40px, Montserrat 18px uppercase, kein Schatten |
| Formularfeld                  | Höhe 45px, Rahmen 1px `#25292b`, Radius 0, Text 13px `#cccccc`, Hintergrund `#25292b` mit 50 % Deckkraft     |
| Header                        | Hintergrund `#1e2123`, Padding 2.5 % oben/unten, 5 % links/rechts, Logo links                                |
| Untermenü                     | Breite 180px, Hintergrund `#1e2123`, Text weiß, obere Kante 3px                                              |
| Footer                        | Hintergrund `#1e2123`, Padding 88px oben, 100px unten, Trennlinie 1px `#25292b`                              |
| Seitenränder bei 100 %-Breite | 30px                                                                                                         |

### Breakpoints

| Wert           | Bedeutung                                      |
| -------------- | ---------------------------------------------- |
| 1099px         | `--grid_main_break_point` (Spalten brechen um) |
| 800px          | `--content_break_point` (Mobil-Layout)         |
| 768 bis 1024px | Tablet-Regeln in Media Queries                 |

Abstände einzelner Abschnitte setzt der Avada Builder inline pro Element. Phase 1 liest sie per Playwright als berechnete Styles aus.

## Seiten und Abschnitte

### Navigation (alle Seiten)

Logo `2025/12/gold-stein-pt-logo.png` (979×216, Alt-Text „Goldstein Personal Training Logo“), Menü HOME, ÜBER MICH, ANGEBOT, BLOG, rechts Telefon-Link `015565896413` (`tel:+4915565896413`). Ein Sticky-Header mit demselben Logo erscheint beim Scrollen. Favicon und Touch-Icon: `2025/12/icon-gold-stein.png`.

### Startseite `/`

1. Hero: H1 „INDIVIDUELL – EFFEKTIV – SCHMERZFREI“, H2 „Zielgerichtetes Training für Gesundheit, Fitness und Schmerzfreiheit!“, Button „TRITT UNS NOCH HEUTE BEI!“ auf `tel:+4915565896413`
2. „DEIN INDIVIDUELLER TRAININGSWEG“ mit Icon, Fließtext und Bild
3. Formular „Vereinbare jetzt dein unverbindliches Erstgespräch!“
4. Vier Leistungsblöcke: „Individuelles Coaching für deine Gesundheit“, „Schmerzfrei durchs Leben“, „Maximale Leistungssteigerung“, „Mehr Flexibilität und Mobilität“
5. „DER TRAININGSORT LIEGT GANZ BEI DIR“ mit vier Karten: In der Natur, Zuhause, Beim Training in deinem Studio, Im Büro (Pexels-Fotos)
6. Zitat „Selbstdisziplin ist das, was die guten von den wirklich hervorragenden Unterscheidet“
7. CTA „Erreiche deine Fitnessziele“ mit Button „TRITT HEUTE BEI!“ (tel:)

### `/uber-mich/`

„JEDER TAG IST EINE CHANCE“, Profiltext (Trainingswissenschaft, Hypertrophie, Lauf bis Ultra-Marathon, 8 Lizenzen), fünf Kompetenzen (Kraft & Kondition, Fitness & Cardio, Flexibilität & Ruhe, Gesundheit & Ernährung, Motivationstrainer), „WARUM SOLLTEN SIE SICH FÜR UNS ENTSHEIDEN“ mit vier Blöcken zu je vier Punkten, „ZERTIFIKATE“ als Galerie mit 8 Bildern, CTA „MELDEN SIE SICH NOCH HEUTE AN!“, Abschluss-CTA wie Startseite.

### `/mein-angebot/` (Menü „ANGEBOT“)

Drei Angebotsblöcke (Personalisiertes Training & Coaching, Technik-Analyse, Trainingsort), „HÄUFIG GESTELLTE FRAGEN“ als Akkordeon mit 7 Fragen, Bildgalerie (5 Bilder), Formular „Daten ausfüllen und wir schicken dir ein Paket zu“, Abschluss-CTA.

### `/blog/`

Beitragskarte mit Bild `aktion-goldstein.jpg`, Titel, Auszug. Darunter ein englischer Block aus dem Avada-Demo („Achieve Your Fitness Goals“, Button „JOIN US“ auf `/membership/`, liefert 404).

### Beitrag

`/neujahr-goldener-start-reden-ist-silber-taten-sind-gold-aktion/`, Kategorien Cardio, Fitness, Health, Weights, Tags 20-rabatt, 2026, neujahrsziele, reden-ist-silber-taten-sind-gold, weiterbildung. Kein Kommentarformular.

### Rechtstexte

`/impressum/`, `/datenschutzerklarung/`, `/cookie-richtlinie/` (von Complianz erzeugt).

### Footer (alle Seiten)

„KOMMEN SIE ZU UNS“ mit Telefon und E-Mail (per HTML-Entities verschleiert), „LETZTE MITTEILUNGEN“ (neuester Beitrag), „MEINE SOCIAL-MEDIA-KONTEN“ (Instagram `https://www.instagram.com/goldstein.pt/`), Links Impressum und Datenschutz, Button „Go to Top“.

### Schwebende Elemente

- WhatsApp-Button (Click to Chat): `https://wa.me/+4915565896413?text=Hallo, ich möchte Ihren Personal Training-Service in Anspruch nehmen.`
- GTranslate-Umschalter unten links (de, en, tr, Flaggen), lädt `cdn.gtranslate.net`
- Cookie-Banner von Complianz mit Kategorien Funktional, Präferenzen, Statistik, Marketing und den Buttons Akzeptieren, Ablehnen, Einstellungen anzeigen

## Formulare

|               | Erstgespräch (Start, Avada-Form 954)                                                                                                                                             | Paket (Angebot, Avada-Form 953)                                                                                           |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Name          | Text, Pflicht                                                                                                                                                                    | Text, Pflicht                                                                                                             |
| Telefon       | tel, Pflicht                                                                                                                                                                     | tel, Pflicht                                                                                                              |
| E-Mail        | email, optional                                                                                                                                                                  | email, optional                                                                                                           |
| Trainingsziel |                                                                                                                                                                                  | Auswahl, Pflicht: Abnehmen, Allgemeine Fitness, Athletik, Body Toning, Muskelaufbau, Schmerzreduktion, Bewegungs-Schulung |
| Einwilligung  | Checkbox, Pflicht: „Ich stimme der Verarbeitung meiner personenbezogenen Daten zum Zweck der Reservierung zu. Weitere Informationen finden Sie in unserer Datenschutzerklärung.“ | fehlt                                                                                                                     |
| Button        | „Jetzt starten!“                                                                                                                                                                 | „Jetzt starten!“                                                                                                          |
| Erfolg        | „Vielen Dank für Ihre Nachricht. Sie wurde gesendet.“                                                                                                                            | gleich                                                                                                                    |
| Fehler        | „Beim Senden Ihrer Nachricht ist ein Fehler aufgetreten. Bitte versuchen Sie es später erneut.“                                                                                  | gleich                                                                                                                    |
| Speicherung   | Einträge in der WP-Datenbank, IP und User-Agent werden nach 48 Monaten anonymisiert                                                                                              | gleich                                                                                                                    |

Der Neubau speichert keine Einträge. Die API schickt die Anfrage per E-Mail an info@goldsteinpt.de und verwirft sie danach.

## SEO

| Seite            | Title                                   | Meta-Description                  |
| ---------------- | --------------------------------------- | --------------------------------- |
| `/`              | START - Goldstein Personal Training     | Avada-Demotext (englisch)         |
| `/uber-mich/`    | Über Mich - Goldstein Personal Training | Seitenanfang inkl. Zeilenumbrüche |
| `/mein-angebot/` | Angebot - Goldstein Personal Training   | Seitenanfang inkl. Zeilenumbrüche |
| `/blog/`         | Blog - Goldstein Personal Training      | englischer Demo-Text              |

Open Graph: `og:locale de_DE`, `og:site_name Goldstein Personal Training`, `og:image` ist das Logo (979×216), Twitter-Card `summary_large_image`. Die Startseite gibt zwei `og:title` aus (Yoast und Avada). `robots.txt` erlaubt alles und verweist auf `sitemap_index.xml`. Google-Search-Console-Verifizierung per DNS-TXT.

## URL-Inventar

Quelle: alle Yoast-Teil-Sitemaps.

| URL                                                                                   | Status heute       | Neubau                                                                                                     |
| ------------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------- |
| `/`                                                                                   | 200                | gleiche URL                                                                                                |
| `/uber-mich/`                                                                         | 200                | gleiche URL                                                                                                |
| `/mein-angebot/`                                                                      | 200                | gleiche URL                                                                                                |
| `/blog/`                                                                              | 200                | gleiche URL                                                                                                |
| `/impressum/`                                                                         | 200                | gleiche URL                                                                                                |
| `/datenschutzerklarung/`                                                              | 200                | gleiche URL                                                                                                |
| `/cookie-richtlinie/`                                                                 | 200                | gleiche URL                                                                                                |
| `/neujahr-goldener-start-reden-ist-silber-taten-sind-gold-aktion/`                    | 200                | gleiche URL, Beiträge weiter ohne Präfix                                                                   |
| `/category/{cardio,fitness,health,weights}/`                                          | 200                | gleiche URLs als Archivseiten                                                                              |
| `/tag/{20-rabatt,2026,neujahrsziele,reden-ist-silber-taten-sind-gold,weiterbildung}/` | 200                | gleiche URLs als Archivseiten                                                                              |
| `/author/furkan/`                                                                     | 200                | 301 auf `/uber-mich/`                                                                                      |
| `/feed/`                                                                              | 200                | RSS aus Astro                                                                                              |
| `/home/`                                                                              | 301 auf `/`        | 301 auf `/`                                                                                                |
| `/comments/feed/`, `/home/feed/`                                                      | 200                | 301 auf `/feed/`                                                                                           |
| `/slide-page/gym-*` (6), `/fusion_tb_category/*` (3), `/element_category/*` (2)       | 200 bzw. Umleitung | 301 auf `/`, nicht in der Sitemap                                                                          |
| `/wp-admin/`, `/wp-login.php`, `/xmlrpc.php`, `/wp-json/*`                            | WordPress          | 404 bzw. 410                                                                                               |
| `/wp-content/uploads/*`                                                               | Medien             | Bilder bleiben unter denselben Pfaden erreichbar, damit externe Verweise und die Bildersuche funktionieren |

## Abweichungsliste

Jeder Punkt braucht eine Freigabe. Der Regressionstest nimmt genau diese Stellen aus.

| Nr. | Stelle                                              | Heute                                                                                                  | Neubau                                                                                                  | Status                                      |
| --- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 1   | Cookie-Banner                                       | Platzhalter `{title}`, `{vendor_count}`, „Tercihler“ und türkischer Text                               | korrektes Deutsch                                                                                       | freigegeben                                 |
| 2   | Meta-Description `/` und `/blog/`                   | Avada-Demotext                                                                                         | Entwurf, im Code markiert                                                                               | Entwurf, Freigabe durch Furkan offen        |
| 3   | `/blog/` unten                                      | englischer Demo-Block, Link auf 404                                                                    | entfernen                                                                                               | freigegeben                                 |
| 4   | Footer-Telefon                                      | `+491556589641`                                                                                        | `+4915565896413`                                                                                        | überholt durch Nr. 17                       |
| 5   | Formular auf `/mein-angebot/`                       | ohne Einwilligung                                                                                      | Checkbox wie auf der Startseite                                                                         | freigegeben                                 |
| 6   | Demo-URLs                                           | in der Sitemap                                                                                         | 301 auf `/`                                                                                             | freigegeben                                 |
| 7   | GTranslate                                          | Umschalter unten links                                                                                 | entfällt                                                                                                | freigegeben                                 |
| 8   | Tippfehler Über mich                                | „ENTSHEIDEN“, „Trainingsprogram“                                                                       | korrigiert                                                                                              | freigegeben                                 |
| 9   | Navigation                                          | 4 Punkte                                                                                               | Punkt APP ergänzt                                                                                       | freigegeben                                 |
| 10  | Doppelte `og:title`                                 | Yoast und Avada                                                                                        | ein Satz Open-Graph-Tags                                                                                | freigegeben                                 |
| 11  | Seitentitel im Slider (Über mich, Angebot, Blog)    | schrumpft auf dem Handy auf 4px                                                                        | Avadas normale Überschriften-Skalierung (ca. 37px bei 390px)                                            | freigegeben                                 |
| 12  | 404-Seite                                           | englische Avada-Demo-Texte, WordPress-Suchfeld                                                         | deutsche Texte, Links zu den Hauptseiten statt Suche (statische Seite ohne Suche)                       | freigegeben                                 |
| 13  | Cookie-Richtlinie                                   | Complianz-Text zu Cookies, die es im Neubau nicht mehr gibt                                            | neuer Text zum tatsächlichen Stand (nur Speicherung der Cookie-Auswahl), gleiche Optik                  | freigegeben, Prüfung durch Anwalt offen     |
| 14  | Seitentitel der Kategorie- und Schlagwort-Archive   | türkisch („Fitness arşivleri“)                                                                         | deutsch („Fitness Archiv“)                                                                              | Elhan ja, Furkan offen                      |
| 15  | Cookie-Auswahl ändern                               | Complianz-Reiter „Berechtigungen verwalten“ ist ausgeblendet, die Auswahl lässt sich nicht mehr ändern | Link „Cookie-Einstellungen“ im Footer unter Impressum und Datenschutz                                   | Elhan ja, Furkan offen                      |
| 16  | Anrede                                              | gemischt: Cookie-Texte duzen, Formulare, Blog und Datenschutz siezen                                   | überall „du“ (der KI-Hinweis oben in der Datenschutzerklärung bleibt, er richtet sich an den Betreiber) | Elhan ja, Furkan offen                      |
| 17  | Telefonnummer (Header, Hero, CTA, Footer, WhatsApp) | `015565896413` / `+4915565896413`, im Footer `+491556589641`                                           | `01767466069` / `+491767466069`, wie schon im Impressum                                                 | freigegeben (Furkan über Elhan, 05.12.2026) |
| 18  | Orange Buttons (auch Absenden in Formularen)        | eckig                                                                                                  | abgerundet, 10 px wie in der App                                                                        | freigegeben (Furkan über Elhan, 05.12.2026) |

Seit dem 24.12.2026 entfallen Nr. 1, 5 und 15 (kein Cookie-Banner, keine Einwilligung in den Formularen). Nr. 13 beschreibt jetzt nur noch die Anmeldung in der Web-App (ADR 0015, #222).

## Rechtlich auffällig

- Die Datenschutzerklärung trägt die Überschrift „ENTWURF DER DATENSCHUTZERKLÄRUNG“ und weist selbst darauf hin, dass eine KI sie erstellt hat und sie keine rechtliche Gültigkeit hat. Sie erwähnt weder Hostinger noch Complianz, GTranslate oder Instagram.
- Das Impressum nennt § 55 Abs. 2 RStV. Der Rundfunkstaatsvertrag gilt seit 2020 nicht mehr; heute regeln § 18 MStV und § 5 DDG die Angaben.
- GTranslate lädt ohne vorherige Einwilligung Code von einem externen CDN.

## DNS und E-Mail

| Record   | Wert                                                                 |
| -------- | -------------------------------------------------------------------- |
| NS       | ns1/ns2.dns-parking.com (Hostinger)                                  |
| A / AAAA | 82.198.227.192 / 2a02:4780:3f:2169:0:182b:ea93:2                     |
| www      | zeigt auf goldsteinpt.de                                             |
| MX       | mx1.hostinger.com (5), mx2.hostinger.com (10)                        |
| TXT      | SPF `include:_spf.mail.hostinger.com ~all`, Google-Site-Verification |
| DMARC    | `p=none`                                                             |

Der Neubau bleibt beim selben Hostinger-Tarif. Damit braucht der Livegang der Website keine DNS-Umstellung: Nach dem Backup ersetzt der Deploy die WordPress-Dateien im Webroot durch den statischen Build, die WordPress-Installation wandert in ein nicht öffentliches Verzeichnis und bleibt als Rückfallebene erhalten. Neu dazu kommen nur zwei Records: `staging.goldsteinpt.de` (Phase 1) und `api.goldsteinpt.de` (zeigt auf den Hetzner-Server). MX, SPF und die Verifizierung bleiben unverändert.
