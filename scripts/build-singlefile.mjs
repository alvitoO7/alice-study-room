import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleEntryModule } from './bundle-modules.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');
const distDir = path.join(rootDir, 'dist');

const htmlPath = path.join(publicDir, 'index.html');
const entryModulePath = path.join(rootDir, 'src', 'main.js');
const tailwindCssPath = path.join(publicDir, 'vendor', 'tailwind.css');
const appCssPath = path.join(publicDir, 'styles', 'app.css');
const refPath = path.join(publicDir, 'assets', 'reference.jpg');
const portraitsDir = path.join(publicDir, 'assets', 'portraits');

let html = fs.readFileSync(htmlPath, 'utf8');

// 0. Bundle modular src/**/*.js ES modules into a single inline <script type="module">
const moduleScriptTag = '<script type="module" src="./src/main.js"></script>';
if (!html.includes(moduleScriptTag)) {
  throw new Error(`Could not find ${moduleScriptTag} in public/index.html`);
}
const { code: bundledJs, graph } = bundleEntryModule(entryModulePath, {
  rootDir,
  includeExternalImports: true,
  verifySyntax: true,
});
// Use function replacement so `$` sequences inside bundled JS are never interpreted as regex backreferences
html = html.replace(moduleScriptTag, () => `<script type="module">\n${bundledJs}  </script>`);

// 1. Switch from self-hosted proxy to Gemini Canvas fallback runtime (const apiKey = "" injection)
html = html.replace('<html lang="en" data-api-proxy="/api/gemini">', '<html lang="en" data-canvas-fallback="true">');

// 2. Inline precompiled Tailwind CSS (keeps zero runtime Tailwind CDN dependency) & extracted app.css
const tailwindLink = '<link rel="stylesheet" href="./vendor/tailwind.css" />';
if (html.includes(tailwindLink) && fs.existsSync(tailwindCssPath)) {
  const css = fs.readFileSync(tailwindCssPath, 'utf8');
  html = html.replace(tailwindLink, () => `<style id="tailwind-compiled">${css}</style>`);
}
const appCssLink = '<link rel="stylesheet" href="./styles/app.css" />';
if (html.includes(appCssLink) && fs.existsSync(appCssPath)) {
  const appCss = fs.readFileSync(appCssPath, 'utf8');
  html = html.replace(appCssLink, () => `<style id="app-styles">\n${appCss}</style>`);
}

// 3. Rewrite local vendor Three.js importmap paths to pinned jsDelivr r160 for standalone single-file HTML
html = html
  .replace('"three": "./vendor/three/three.module.js"', '"three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js"')
  .replace('"three/addons/": "./vendor/three/addons/"', '"three/addons/": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"');

// 4. Inline default reference photo as base64 data URI
const refB64 = fs.readFileSync(refPath).toString('base64');
const refTarget = "const DEFAULT_REFERENCE_DATA_URL = './assets/reference.jpg';";
if (!html.includes(refTarget)) {
  throw new Error('Could not find DEFAULT_REFERENCE_DATA_URL placeholder in bundled source');
}
html = html.replace(refTarget, () => `const DEFAULT_REFERENCE_DATA_URL = 'data:image/jpeg;base64,${refB64}';`);

// 5. Inline all 37 WebP portraits into PREBUILT_RED_PORTRAITS
const preMatch = html.match(/const PREBUILT_RED_PORTRAITS = (\{.*?\});/);
if (!preMatch) {
  throw new Error('Could not find PREBUILT_RED_PORTRAITS in bundled source');
}
const externalMap = JSON.parse(preMatch[1]);
const inlinedMap = {};
for (const key of Object.keys(externalMap)) {
  const p = path.join(portraitsDir, `${key}.webp`);
  inlinedMap[key] = `data:image/webp;base64,${fs.readFileSync(p).toString('base64')}`;
}
html = html.replace(preMatch[0], () => `const PREBUILT_RED_PORTRAITS = ${JSON.stringify(inlinedMap)};`);

// 6. Inline PREBUILT_OUTFIT_PORTRAITS (cream, denim, green)
const outfitMatch = html.match(/const PREBUILT_OUTFIT_PORTRAITS = (\{[\s\S]*?\n\s*\});/);
if (!outfitMatch) {
  throw new Error('Could not find PREBUILT_OUTFIT_PORTRAITS in bundled source');
}
const outfitMap = JSON.parse(outfitMatch[1]);
const inlinedOutfits = {};
for (const [outfit, exprs] of Object.entries(outfitMap)) {
  inlinedOutfits[outfit] = {};
  for (const [expr, rel] of Object.entries(exprs)) {
    const fileName = path.basename(rel);
    const p = path.join(portraitsDir, fileName);
    inlinedOutfits[outfit][expr] = `data:image/webp;base64,${fs.readFileSync(p).toString('base64')}`;
  }
}
html = html.replace(outfitMatch[0], () => `const PREBUILT_OUTFIT_PORTRAITS = ${JSON.stringify(inlinedOutfits)};`);

// 7. Inline PREBUILT_VOICE_CLIPS (default Alice voice cue pack) as base64 data URIs
const voicesDir = path.join(publicDir, 'assets', 'voices');
const voiceMatch = html.match(/const PREBUILT_VOICE_CLIPS = (\{[\s\S]*?\});/);
if (!voiceMatch) {
  throw new Error('Could not find PREBUILT_VOICE_CLIPS in bundled source');
}
if (fs.existsSync(voicesDir)) {
  const voiceMap = JSON.parse(voiceMatch[1]);
  const inlinedVoices = {};
  for (const [expr, rel] of Object.entries(voiceMap)) {
    const fileName = path.basename(rel);
    const p = path.join(voicesDir, fileName);
    if (fs.existsSync(p)) {
      inlinedVoices[expr] = `data:audio/mpeg;base64,${fs.readFileSync(p).toString('base64')}`;
    }
  }
  html = html.replace(voiceMatch[0], () => `const PREBUILT_VOICE_CLIPS = ${JSON.stringify(inlinedVoices)};`);
}

fs.mkdirSync(distDir, { recursive: true });
const manifestPath = path.join(rootDir, 'android', 'AndroidManifest.xml');
let appVersion = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')).version || '2.8.0-beta';
if (fs.existsSync(manifestPath)) {
  const m = fs.readFileSync(manifestPath, 'utf8').match(/android:versionName="([^"]+)"/);
  if (m && m[1]) appVersion = m[1];
}
const outPath = path.join(distDir, `alice_study_room_v${appVersion}.html`);
fs.writeFileSync(outPath, html, 'utf8');
console.log(`Built single-file Canvas edition (${graph.order.length} ES modules bundled): ${outPath} (${html.length} bytes)`);
