// Qualitäts-Tor (läuft in GitHub Actions und lokal: node tools/ci/guard.mjs):
// 1. geschützte Dateien sind bit-gleich (Git-Blob-Kennungen, unabhängig von Zeilenenden), 2. keine verbotenen Pfade, 3. keine Schlüssel im Quelltext.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs';
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const fail = [];
// --index prüft den vorgemerkten Stand (vor dem Commit), sonst HEAD
const staged = process.argv.includes('--index');
const rows = (staged ? git('ls-files', '-s') : git('ls-tree', '-r', 'HEAD')).split('\n').filter(Boolean).map((l) => { const [meta, file] = l.split('\t'), m = meta.split(' '); return { id: staged ? m[1] : m[2], file }; });
const tree = new Map(rows.map((r) => [r.file, r.id]));
const list = fs.readFileSync(new URL('./protected-files.txt', import.meta.url), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => ({ id: l.slice(0, 40), file: l.slice(42) }));
let same = 0;
for (const p of list) { if (tree.get(p.file) === p.id) same++; else fail.push(`geschützte Datei verändert oder weg: ${p.file}`); }
const FORBIDDEN = [/(^|\/)\.env(\.(?!example$)[^/]*)?$/, /^qa_tmp\//, /^backups\//, /^\.playwright-mcp\//, /^scripts\/blender\/blender_mcp_addon\.py$/, /(^|\/)node_modules\//, /\.(pem|p12|pfx|keystore|jks)$/i];
for (const f of tree.keys()) if (FORBIDDEN.some((r) => r.test(f))) fail.push(`verbotener Pfad im Repo: ${f}`);
const SECRETS = [['Google', /AIza[0-9A-Za-z_-]{35}/], ['ElevenLabs', /\bsk_[0-9a-f]{40,}\b/], ['Meshy', /\bmsy_[0-9A-Za-z]{24,}\b/], ['GitHub', /\b(ghp|gho|ghs|ghu)_[0-9A-Za-z]{36}\b|\bgithub_pat_[0-9A-Za-z_]{50,}\b/], ['AWS', /\bAKIA[0-9A-Z]{16}\b/], ['Anthropic', /\bsk-ant-[0-9A-Za-z_-]{20,}/], ['Schlüsseldatei', /-----BEGIN [A-Z ]*PRIVATE KEY-----/]];
let scanned = 0;
for (const f of tree.keys()) {
  if (!/\.(ts|js|mjs|cjs|json|md|html|css|ya?ml|py|ps1|sh|txt|toml|gradle|java|kt|xml|example)$/i.test(f) || !fs.existsSync(f)) continue;
  const s = fs.readFileSync(f, 'utf8'); scanned++;
  for (const [n, r] of SECRETS) if (r.test(s)) fail.push(`möglicher ${n}-Schlüssel in ${f}`); // der Fund selbst wird nie ausgegeben
}
console.log(`Geschützt: ${same}/${list.length} bit-gleich · ${tree.size} Dateien geprüft · ${scanned} Textdateien nach Schlüsseln durchsucht`);
if (fail.length) { for (const f of fail.slice(0, 40)) console.error('✗ ' + f); process.exit(1); }
console.log('✓ Qualitäts-Tor offen');
