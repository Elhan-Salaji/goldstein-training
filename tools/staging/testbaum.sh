#!/usr/bin/env bash
# Kleiner fester Testbaum für den Probelauf: <ziel>/live und <ziel>/staging mit
# allem, was pruefen.sh abfragt. Der Probelauf prüft die Regeln des Webservers,
# dafür braucht er keinen Build von Website und App.
#
#   testbaum.sh <ziel>
set -euo pipefail
ziel="${1:?Zielordner fehlt}"
umask 022

hash=0123456789abcdef0123456789abcdef
for stand in live staging; do
  web="$ziel/$stand"
  mkdir -p "$web"/{uber-mich,mein-angebot,blog,impressum,datenschutzerklarung,cookie-richtlinie,_astro,app/_expo/static/js/web}
  for seite in uber-mich mein-angebot blog impressum datenschutzerklarung cookie-richtlinie; do
    echo "<!doctype html><title>$seite</title>" >"$web/$seite/index.html"
  done
  echo '<!doctype html><link rel="stylesheet" href="/_astro/seite.Ab1_cd-2.css"><img src="/bild.webp" alt="">' >"$web/index.html"
  echo '<!doctype html><title>Nicht gefunden</title>' >"$web/404.html"
  echo 'body{}' >"$web/_astro/seite.Ab1_cd-2.css"
  echo 'Bild' >"$web/bild.webp"
  echo '<?xml version="1.0"?><rss/>' >"$web/feed.xml"
  echo '<?xml version="1.0"?><urlset/>' >"$web/sitemap.xml"
  echo '<?xml version="1.0"?><sitemapindex/>' >"$web/sitemap_index.xml"
  printf 'User-agent: *\nAllow: /\n' >"$web/robots.txt"
  # Beides darf der Server nie ausliefern.
  echo '<?php echo "geheim";' >"$web/kontakt.php"
  echo 'Options -Indexes' >"$web/.htaccess"
  echo "<!doctype html><script src=\"/app/_expo/static/js/web/entry-$hash.js\"></script>" >"$web/app/index.html"
  echo '// Bundle' >"$web/app/_expo/static/js/web/entry-$hash.js"
  echo 'Options -Indexes' >"$web/app/.htaccess"
done
printf 'User-agent: *\nDisallow: /\n' >"$ziel/staging/robots.txt"
