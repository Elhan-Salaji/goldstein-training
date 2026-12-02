# 0003: App für iOS, Android und Web mit Expo

**Status:** Vorgeschlagen

## Kontext

Alles, was die App kann, soll auch im Web-Login-Bereich gehen. Dazu kommen Admin- und Trainer-Ansichten. Eine Person entwickelt und wartet.

## Entscheidung

Expo (React Native) mit Expo Router für iOS, Android und Web. Der Web-Build ist eine statische SPA unter `goldsteinpt.de/app`. Admin- und Trainer-Screens liegen im selben Projekt und nutzen auf breiten Bildschirmen eigene Layouts. Wo das Web eine DOM-Komponente braucht (Rich-Text-Editor im Blog), nutzen wir Expo DOM Components oder plattformspezifische Dateien (`.web.tsx`).

**Was du lernen musst:** Expo Router bildet Dateien unter `app/` auf Routen ab, für alle drei Plattformen gleich. React Native rendert `<View>` und `<Text>` statt `<div>`, im Web übersetzt react-native-web das in DOM. Styling über StyleSheet-Objekte mit unseren Tokens.

## Konsequenzen

- Jeder Screen entsteht einmal. Phase 3 baut die Screens im Web, Phase 4 ergänzt Offline-Sync und native Funktionen.
- Subpfad `/app` nutzt `experiments.baseUrl`. Falls das Probleme macht, weicht die Web-App auf `app.goldsteinpt.de` aus.
- Web-Bundles sind größer als bei einer reinen React-DOM-App. Für einen Login-Bereich ohne SEO-Bedarf akzeptabel.
- Push und Sign in with Apple brauchen den bezahlten Apple-Account. Der Code dafür liegt hinter Feature-Flags bereit.

## Verworfen

- **Flutter:** reifes Framework, aber Dart teilt keinen Code mit Astro und der API.
- **Getrennte React-SPA fürs Web:** bessere Desktop-Bibliotheken, aber jeder Screen doppelt.
