import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { gzipSync } from 'node:zlib';

const [archivePath, outputPath] = process.argv.slice(2);
if (archivePath && !outputPath) throw new Error('Specify a separate local output path for an archive-backed preview.');
const readSource = (name) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
const sources = ['indicators.mjs', 'chart.mjs', 'criteria.mjs', 'demo-data.mjs', 'scan-import.mjs', 'published-snapshot.mjs', 'dashboard.mjs'];
const script = sources.map((path) => readSource(path).replace(/^import [^\n]+\n/gm, '').replace(/^export /gm, '')).join('\n\n');
const escapeAttribute = (value) => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
if (archivePath && statSync(archivePath).size > 32 * 1024 * 1024) throw new Error('The archive exceeds 32 MB.');
const file = archivePath ? readFileSync(archivePath) : null;
const isJson = archivePath?.endsWith('.json');
const name = archivePath ? `${basename(archivePath)}${isJson ? '.gz' : ''}` : '';
const archive = file ? `  <script id="embedded-scan-zip" type="application/octet-stream" data-name="${escapeAttribute(name)}">${(isJson ? gzipSync(file) : file).toString('base64')}</script>\n` : '';
const result = readSource('dashboard.template.html')
  .replace('  <link rel="stylesheet" href="styles.css">', () => `  <style>\n${readSource('styles.css')}\n  </style>`)
  .replace('  <script type="module" src="dashboard.mjs"></script>\n', '')
  .replace('</body>', () => `${archive}  <script>\n(() => {\n'use strict';\n${script}\n})();\n  </script>\n</body>`);
const outputs = outputPath ? [outputPath] : ['index.html', 'preview.html'].map((name) => new URL(name, import.meta.url));
for (const output of outputs) {
  const filename = encodeURIComponent(basename(typeof output === 'string' ? output : output.pathname));
  writeFileSync(output, '<!-- Self-contained preview generated from the dashboard source files. -->\n' + result.replace('href="index.html"', `href="${filename}"`));
}
