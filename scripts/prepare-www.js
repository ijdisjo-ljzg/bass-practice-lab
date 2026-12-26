const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const wwwDir = path.join(rootDir, 'www');

const FILES = [
  'index.html',
  'styles.css',
  'manifest.json',
  'sw.js',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'js/audio.js',
  'js/fretboard.js',
  'js/checkin.js',
  'js/app.js'
];

fs.rmSync(wwwDir, { recursive: true, force: true });
fs.mkdirSync(path.join(wwwDir, 'js'), { recursive: true });

for (const rel of FILES) {
  const src = path.join(rootDir, rel);
  const dst = path.join(wwwDir, rel);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing web asset: ${rel}`);
  }
  fs.copyFileSync(src, dst);
}

console.log(`Prepared www/ with ${FILES.length} web assets.`);
