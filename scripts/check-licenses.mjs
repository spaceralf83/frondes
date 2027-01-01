import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = resolve(root, 'public');
const distDir = resolve(root, 'dist');
const licenseDir = resolve(publicDir, 'licenses');
const failures = [];
const warnings = [];

const check = (condition, message) => {
  if (!condition) failures.push(message);
};

const readText = (path) => readFileSync(path, 'utf8');
const inside = (parent, path) => path === parent || path.startsWith(parent + sep);
const collectFiles = (directory) => {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? collectFiles(path) : [path];
  });
};

const packageJson = JSON.parse(readText(resolve(root, 'package.json')));
const licenseText = readText(resolve(root, 'LICENSE'));
check(packageJson.license === 'MIT', 'package.json must declare MIT');
check(licenseText.includes('MIT License'), 'LICENSE missing MIT License heading');
check(licenseText.includes('Permission is hereby granted'), 'LICENSE missing MIT grant');
const packageLockPath = resolve(root, 'package-lock.json');
if (existsSync(packageLockPath)) {
  const packageLock = JSON.parse(readText(packageLockPath));
  check(packageLock.packages?.['']?.license === 'MIT', 'package-lock.json root package must declare MIT');
}

const requiredLicenseFiles = [
  'Babel-Regenerator-LICENSE.txt',
  'DOMPurify-Apache-2.0.txt',
  'DOMPurify-MPL-2.0.txt',
  'Inter-OFL-1.1.txt',
  'Lucide-LICENSE.txt',
  'React-LICENSE.txt',
  'Rollup-OMT-Apache-2.0.txt',
  'Vite-LICENSE.txt',
  'Vite-PWA-LICENSE.txt',
  'Workbox-LICENSE.txt',
];
for (const file of requiredLicenseFiles) {
  const path = resolve(licenseDir, file);
  check(existsSync(path), `Missing required license file: licenses/${file}`);
  if (existsSync(path)) check(readFileSync(path).length > 0, `Empty license file: licenses/${file}`);
}

const noticePaths = [
  resolve(root, 'LICENSE'),
  resolve(publicDir, 'THIRD_PARTY_NOTICES.md'),
  resolve(publicDir, 'THIRD_PARTY_NOTICES.html'),
];
for (const path of noticePaths) {
  check(existsSync(path), `Missing notice file: ${relative(root, path)}`);
}
const markdownNoticePath = resolve(publicDir, 'THIRD_PARTY_NOTICES.md');
const htmlNoticePath = resolve(publicDir, 'THIRD_PARTY_NOTICES.html');
if (existsSync(markdownNoticePath)) {
  const text = readText(markdownNoticePath);
  for (const marker of ['MIT-Lizenz', 'Marken und Projektzugehörigkeit', 'npm run license:check']) {
    check(text.includes(marker), `THIRD_PARTY_NOTICES.md missing ${marker}`);
  }
}
if (existsSync(htmlNoticePath)) {
  const text = readText(htmlNoticePath);
  for (const marker of ['MIT-Lizenz', 'Marken und Projektzugehörigkeit', 'npm run license:check']) {
    check(text.includes(marker), `THIRD_PARTY_NOTICES.html missing ${marker}`);
  }
}

const readmePath = resolve(root, 'README.md');
const readme = readText(readmePath);
check(readme.includes('unabhängiges Projekt'), 'README missing independence disclaimer');
check(readme.includes('npm run license:check'), 'README missing license-check command');
const login = readText(resolve(root, 'src/components/LoginView.tsx'));
check(login.includes('login-legal-disclaimer'), 'Login missing disclaimer class');
check(login.includes('keine offizielle Verbindung'), 'Login missing independence disclaimer');
check(packageJson.scripts?.['license:check'] === 'node scripts/check-licenses.mjs', 'package.json missing license:check script');
const ci = readText(resolve(root, '.github/workflows/ci.yml'));
check(ci.includes('npm run license:check'), 'CI missing license check');

const removedTerms = ['bergamot', 'any_type'];
const removedPaths = [
  resolve(root, 'src/translation'),
  resolve(publicDir, 'bergamot'),
  resolve(licenseDir, 'bergamot'),
  resolve(root, 'tests/cache.test.mjs'),
  resolve(root, 'tests/language.test.mjs'),
];
for (const path of removedPaths) {
  check(!existsSync(path), `Removed translation path is present: ${relative(root, path)}`);
}

const textExtensions = new Set(['.css', '.html', '.js', '.json', '.md', '.mjs', '.svg', '.ts', '.tsx', '.txt', '.webmanifest', '.yaml', '.yml']);
const sourceFiles = new Set([
  readmePath,
  resolve(root, 'package.json'),
  resolve(root, 'vite.config.ts'),
  resolve(root, '.oxlintrc.json'),
  resolve(root, '.github/workflows/ci.yml'),
]);
for (const directory of [resolve(root, 'src'), resolve(root, 'tests'), publicDir]) {
  for (const path of collectFiles(directory)) sourceFiles.add(path);
}
const checkRemovedReferences = (files, label) => {
  for (const path of files) {
    const extension = path.slice(path.lastIndexOf('.'));
    if (!textExtensions.has(extension)) continue;
    const text = readText(path).toLowerCase();
    for (const term of removedTerms) {
      check(!text.includes(term), `${label} contains removed reference ${term}: ${relative(root, path)}`);
    }
  }
};
checkRemovedReferences(sourceFiles, 'Source');

const extractLinks = (path, text) => {
  if (path.endsWith('.html')) {
    return [...text.matchAll(/href=["']([^"']+)["']/g)].map((match) => match[1]);
  }
  return [...text.matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g)].map((match) => match[1]);
};

const checkLinks = (source, targetDocument, targetRoot, label) => {
  if (!existsSync(source)) return;
  for (const link of extractLinks(source, readText(source))) {
    if (/^(?:https?:|mailto:|data:|#|\/\/)/.test(link) || link === '/') continue;
    const clean = link.split('#')[0].split('?')[0];
    if (!clean) continue;
    const target = clean.startsWith('/')
      ? resolve(targetRoot, `.${clean}`)
      : resolve(dirname(targetDocument), clean);
    check(inside(targetRoot, target), `${label} link escapes its root: ${link}`);
    check(existsSync(target), `Broken ${label} link in ${basename(source)}: ${link} -> ${target}`);
  }
};

checkLinks(readmePath, readmePath, root, 'repository');

let copiedFileCount = 0;
if (existsSync(distDir)) {
  const copySources = new Set(noticePaths);
  for (const path of collectFiles(licenseDir)) copySources.add(path);
  for (const source of copySources) {
    if (!existsSync(source)) continue;
    const target = source === resolve(root, 'LICENSE')
      ? resolve(distDir, 'LICENSE')
      : resolve(distDir, relative(publicDir, source));
    check(inside(distDir, target), `Invalid dist target for ${source}`);
    check(existsSync(target), `Missing dist copy: ${target}`);
    if (existsSync(target)) {
      check(readFileSync(source).equals(readFileSync(target)), `Stale dist copy: ${target}`);
      copiedFileCount += 1;
    }
  }

  for (const source of [markdownNoticePath, htmlNoticePath]) {
    const target = resolve(distDir, relative(publicDir, source));
    checkLinks(source, target, distDir, 'dist');
  }

  const distFiles = collectFiles(distDir);
  for (const path of distFiles) {
    const pathName = relative(distDir, path).toLowerCase();
    for (const term of removedTerms) {
      check(!pathName.includes(term), `Dist contains removed artifact ${term}: ${relative(root, path)}`);
    }
  }
  checkRemovedReferences(distFiles, 'Dist');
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
  const distState = existsSync(distDir) ? `${copiedFileCount} byte-identical dist copies and links` : 'without dist links';
  console.log(`License documentation check passed: ${requiredLicenseFiles.length} license files, ${noticePaths.length} notices, ${distState}.`);
}
