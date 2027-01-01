# Third-Party-Notices

nit-x selbst steht unter der MIT-Lizenz; der vollständige Lizenztext liegt im Repository und im Produktions-Build unter [`/LICENSE`](LICENSE). Die unten aufgeführten Drittkomponenten bleiben unter ihren jeweiligen Lizenzen.

Diese Datei, die browserfreundliche HTML-Ansicht [`/THIRD_PARTY_NOTICES.html`](THIRD_PARTY_NOTICES.html), das Verzeichnis `licenses/` sowie `LICENSE` werden durch `npm run build` unverändert in `dist/` bereitgestellt und vom Service-Worker-SPA-Fallback ausgenommen. In einer bereitgestellten Installation sind sie deshalb unter `/LICENSE`, `/THIRD_PARTY_NOTICES.html`, `/THIRD_PARTY_NOTICES.md` und `/licenses/` direkt abrufbar. Die npm-Versionsangaben beziehen sich auf `package-lock.json`.

## Im Produktions-Build enthaltene Komponenten

| Komponente | Verwendete Version | Lizenz | Lizenztext |
| --- | --- | --- | --- |
| React, React DOM und Scheduler | 19.3.1, 19.3.1 und 0.28.0 | MIT | [React-LICENSE.txt](licenses/React-LICENSE.txt) |
| DOMPurify | 3.5.2 | Apache-2.0 gewählt; alternativ MPL-2.0 | [Apache-2.0](licenses/DOMPurify-Apache-2.0.txt), [MPL-2.0](licenses/DOMPurify-MPL-2.0.txt) |
| Regenerator Runtime, in DOMPurify gebündelt | Bestandteil von DOMPurify 3.5.2 | MIT | [Babel-Regenerator-LICENSE.txt](licenses/Babel-Regenerator-LICENSE.txt) |
| Lucide React einschließlich der darin genannten Feather-Icons | 1.96.0 | ISC; Feather-Icons: MIT | [Lucide-LICENSE.txt](licenses/Lucide-LICENSE.txt) |
| Inter Variable (`@fontsource-variable/inter`), lokal gebündelt | 6.0.1 | SIL OFL 1.1 | [Inter-OFL-1.1.txt](licenses/Inter-OFL-1.1.txt) |
| Vite, Modulepreload-Polyfill | 8.4.5 | MIT | [Vite-LICENSE.txt](licenses/Vite-LICENSE.txt) |
| vite-plugin-pwa, Client-Registrierung | 2.0.0 | MIT | [Vite-PWA-LICENSE.txt](licenses/Vite-PWA-LICENSE.txt) |
| Workbox Core, Precaching, Routing, Strategies und Window | 7.4.1 | MIT | [Workbox-LICENSE.txt](licenses/Workbox-LICENSE.txt) |
| `@trickfilm400/rollup-plugin-off-main-thread` (AMD-Loader in `sw.js`, Fork von `@surma/rollup-plugin-off-main-thread`) | 3.0.0-pre1 | Apache-2.0 | [Rollup-OMT-Apache-2.0.txt](licenses/Rollup-OMT-Apache-2.0.txt) |

Die Datei `Vite-LICENSE.txt` enthält die Lizenz des Vite-Kerns einschließlich des ausgelieferten Modulepreload-Polyfills. Die weiteren, ausschließlich im Vite-Build-Werkzeug gebündelten Abhängigkeiten sind nicht Bestandteil des Application-Bundles.

## Lizenzwahl bei DOMPurify

DOMPurify 3.5.2 wird unter den Alternativen `MPL-2.0 OR Apache-2.0` angeboten. Für die Distribution durch nit-x wird **Apache License 2.0** gewählt. Der ursprüngliche Lizenzheader von DOMPurify nennt „(c) Cure53 and other contributors“ und verweist auf die beiden Lizenzen. Beide Lizenztexte sind zur vollständigen Dokumentation beigelegt; für die hier gewählte Distribution ist der Apache-2.0-Text maßgeblich. Diese Wahl ändert nicht die MIT-Lizenz des übrigen Projekts.

## Service-Worker-Loader (`@trickfilm400/rollup-plugin-off-main-thread`)

`workbox-build` bettet am Anfang des generierten Service Workers (`sw.js`) den kompakten AMD-Loader aus `@trickfilm400/rollup-plugin-off-main-thread` 3.0.0-pre1 (Fork von `@surma/rollup-plugin-off-main-thread`, Autoren: Surma und trickfilm400) unter der Apache License 2.0 ein. Der vollständige Lizenztext einschließlich „Copyright 2018 Google Inc.“ liegt unter [`licenses/Rollup-OMT-Apache-2.0.txt`](licenses/Rollup-OMT-Apache-2.0.txt).

## Schriftart Inter

Die Schriftart Inter wird lokal über `@fontsource-variable/inter` 6.0.1 in den Produktions-Build gebündelt und nicht mehr extern von Google Fonts geladen. Sie bleibt unter der SIL Open Font License 1.1; der vollständige Lizenztext einschließlich Copyright-Hinweis liegt in [`licenses/Inter-OFL-1.1.txt`](licenses/Inter-OFL-1.1.txt).

## Reine Build-Abhängigkeiten

Weitere als `dev` gekennzeichnete Abhängigkeiten sind nicht Bestandteil der ausgelieferten SPA, soweit sie oben nicht ausdrücklich genannt sind. Dazu gehören unter anderem TypeScript (Apache-2.0), Lightning CSS (MPL-2.0), Pakete unter BlueOak-1.0.0 und `caniuse-lite` (CC-BY-4.0). Die vollständige Abhängigkeitsauflösung und ihre Lizenzmetadaten stehen in `package-lock.json`; die Lizenztexte befinden sich in den jeweiligen npm-Paketen. Bei einer separaten Weitergabe dieser Werkzeuge oder von `node_modules` sind deren jeweilige Lizenz- und Attribution-Pflichten gesondert zu erfüllen.

## Reproduzierbare Prüfung

Nach `npm ci` und `npm run build` prüft `npm run license:check` die MIT-Angaben, erforderlichen Lizenzdateien, byte-identischen Kopien und lokalen Links in der Produktions-Distribution sowie das Fehlen entfernter Übersetzungsartefakte und -referenzen. Die Prüfung ersetzt keine rechtliche Bewertung der Abhängigkeiten.

## Marken und Projektzugehörigkeit

nit-x ist ein unabhängiges Projekt. Es besteht keine offizielle Verbindung zu X Corp., dem Mastodon-Projekt oder dem GoToSocial-Projekt; auch Sponsoring oder Unterstützung durch diese Projekte findet nicht statt. Die genannten Marken gehören ihren jeweiligen Inhabern. Die optische Anlehnung an X bedeutet keine Zugehörigkeit zu X.
