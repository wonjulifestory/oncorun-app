// Copy only public runtime assets; never deploy the repository root.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const output = path.join(root, '.wrangler', 'deploy-public');
const files = [
  '_headers', '404.html', 'index.html', 'privacy.html', 'app.js',
  'certificate.js', 'i18n.js', 'map.js', 'courses.js', 'intensity.js', 'config.js',
  'style.css', 'manifest.json', 'sw.js'
];
for (const folder of ['icons', 'img']) {
  for (const entry of fs.readdirSync(path.join(root, folder), { withFileTypes: true })) {
    assert(entry.isFile() && /\.(png|jpe?g|svg|webp|ico)$/i.test(entry.name), `Unexpected asset: ${folder}/${entry.name}`);
    files.push(`${folder}/${entry.name}`);
  }
}
// The service worker's complete cache list must exist in the upload.
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const match = sw.match(/const ASSETS = (\[[\s\S]*?\]);/);
assert(match, 'Service worker ASSETS list not found');
for (const asset of vm.runInNewContext(match[1], {}, { timeout: 1000 })) {
  assert(asset === './' || files.includes(asset.replace(/^\.\//, '')), `Missing precache asset: ${asset}`);
}
// Refuse to reuse a populated directory so old files cannot leak into a deployment.
fs.mkdirSync(path.dirname(output), { recursive: true });
assert(!fs.existsSync(output), `Remove the previous deployment output before rebuilding: ${output}`);
fs.mkdirSync(output);
for (const file of files) {
  const target = path.join(output, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(root, file), target);
}
console.log(`Prepared ${files.length} public files in ${output}`);
