import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * Localizes Tailwind CSS and Three.js into public/vendor/ so the app runs
 * with ZERO external CDN dependencies in production self-hosting.
 * Run `npm install` first in an environment with npm registry access.
 */
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');
const vendorDir = path.join(publicDir, 'vendor');
const threeSrc = path.join(rootDir, 'node_modules', 'three');

if (!fs.existsSync(threeSrc)) {
  console.error('Error: node_modules/three not found. Run `npm install` first.');
  process.exit(1);
}

// 1. Compile static Tailwind CSS
fs.mkdirSync(vendorDir, { recursive: true });
execSync('npx tailwindcss -i ./src/input.css -o ./public/vendor/tailwind.css --minify', {
  cwd: rootDir,
  stdio: 'inherit',
});

// 2. Copy Three.js ESM module + OrbitControls addon into public/vendor/three/
const threeDest = path.join(vendorDir, 'three');
fs.mkdirSync(path.join(threeDest, 'addons', 'controls'), { recursive: true });
fs.copyFileSync(path.join(threeSrc, 'build', 'three.module.js'), path.join(threeDest, 'three.module.js'));
fs.copyFileSync(
  path.join(threeSrc, 'examples', 'jsm', 'controls', 'OrbitControls.js'),
  path.join(threeDest, 'addons', 'controls', 'OrbitControls.js')
);

// 3. Rewrite CDN tags in public/index.html to use local /vendor/ assets
const indexPath = path.join(publicDir, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');
html = html.replace(
  '<script src="https://cdn.tailwindcss.com"></script>',
  '<link rel="stylesheet" href="./vendor/tailwind.css" />'
);
html = html.replace(
  '"three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js"',
  '"three": "./vendor/three/three.module.js"'
);
html = html.replace(
  '"three/addons/": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"',
  '"three/addons/": "./vendor/three/addons/"'
);

fs.writeFileSync(indexPath, html, 'utf8');
console.log('Localized Tailwind CSS and Three.js into public/vendor/ — zero runtime CDN dependencies.');
