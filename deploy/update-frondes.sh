#!/usr/bin/env bash
set -euo pipefail

# Lädt das aktuelle Produktions-Build von Frondes aus dem GitHub-Release herunter,
# prüft die SHA-256-Prüfsumme und schaltet /var/www/frondes/current atomar um.

REPO="${FRONDES_REPO:-spaceralf83/frondes}"
RELEASE_TAG="${FRONDES_RELEASE_TAG:-latest}"
INSTALL_DIR="${FRONDES_INSTALL_DIR:-/var/www/frondes}"
KEEP_RELEASES="${FRONDES_KEEP_RELEASES:-5}"
ARCHIVE_NAME="frondes-dist.tar.gz"
BASE_URL="${FRONDES_BASE_URL:-https://github.com/${REPO}/releases/download/${RELEASE_TAG}}"

FORCE=0
for arg in "$@"; do
  case "$arg" in
    --force|-f)
      FORCE=1
      ;;
    --help|-h)
      cat <<EOF
Verwendung: $(basename "$0") [--force]

Umgebungsvariablen:
  FRONDES_REPO           GitHub-Repository (Standard: spaceralf83/frondes)
  FRONDES_RELEASE_TAG    Release-Tag (Standard: latest)
  FRONDES_INSTALL_DIR    Zielverzeichnis auf dem Server (Standard: /var/www/frondes)
  FRONDES_KEEP_RELEASES  Anzahl behaltener älterer Releases (Standard: 5)
  FRONDES_BASE_URL       Eigene Download-Basis-URL (Standard: GitHub Release URL)
EOF
      exit 0
      ;;
    *)
      echo "Unbekannte Option: $arg" >&2
      exit 2
      ;;
  esac
done

for cmd in curl tar sha256sum mktemp ln mv; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Fehlendes Werkzeug: $cmd" >&2
    exit 1
  fi
done

if ! [[ "$KEEP_RELEASES" =~ ^[0-9]+$ ]] || [ "$KEEP_RELEASES" -lt 1 ]; then
  echo "FRONDES_KEEP_RELEASES muss eine positive Ganzzahl sein (aktuell: $KEEP_RELEASES)." >&2
  exit 1
fi

mkdir -p "${INSTALL_DIR}/releases"

# Parallele Läufe (z. B. überschneidende Timer/Cronjobs) serialisieren
if command -v flock >/dev/null 2>&1; then
  exec 9>"${INSTALL_DIR}/.update.lock"
  if ! flock -n 9; then
    echo "Ein anderes Frondes-Update läuft bereits."
    exit 0
  fi
fi

TMP_DIR="$(mktemp -d)"
STAGING_DIR=""
cleanup() {
  rm -rf "$TMP_DIR"
  if [ -n "$STAGING_DIR" ] && [ -d "$STAGING_DIR" ]; then
    rm -rf "$STAGING_DIR"
  fi
}
trap cleanup EXIT

CURL_ARGS=(--fail --silent --show-error --location --connect-timeout 15 --max-time 120)

curl "${CURL_ARGS[@]}" "${BASE_URL}/SHA256SUMS" -o "${TMP_DIR}/SHA256SUMS"

CHECKSUM_LINE="$(grep -E "^[0-9a-f]{64}[[:space:]]+\*?${ARCHIVE_NAME}$" "${TMP_DIR}/SHA256SUMS" | head -n 1 || true)"
if [ -z "$CHECKSUM_LINE" ]; then
  echo "Ungültige oder unerwartete SHA256SUMS-Datei von ${BASE_URL}/SHA256SUMS" >&2
  exit 1
fi

REMOTE_SHA="${CHECKSUM_LINE%%[[:space:]]*}"
SHORT_SHA="${REMOTE_SHA:0:12}"
CURRENT_SHA_FILE="${INSTALL_DIR}/.current-sha256"
CURRENT_LINK="${INSTALL_DIR}/current"

if [ "$FORCE" -eq 0 ] && [ -f "$CURRENT_SHA_FILE" ] && [ -f "${CURRENT_LINK}/index.html" ]; then
  LOCAL_SHA="$(tr -d '[:space:]' < "$CURRENT_SHA_FILE")"
  if [ "$LOCAL_SHA" = "$REMOTE_SHA" ]; then
    echo "Frondes ist bereits aktuell (${SHORT_SHA})."
    exit 0
  fi
fi

echo "Lade neues Frondes-Build (${SHORT_SHA})..."
curl "${CURL_ARGS[@]}" "${BASE_URL}/${ARCHIVE_NAME}" -o "${TMP_DIR}/${ARCHIVE_NAME}"

printf '%s  %s\n' "$REMOTE_SHA" "$ARCHIVE_NAME" > "${TMP_DIR}/expected.sha256"
(cd "$TMP_DIR" && sha256sum -c expected.sha256 >/dev/null)

STAGING_DIR="${INSTALL_DIR}/releases/.staging-${REMOTE_SHA}-$$"
TARGET_DIR="${INSTALL_DIR}/releases/${REMOTE_SHA}"
mkdir -p "$STAGING_DIR"

# -m setzt aktuelle Zeitstempel statt @0 aus dem reproduzierbaren Archiv,
# damit Webserver frische Last-Modified-/ETag-Header für index.html & version.json senden
tar -xzmf "${TMP_DIR}/${ARCHIVE_NAME}" -C "$STAGING_DIR" --no-same-owner --no-same-permissions

if [ ! -f "${STAGING_DIR}/index.html" ]; then
  echo "Heruntergeladenes Archiv enthält keine index.html – Abbruch." >&2
  exit 1
fi

chmod -R a+rX "$STAGING_DIR"

# Zielverzeichnis ersetzen, falls derselbe Hash per --force erneut ausgerollt wird
if [ -d "$TARGET_DIR" ]; then
  OLD_DIR="${INSTALL_DIR}/releases/.old-${REMOTE_SHA}-$$"
  mv "$TARGET_DIR" "$OLD_DIR"
  mv "$STAGING_DIR" "$TARGET_DIR"
  STAGING_DIR=""
  rm -rf "$OLD_DIR"
else
  mv "$STAGING_DIR" "$TARGET_DIR"
  STAGING_DIR=""
fi

# Atomarer Symlink-Wechsel auf die neue Version
TMP_LINK="${INSTALL_DIR}/.current.tmp.$$"
ln -sfn "releases/${REMOTE_SHA}" "$TMP_LINK"
mv -Tf "$TMP_LINK" "$CURRENT_LINK"

TMP_SHA="${INSTALL_DIR}/.current-sha256.tmp.$$"
printf '%s\n' "$REMOTE_SHA" > "$TMP_SHA"
mv -f "$TMP_SHA" "$CURRENT_SHA_FILE"

# Ältere Releases aufräumen (aktuelles Release immer behalten)
KEPT=1
while IFS= read -r dir_path; do
  dir_name="$(basename "$dir_path")"
  if ! [[ "$dir_name" =~ ^[0-9a-f]{64}$ ]]; then
    continue
  fi
  if [ "$dir_name" = "$REMOTE_SHA" ]; then
    continue
  fi
  if [ "$KEPT" -lt "$KEEP_RELEASES" ]; then
    KEPT=$((KEPT + 1))
  else
    rm -rf "$dir_path"
  fi
done < <(find "${INSTALL_DIR}/releases" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' | sort -rn | cut -d' ' -f2-)

echo "Frondes erfolgreich auf Build ${SHORT_SHA} aktualisiert (${CURRENT_LINK} -> releases/${REMOTE_SHA})."
