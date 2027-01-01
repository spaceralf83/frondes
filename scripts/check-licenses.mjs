import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = resolve(root, 'public');
const distDir = resolve(root, 'dist');
const sbomPath = resolve(publicDir, 'bergamot/SBOM.json');
const failures = [];
const warnings = [];

const check = (condition, message) => {
  if (!condition) failures.push(message);
};

const readText = (path) => readFileSync(path, 'utf8');
const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const inside = (parent, path) => path === parent || path.startsWith(parent + sep);
const collectFiles = (directory) => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const path = resolve(directory, entry.name);
  return entry.isDirectory() ? collectFiles(path) : [path];
});

const sbom = JSON.parse(readText(sbomPath));
const requiredComponents = [
  'Bergamot Translator',
  'Marian',
  'ssplit-cpp',
  'PCRE2',
  'SentencePiece',
  'Protocol Buffers (protobuf-lite)',
  'darts_clone',
  'esaxx',
  'Abseil',
  'intgemm',
  'ONNX.js',
  'Eigen',
  'CLI11',
  'cnpy',
  'phf',
  'pathie-cpp',
  'fmt',
  'spdlog',
  'yaml-cpp',
  'sse_mathfun',
  'half_float',
  'mio',
  'any_type',
  'Emscripten',
  'musl',
  'libc++',
  'libc++abi',
  'compiler-rt',
  'dlmalloc',
  'Node.js',
];

check(sbom.schemaVersion === 1, 'Unsupported SBOM schemaVersion');
check(Array.isArray(sbom.components), 'SBOM components must be an array');
check(Array.isArray(sbom.exclusions), 'SBOM exclusions must be an array');

const componentNames = new Set();
const noticeFiles = new Set();
for (const component of sbom.components) {
  check(typeof component.name === 'string' && component.name.length > 0, 'Component without a name');
  check(!componentNames.has(component.name), `Duplicate component: ${component.name}`);
  componentNames.add(component.name);
  check(typeof component.version === 'string' && component.version.length > 0, `${component.name}: missing version`);
  check(typeof component.license === 'string' && component.license.length > 0, `${component.name}: missing license`);
  check(typeof component.source === 'string' && component.source.startsWith('https://'), `${component.name}: invalid source URL`);
  check(Array.isArray(component.notices) && component.notices.length > 0, `${component.name}: no notices`);

  for (const notice of component.notices) {
    const path = resolve(dirname(sbomPath), notice.file);
    check(inside(publicDir, path), `${component.name}: notice outside public/: ${notice.file}`);
    check(existsSync(path), `${component.name}: missing notice ${notice.file}`);
    if (!existsSync(path)) continue;
    noticeFiles.add(path);
    const text = readText(path);
    for (const marker of notice.contains) {
      check(text.includes(marker), `${component.name}: marker ${JSON.stringify(marker)} missing in ${notice.file}`);
    }
  }

  if (component.reviewRequired) {
    check(component.license === 'NOASSERTION', `${component.name}: reviewRequired requires NOASSERTION`);
    check(typeof component.reviewNote === 'string' && component.reviewNote.length > 0, `${component.name}: missing reviewNote`);
    warnings.push(`${component.name}: ${component.reviewNote}`);
  }
}

for (const name of requiredComponents) {
  check(componentNames.has(name), `Required component missing from SBOM: ${name}`);
}
check(componentNames.size === requiredComponents.length, `Expected ${requiredComponents.length} components, found ${componentNames.size}`);

for (const [file, expectedHash] of Object.entries(sbom.artifact.files)) {
  const path = resolve(publicDir, 'bergamot', file);
  check(inside(resolve(publicDir, 'bergamot'), path), `Artifact outside public/bergamot: ${file}`);
  check(existsSync(path), `Missing artifact: ${file}`);
  if (existsSync(path)) {
    check(sha256(path) === expectedHash, `Artifact SHA-256 mismatch: ${file}`);
  }
}

const wasmPath = resolve(publicDir, 'bergamot/worker/bergamot-translator-worker.wasm');
const wasm = readFileSync(wasmPath).toString('latin1');
for (const component of sbom.components) {
  for (const marker of component.binaryMarkers ?? []) {
    check(wasm.includes(marker), `${component.name}: binary marker ${JSON.stringify(marker)} missing`);
  }
}

for (const exclusion of sbom.exclusions) {
  check(typeof exclusion.name === 'string' && exclusion.name.length > 0, 'Exclusion without a name');
  check(typeof exclusion.reason === 'string' && exclusion.reason.length > 0, `${exclusion.name}: missing reason`);
  for (const marker of exclusion.binaryAbsentMarkers ?? []) {
    check(!wasm.includes(marker), `${exclusion.name}: excluded marker ${JSON.stringify(marker)} is present`);
  }
  for (const pattern of exclusion.binaryAbsentPatterns ?? []) {
    check(!new RegExp(pattern).test(wasm), `${exclusion.name}: excluded pattern ${JSON.stringify(pattern)} matches`);
  }
}

const indexPath = resolve(publicDir, 'licenses/Bergamot-WASM-Third-Party-LICENSES.txt');
const indexText = readText(indexPath);
noticeFiles.add(indexPath);
for (const component of sbom.components) {
  check(indexText.includes(component.name), `License index missing component: ${component.name}`);
  for (const notice of component.notices) {
    const indexReference = `bergamot/${basename(notice.file)}`;
    check(indexText.includes(indexReference), `License index missing ${indexReference} for ${component.name}`);
  }
}

const bergamotNoticePath = resolve(publicDir, 'bergamot/NOTICE.txt');
const bergamotNotice = readText(bergamotNoticePath);
noticeFiles.add(bergamotNoticePath);
noticeFiles.add(sbomPath);
for (const marker of ['SBOM.json', 'PCRE2 10.39', 'Eigen', 'any_type', 'reviewRequired']) {
  check(bergamotNotice.includes(marker), `Bergamot NOTICE missing ${marker}`);
}

for (const path of [resolve(publicDir, 'THIRD_PARTY_NOTICES.md'), resolve(publicDir, 'THIRD_PARTY_NOTICES.html')]) {
  const text = readText(path);
  noticeFiles.add(path);
  for (const marker of ['SBOM.json', 'any_type', 'reviewRequired', 'Marken und Projektzugehörigkeit']) {
    check(text.includes(marker), `${basename(path)} missing ${marker}`);
  }
}

const readme = readText(resolve(root, 'README.md'));
check(readme.includes('SBOM.json'), 'README missing SBOM reference');
check(readme.includes('unabhängiges Projekt'), 'README missing independence disclaimer');
check(readme.includes('npm run license:check'), 'README missing license-check command');
const login = readText(resolve(root, 'src/components/LoginView.tsx'));
check(login.includes('login-legal-disclaimer'), 'Login missing disclaimer class');
check(login.includes('keine offizielle Verbindung'), 'Login missing independence disclaimer');
const packageJson = JSON.parse(readText(resolve(root, 'package.json')));
check(packageJson.scripts?.['license:check'] === 'node scripts/check-licenses.mjs', 'package.json missing license:check script');
const ci = readText(resolve(root, '.github/workflows/ci.yml'));
check(ci.includes('npm run license:check'), 'CI missing license check');

const extractLinks = (path, text) => {
  if (path.endsWith('.html')) {
    return [...text.matchAll(/href=["']([^"']+)["']/g)].map((match) => match[1]);
  }
  if (path.endsWith('.txt')) {
    const links = [...text.matchAll(/(?:\.\.\/|\.\/)[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*/g)].map((match) => match[0]);
    if (path === indexPath) {
      links.push(...[...text.matchAll(/(?:^|[\s(])(bergamot\/[A-Za-z0-9_.-]+)/g)].map((match) => match[1]));
    }
    if (path === bergamotNoticePath) links.push('SBOM.json', 'LICENSE');
    return links;
  }
  return [...text.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g)].map((match) => match[1]);
};

if (existsSync(distDir)) {
  const copiedFiles = new Set(noticeFiles);
  for (const directory of [resolve(publicDir, 'licenses'), resolve(publicDir, 'bergamot')]) {
    for (const path of collectFiles(directory)) copiedFiles.add(path);
  }
  copiedFiles.add(resolve(root, 'LICENSE'));
  for (const source of copiedFiles) {
    const target = source === resolve(root, 'LICENSE')
      ? resolve(distDir, 'LICENSE')
      : resolve(distDir, relative(publicDir, source));
    check(inside(distDir, target), `Invalid dist target for ${source}`);
    check(existsSync(target), `Missing dist copy: ${target}`);
    if (existsSync(target)) {
      check(readFileSync(source).equals(readFileSync(target)), `Stale dist copy: ${target}`);
    }
  }

  const documents = [
    resolve(publicDir, 'THIRD_PARTY_NOTICES.md'),
    resolve(publicDir, 'THIRD_PARTY_NOTICES.html'),
    bergamotNoticePath,
    indexPath,
  ];
  for (const source of documents) {
    const distDocument = resolve(distDir, relative(publicDir, source));
    for (const link of extractLinks(source, readText(source))) {
      if (/^(?:https?:|mailto:|data:|#)/.test(link) || link === '/') continue;
      const clean = link.split('#')[0].split('?')[0].replace(/[.,;:]+$/, '');
      if (!clean) continue;
      const target = clean.startsWith('/')
        ? resolve(distDir, `.${clean}`)
        : resolve(dirname(distDocument), clean);
      check(inside(distDir, target), `Link escapes dist in ${basename(source)}: ${link}`);
      check(existsSync(target), `Broken dist link in ${basename(source)}: ${link} -> ${target}`);
    }
  }
} else {
  warnings.push('dist/ is absent; production-build copy and link checks were skipped. Run npm run build first.');
}

for (const warning of warnings) {
  console.warn(`WARNING: ${warning}`);
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`ERROR: ${failure}`);
  }
  console.error(`License documentation check failed with ${failures.length} error(s).`);
  process.exitCode = 1;
} else {
  const distState = existsSync(distDir) ? 'and dist links' : 'without dist links';
  console.log(`License documentation check passed: ${componentNames.size} components, ${sbom.exclusions.length} exclusions, ${Object.keys(sbom.artifact.files).length} artifact hashes ${distState}.`);
}
