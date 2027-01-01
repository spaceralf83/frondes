# Frondes

Ein Mastodon-/GoToSocial-Client in React + TypeScript mit chronologischer Timeline und responsivem 3-Spalten-Layout.

Frondes ist ein unabhängiges Projekt. Es besteht keine offizielle Verbindung zum Mastodon-Projekt oder zum GoToSocial-Projekt; auch Sponsoring oder Unterstützung durch diese Projekte findet nicht statt. Die genannten Marken gehören ihren jeweiligen Inhabern.

## MVP-Features

- **OAuth2-Authentifizierung (PKCE / S256)** für **GoToSocial** und **Mastodon**:
  - Automatische App-Registrierung (`/api/v1/apps`), Redirect-Flow (`/oauth/authorize` → `/oauth/callback`) und `application/x-www-form-urlencoded` Token-Austausch (`/oauth/token` – kompatibel mit GoToSocials `fosite` und Mastodons `doorkeeper`).
  - Optionaler manueller OOB-Code-Flow (`urn:ietf:wg:oauth:2.0:oob`) für lokale Tests.
  - Integrierter **Demo-Modus** zum sofortigen Ausprobieren ohne Server.
- **Home-Timeline** mit Inline-Composer, Boost-Anzeige, Content-Warning-Toggle, Medien-Grid und Paginierung.
- **Trending-Timeline** mit aggregierten Hashtag-Trends aus bis zu vier selbst verwalteten Mastodon-Instanzen und klickbarer Top-5-Karte in der Desktop-Spalte.
- **Zentrale Einstellungen** für Farbschema, Trending-Instanzen, PWA-Installation und Push-Benachrichtigungen.
- **Notifications-Timeline** mit Tabs (*Alle* & *Erwähnungen*) für Likes, Boosts, Follows und Mentions.
- **Native Push-Benachrichtigungen** für installierte PWAs über Web Push, inklusive Direktöffnung der Mitteilungen.
- **Suche & Follow/Unfollow**: Live-Suche nach lokalen und Remote-Accounts (`@user@server`, `resolve=true`) sowie Beiträgen mit direktem Folgen/Entfolgen.
- **Interaktionen**: Posts und Replies verfassen (inkl. Sichtbarkeit & CW), Beiträge liken (Favourite), boosten (Reblog), löschen sowie Thread- und Profilansicht.
- **Offline-Modus** mit einstellbarem Beitrags- und Medien-Cache, persistentem Postausgang und manuellem Sync.
- **Responsives Design**: 3-Spalten-Desktop-Layout, responsive Tablet/Mobile-Navigation, Farbschemata (*Hellgrün*, *Dunkelgrün*).

## Lokal starten

```bash
npm install
npm run dev
```

Für einen Produktions-Build:

```bash
npm run build
npm run preview
```

Tests ausführen:

```bash
npm test
```

## Trending

Die Trending-Timeline ruft `/api/v1/trends` direkt bei den konfigurierten Mastodon-Instanzen auf. Drei große Instanzen sind voreingestellt; unter **Einstellungen → Trending** lassen sich insgesamt bis zu vier Instanzen hinzufügen oder entfernen. Die Auswahl wird lokal im Browser gespeichert.

Hashtags werden ohne Berücksichtigung der Groß-/Kleinschreibung zusammengeführt und nach der summierten Zahl der gemeldeten Beiträge aus den jeweiligen Trend-Zeiträumen sortiert. Eine einzelne Instanz kann ausfallen, ohne die Ergebnisse der anderen zu blockieren. Da sich Instanzen und ihre Nutzergruppen überschneiden, sind die Summen keine eindeutige Fediverse-weite Reichweite. Für die direkten Browser-Abfragen muss die jeweilige Instanz den öffentlichen Endpoint per CORS freigeben.

In der Desktop-Ansicht zeigt die Karte unter den Serverinformationen die fünf nutzungsstärksten Hashtags. Ein Klick auf einen Trend öffnet die Beitragssuche für dieses Hashtag.

Dabei werden die Suchtreffer der eigenen Instanz zuerst auf Accounts eingegrenzt, denen du folgst. Das ist eine Filterung der gelieferten Suchtreffer, keine vollständige Durchsuchung der Historie aller gefolgten Accounts. Gibt es keine passenden Treffer, fragt Frondes zusätzlich die öffentlichen Tag-Timelines (`/api/v1/timelines/tag/:hashtag`) der anderen Trend-Quellserver ab. Die Ergebnisse werden dedupliziert und chronologisch zusammengeführt.

Externe Beiträge sind read-only und mit **„vom Quellserver“** sowie einem Link zum Original gekennzeichnet. Like, Boost, Reply und Lesezeichen werden für diese fremden Status-IDs nicht angeboten. Voraussetzung ist, dass der jeweilige Quellserver die Tag-Timeline öffentlich und per CORS freigibt.

## Offline-Modus

Unter **Einstellungen → Offline** lässt sich der Offline-Modus pro Account aktivieren und die maximale Zahl lokal gespeicherter Beiträge auf 1–500 festlegen. Nach der Aktivierung lädt Frondes die Timeline zunächst ausschließlich aus IndexedDB; automatische Timeline-Abrufe und Polling sind deaktiviert. Ein einmaliger manueller **Sync** ist nötig, um den Cache zu füllen oder zu aktualisieren.

Der Sync prüft zuerst `navigator.onLine` und ruft anschließend die Instanzinformationen als reale Verbindungsprobe ab. Erst danach werden Postausgang und Timeline verarbeitet. Neue Offline-Beiträge erscheinen unter **Geplant & Postausgang** und werden beim Sync in ihrer ursprünglichen Reihenfolge veröffentlicht. Neue Medien werden dafür zuerst hochgeladen; ein stabiler Idempotency-Key verhindert doppelte Beiträge bei einem wiederholten Sync.

Timeline-Beiträge, geplante Beiträge, Medienanhänge, Avatare, Header und Custom Emoji werden accountbezogen in IndexedDB gespeichert. Beim Sync werden die neuesten Beiträge geladen und anschließend die ältesten Einträge über dem konfigurierten Limit sowie nicht mehr referenzierte Mediendateien entfernt. Der Postausgang und seine lokalen Mediendateien bleiben auch über einen Browser-Neustart hinweg erhalten und werden niemals automatisch gesendet. Zum Deaktivieren des Offline-Modus muss er zuerst synchronisiert oder geleert werden.

## Push-Benachrichtigungen

Push-Benachrichtigungen werden unter **Einstellungen → App & Benachrichtigungen** aktiviert und benötigen HTTPS, einen Browser mit Web-Push-Unterstützung sowie einen Server mit VAPID-Schlüssel und `/api/v1/push/subscription`. Der OAuth-Login fragt den zusätzlichen Scope `push` nur an, wenn der Server einen VAPID-Schlüssel publiziert.

Nach einem Update auf eine Version mit Push-Unterstützung ist eine einmalige erneute Anmeldung nötig, damit bestehende Zugriffstoken den neuen Scope erhalten. Der Demo-Modus unterstützt keine echten Push-Nachrichten.

## Hinweis für GoToSocial

Stelle sicher, dass deine GoToSocial-Instanz per HTTPS (oder lokal mit erlaubter Redirect-URI) erreichbar ist. Falls deine lokale Test-Instanz keinen Redirect auf `http://localhost:5173/oauth/callback` zulässt, aktiviere auf dem Login-Screen einfach die Option **„Manueller OAuth2-Code (OOB)“**.

## Deployment (Caddy & Nginx)

Da **Frondes** eine reine statische Single-Page-Application (SPA) ohne eigenes Backend ist, wird keine eigene `systemd`-Unit benötigt. Nach `npm run build` reicht es, den Inhalt des Ordners `dist/` über einen Webserver (z. B. Caddy oder Nginx) per **HTTPS** auszuliefern.

> **Wichtig:**
> - **HTTPS** ist Voraussetzung für die PWA-Installation und den Service Worker.
> - Ein **SPA-Fallback auf `/index.html`** ist erforderlich, damit der OAuth2-Redirect auf `/oauth/callback` korrekt verarbeitet wird.

### 1a. Automatischer Abruf vom GitHub-Release (empfohlen)

Bei jedem erfolgreichen Push auf `main` veröffentlicht GitHub Actions das fertige Produktions-Build als `frondes-dist.tar.gz` samt `SHA256SUMS` im Rolling-Release `latest`.

Mit dem beiliegenden Skript [`deploy/update-frondes.sh`](deploy/update-frondes.sh) holt dein Server neue Builds automatisch ab, prüft die SHA-256-Prüfsumme, entpackt in `/var/www/frondes/releases/<sha>` und schaltet den Symlink `/var/www/frondes/current` atomar um (ältere Releases bleiben für schnelle Rollbacks erhalten):

```bash
sudo install -m 0755 deploy/update-frondes.sh /usr/local/bin/update-frondes.sh
sudo mkdir -p /var/www/frondes
sudo /usr/local/bin/update-frondes.sh
```

Für regelmäßige automatische Updates alle 15 Minuten via `systemd`-Timer:

```bash
sudo install -m 0644 deploy/frondes-update.service /etc/systemd/system/frondes-update.service
sudo install -m 0644 deploy/frondes-update.timer /etc/systemd/system/frondes-update.timer
sudo systemctl daemon-reload
sudo systemctl enable --now frondes-update.timer
```

> **Hinweis:** Bei Nutzung von `update-frondes.sh` zeige in deiner Caddy- oder Nginx-Konfiguration auf `/var/www/frondes/current` als Webroot statt `/var/www/frondes`. Optionale Anpassungen (`FRONDES_REPO`, `FRONDES_RELEASE_TAG`, `FRONDES_INSTALL_DIR`, `FRONDES_KEEP_RELEASES`) können in `/etc/default/frondes-update` hinterlegt werden.

### 1b. Alternativ: Manuell bauen und kopieren

```bash
npm install
npm run build
sudo mkdir -p /var/www/frondes
sudo cp -r dist/* /var/www/frondes/
```

### 2a. Betrieb mit Caddy

```caddy
frondes.deine-domain.de {
    root * /var/www/frondes/current
    encode gzip zstd
    @noCache path / /index.html /version.json /sw.js /manifest.webmanifest
    header @noCache Cache-Control "no-cache, no-store, must-revalidate"
    header /assets/* Cache-Control "public, max-age=31536000, immutable"
    try_files {path} /index.html
    file_server
}
```

Caddy kümmert sich automatisch um das TLS-Zertifikat (Let's Encrypt). *(Bei manuellem Deployment aus 1b stattdessen `root * /var/www/frondes` verwenden.)*

### 2b. Betrieb mit Nginx

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name frondes.deine-domain.de;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name frondes.deine-domain.de;

    # TLS-Zertifikate (z. B. via Certbot / Let's Encrypt)
    ssl_certificate     /etc/letsencrypt/live/frondes.deine-domain.de/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/frondes.deine-domain.de/privkey.pem;

    root /var/www/frondes/current;
    index index.html;

    # SPA-Fallback (wichtig für /oauth/callback)
    location / {
        try_files $uri $uri/ /index.html;
    }

    # Gehashte Build-Assets langfristig cachen
    location /assets/ {
        add_header Cache-Control "public, max-age=31536000, immutable";
    }

    # HTML-Einstieg, Versionsmanifest, Service Worker und Manifest nicht cachen
    location = /index.html {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
    }

    location = /version.json {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
    }

    location = /sw.js {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
    }

    location = /manifest.webmanifest {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
    }
}
```

*(Bei manuellem Deployment aus 1b stattdessen `root /var/www/frondes;` verwenden.)*

## Lizenzen und Drittkomponenten

Frondes steht unter der [MIT-Lizenz](LICENSE). Eingebundene Drittkomponenten bleiben unter ihren eigenen Lizenzen. Die für den Produktions-Build relevanten Hinweise stehen in [THIRD_PARTY_NOTICES.html](public/THIRD_PARTY_NOTICES.html) (browserfreundliche Ansicht) sowie [THIRD_PARTY_NOTICES.md](public/THIRD_PARTY_NOTICES.md); die vollständigen Lizenztexte liegen in [`public/licenses/`](public/licenses/).

Beim Build werden `LICENSE`, `THIRD_PARTY_NOTICES.html`, `THIRD_PARTY_NOTICES.md` und `licenses/` vollständig nach `dist/` (und ins Release-Archiv `frondes-dist.tar.gz`) übernommen und vom Service-Worker-SPA-Fallback (`navigateFallbackDenylist`) ausgenommen. Sie bleiben dadurch auch bei aktivem PWA-Service-Worker direkt unter `/LICENSE`, `/THIRD_PARTY_NOTICES.html`, `/THIRD_PARTY_NOTICES.md` und `/licenses/` abrufbar. Zusätzlich verlinken die App-Oberfläche (Einstellungen und Login) sowie `<link rel="license">` direkt auf diese Hinweise.

Die Notice deckt aktuell folgende ausgelieferte Komponenten ab:

- React, React DOM und Scheduler (MIT),
- DOMPurify (für die Distribution wird die Alternative Apache-2.0 der dualen Lizenz Apache-2.0/MPL-2.0 gewählt) sowie die darin gebündelte Regenerator Runtime (MIT),
- Lucide React (ISC, einschließlich der darin genannten Feather-Icons unter MIT),
- Inter Variable (`@fontsource-variable/inter`, SIL OFL 1.1), lokal im Produktions-Build gebündelt (keine externen Google-Fonts-Abfragen),
- das Vite-Modulepreload-Polyfill (MIT),
- vite-plugin-pwa und die verwendeten Workbox-Module (MIT) sowie der von `workbox-build` in `sw.js` eingebettete AMD-Loader aus `@trickfilm400/rollup-plugin-off-main-thread` (Apache-2.0).

Bei Aktualisierungen von Abhängigkeiten müssen die Versionen in den Notices und die beigelegten Lizenztexte anhand von `package-lock.json` und den installierten Paketen überprüft werden. Reine Build-Abhängigkeiten sind gesondert in der Notice erwähnt; bei ihrer separaten Weitergabe gelten ihre eigenen Lizenz- und Attribution-Pflichten.

Nach `npm ci` und `npm run build` validiert `npm run license:check` die MIT-Angaben, erforderlichen Lizenzdateien, byte-identischen Kopien und lokalen Links in `dist/` sowie das Fehlen entfernter Übersetzungsartefakte und -referenzen. Der Check ist eine technische Dokumentationsprüfung, keine rechtliche Freigabe.

