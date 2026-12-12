// Build platform-specific extension packages from shared src/ + platforms/<name>/manifest.json
// Usage: node build.cjs            -> builds all platforms
//        node build.cjs firefox    -> builds firefox only
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = __dirname;
const SRC = path.join(ROOT, 'src');
const PLAT = path.join(ROOT, 'platforms');
const OUT = path.join(ROOT, 'out');
const version = JSON.parse(fs.readFileSync(path.join(PLAT, 'chromium', 'manifest.json'), 'utf8')).version;

function copyDir(a, b) {
  if (!fs.existsSync(b)) fs.mkdirSync(b, { recursive: true });
  for (const e of fs.readdirSync(a, { withFileTypes: true })) {
    const s = path.join(a, e.name), d = path.join(b, e.name);
    if (e.isDirectory()) copyDir(s, d); else fs.copyFileSync(s, d);
  }
}
function zipDir(dir, zip) {
  // Use Python zipfile -> forward-slash entry names (Firefox jar reader needs '/').
  if (fs.existsSync(zip)) fs.unlinkSync(zip);
  execFileSync('py', ['-3', path.join(ROOT, 'pack.py'), dir, zip], { stdio: 'inherit' });
}

const targets = process.argv[2] ? [process.argv[2]] : ['chromium', 'firefox'];
fs.mkdirSync(OUT, { recursive: true });
for (const name of targets) {
  const mpath = path.join(PLAT, name, 'manifest.json');
  if (!fs.existsSync(mpath)) { console.error('No platform: ' + name); continue; }
  const staging = path.join(ROOT, '.stage-' + name);
  if (fs.existsSync(staging)) fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging, { recursive: true });
  copyDir(SRC, staging);
  fs.copyFileSync(mpath, path.join(staging, 'manifest.json'));
  // platform-specific extra files (e.g. firefox patches) if any
  const extra = path.join(PLAT, name, 'extra');
  if (fs.existsSync(extra)) copyDir(extra, staging);
  const ext = name === 'firefox' ? 'xpi' : 'zip';
  const zip = path.join(OUT, `Add-to-Shaarli-${name}-${version}.${ext}`);
  zipDir(staging, zip);
  fs.rmSync(staging, { recursive: true, force: true });
  console.log(`Built: ${zip} (${fs.statSync(zip).size} bytes)`);
}
