# Third-Party-Notices

nit-x selbst steht unter der MIT-Lizenz; der vollständige Lizenztext liegt im Repository und im Produktions-Build unter [`/LICENSE`](LICENSE). Die unten aufgeführten Drittkomponenten bleiben unter ihren jeweiligen Lizenzen.

Diese Datei, die browserfreundliche HTML-Ansicht [`/THIRD_PARTY_NOTICES.html`](THIRD_PARTY_NOTICES.html), das Verzeichnis `licenses/`, das Verzeichnis `bergamot/` sowie `LICENSE` werden durch `npm run build` unverändert in `dist/` bereitgestellt und vom Service-Worker-SPA-Fallback ausgenommen. In einer bereitgestellten Installation sind sie deshalb unter `/LICENSE`, `/THIRD_PARTY_NOTICES.html`, `/THIRD_PARTY_NOTICES.md`, `/licenses/` und `/bergamot/NOTICE.txt` direkt abrufbar. Die npm-Versionsangaben beziehen sich auf `package-lock.json`; für Bergamot ist die maschinenlesbare [`SBOM.json`](bergamot/SBOM.json) mit exakten Quell-Pins und Artefakt-Hashes maßgeblich.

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
| Bergamot Translator einschließlich Worker und WASM-Engine | 0.4.9 (WASM `v0.4.5+4917c11`) | MPL-2.0 | [MPL-2.0](licenses/Bergamot-MPL-2.0.txt), [Quell- und Modellhinweise](bergamot/NOTICE.txt) |
| 30 statisch gelinkte Bergamot-WASM-/Runtime-Komponenten gemäß SBOM, unter anderem Marian, PCRE2 10.39, SentencePiece, Abseil, ONNX.js, Eigen, CLI11, fmt, musl und LLVM-Runtimes | Exakte Pins in [SBOM.json](bergamot/SBOM.json) | MIT, Apache-2.0, BSD-2/3-Clause, MPL-2.0, NCSA, zlib, CC0-1.0 u. a.; `any_type`: NOASSERTION | [Index und Originaltexte](licenses/Bergamot-WASM-Third-Party-LICENSES.txt) |
| Bergamot-Sprachmodelle, bei Bedarf von der offiziellen Registry geladen | Zur Laufzeit nachgeladen und gecacht | CC BY-SA 4.0 | [CC BY-SA 4.0](licenses/Bergamot-CC-BY-SA-4.0.txt), [Attribution](bergamot/NOTICE.txt) |

Die Datei `Vite-LICENSE.txt` enthält die Lizenz des Vite-Kerns einschließlich des ausgelieferten Modulepreload-Polyfills. Die weiteren, ausschließlich im Vite-Build-Werkzeug gebündelten Abhängigkeiten sind nicht Bestandteil des Application-Bundles.

## Lizenzwahl bei DOMPurify

DOMPurify 3.5.2 wird unter den Alternativen `MPL-2.0 OR Apache-2.0` angeboten. Für die Distribution durch nit-x wird **Apache License 2.0** gewählt. Der ursprüngliche Lizenzheader von DOMPurify nennt „(c) Cure53 and other contributors“ und verweist auf die beiden Lizenzen. Beide Lizenztexte sind zur vollständigen Dokumentation beigelegt; für die hier gewählte Distribution ist der Apache-2.0-Text maßgeblich. Diese Wahl ändert nicht die MIT-Lizenz des übrigen Projekts.

## Service-Worker-Loader (`@trickfilm400/rollup-plugin-off-main-thread`)

`workbox-build` bettet am Anfang des generierten Service Workers (`sw.js`) den kompakten AMD-Loader aus `@trickfilm400/rollup-plugin-off-main-thread` 3.0.0-pre1 (Fork von `@surma/rollup-plugin-off-main-thread`, Autoren: Surma und trickfilm400) unter der Apache License 2.0 ein. Der vollständige Lizenztext einschließlich „Copyright 2018 Google Inc.“ liegt unter [`licenses/Rollup-OMT-Apache-2.0.txt`](licenses/Rollup-OMT-Apache-2.0.txt).

## Bergamot-Engine, statisch gelinkte Bibliotheken und Sprachmodelle

Die Engine-Dateien `bergamot/translator.js` und `bergamot/worker/*` sind unveränderte Bestandteile des offiziellen npm-Pakets `@browsermt/bergamot-translator` 0.4.9. Die kompilierte WASM-Engine trägt die interne Versionskennung `v0.4.5+4917c11`. Der exakte [Quellcommit](https://github.com/browsermt/bergamot-translator/tree/4917c1124e394acd8deb78100b7c81a69999ffe8), die Artefakt-Hashes und sämtliche Komponenten-Pins stehen in [`bergamot/SBOM.json`](bergamot/SBOM.json). Die Engine steht dateiweise unter MPL-2.0; die MIT-Lizenz des übrigen nit-x-Codes wird dadurch nicht geändert.

Der [Bergamot-Lizenzindex](licenses/Bergamot-WASM-Third-Party-LICENSES.txt) verweist auf die originalen Lizenz- und Copyright-Texte unter `licenses/bergamot/`. Die Liste wurde aus den exakten rekursiven Quell-Pins, Build-Dateien und Binary-Symbolen erstellt. PCRE2 ist jetzt korrekt als **10.39** mit den Originalhinweisen von 2021 dokumentiert. Fehlende Komponenten wie ONNX.js, Eigen, Abseil, CLI11, cnpy, phf, pathie-cpp, fmt, half_float, mio sowie die Emscripten-/LLVM-Runtime sind ergänzt.

Für Eigen sind die Include-Umfänge `Eigen/Core` und `Eigen/Dense` dokumentiert. Die beiden LGPL-markierten Dateien `IterativeLinearSolvers/IncompleteLUT.h` und `SparseCholesky/SimplicialCholesky_impl.h` liegen außerhalb dieses Umfangs; ihre Pfade fehlen auch im Binary. Weitere geprüfte Ausschlüsse betreffen `nonbreaking_prefixes`, `zstr`, Marian-zlib, GPU-`reduce_all`, Marian-`ThreadPool` sowie libunwind und Sanitizer.

**Offener Provenienzpunkt:** `any_type` verweist in seinem Header auf Stack-Exchange-Material, für das im gepinnten Quellstand keine separate Lizenzgewährung liegt. Die SBOM führt die Komponente deshalb als `NOASSERTION` und `reviewRequired`; Details stehen in [`any_type-PROVENANCE.txt`](licenses/bergamot/any_type-PROVENANCE.txt). Ein erfolgreicher Dokumentationscheck ist für solche Einträge keine rechtliche Freigabe.

`bergamot/registry.json` stammt aus der offiziellen Bergamot-Registry und enthält 20 direkte Sprachpaare. Die eigentlichen Modelle werden erst bei Nutzung von den dort genannten Servern geladen und sind nicht Bestandteil des Repositories oder des Precaches. Vom Bergamot-Projekt erstellte Modelle stehen unter CC BY-SA 4.0; die Attribution umfasst das Bergamot-Projekt mit University of Edinburgh, Charles University, University of Sheffield, University of Tartu und Mozilla. Beitragstexte werden lokal verarbeitet und von der Integration nicht hochgeladen.

## Schriftart Inter

Die Schriftart Inter wird lokal über `@fontsource-variable/inter` 6.0.1 in den Produktions-Build gebündelt und nicht mehr extern von Google Fonts geladen. Sie bleibt unter der SIL Open Font License 1.1; der vollständige Lizenztext einschließlich Copyright-Hinweis liegt in [`licenses/Inter-OFL-1.1.txt`](licenses/Inter-OFL-1.1.txt).

## Reine Build-Abhängigkeiten

Weitere als `dev` gekennzeichnete Abhängigkeiten sind nicht Bestandteil der ausgelieferten SPA, soweit sie oben nicht ausdrücklich genannt sind. Dazu gehören unter anderem TypeScript (Apache-2.0), Lightning CSS (MPL-2.0), Pakete unter BlueOak-1.0.0 und `caniuse-lite` (CC-BY-4.0). Die vollständige Abhängigkeitsauflösung und ihre Lizenzmetadaten stehen in `package-lock.json`; die Lizenztexte befinden sich in den jeweiligen npm-Paketen. Bei einer separaten Weitergabe dieser Werkzeuge oder von `node_modules` sind deren jeweilige Lizenz- und Attribution-Pflichten gesondert zu erfüllen.

## Reproduzierbare Prüfung

Nach `npm ci` und `npm run build` prüft `npm run license:check` die SBOM, Artefakt-Hashes, vorgeschriebenen Copyright-Marker, Binary-Nachweise und Ausschlüsse sowie sämtliche lokalen Links in der Produktions-Distribution. Einträge mit `reviewRequired` werden ausdrücklich als Warnung ausgegeben.

## Marken und Projektzugehörigkeit

nit-x ist ein unabhängiges Projekt. Es besteht keine offizielle Verbindung zu X Corp., dem Mastodon-Projekt oder dem GoToSocial-Projekt; auch Sponsoring oder Unterstützung durch diese Projekte findet nicht statt. Die genannten Marken gehören ihren jeweiligen Inhabern. Die optische Anlehnung an X bedeutet keine Zugehörigkeit zu X.
