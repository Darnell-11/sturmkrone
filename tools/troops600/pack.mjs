// Massentruppen 6.0: Entfernungsstufen (nur eigene Index-Sätze, dieselben Ecken) und Paket-Datei. Eingabe: roh.bin/roh.json + PNG aus packe.py, stufen.bin/json aus stufen.py
// Schreibt nach qa_tmp/…/f/troops/paket/ (Ablage zum Prüfen: `TRUPPEN=<ordner> npx vitest run tests/troops600.test.ts`). Erst `node pack.mjs --einlegen`
// legt das geprüfte Paket ins Spiel – immer zusammen mit dem passenden Code (`TROOP_PACK` in troopKit.ts = `fassung` hier).
import { copyFileSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'), W = ROOT + 'qa_tmp/600_aaa_masterwork/f/troops/', Z = W + 'paket/', SPIEL = ROOT + 'public/models/troops/';
// `--fassung=N`: ein Paket für den Code von morgen packen (Aufbau geändert), der erst beim Einlegen dazukommt
const FASSUNG = Number(process.argv.find((a) => a.startsWith('--fassung='))?.slice(10) ?? /TROOP_PACK = (\d+)/.exec(readFileSync(ROOT + 'src/entities/troops/troopKit.ts', 'utf8'))[1]);
/** Orte als Ganzzahlen: ±1 = ±2 m (Schritt 0,06 mm), 8 statt 12 Byte je Ecke; der Shader nimmt `POS_M` in troopKit.ts mal */
const POS_M = 2, ort = (P) => { const o = new Int16Array(P.length / 3 * 4); for (let i = 0; i < P.length / 3; i++) for (let k = 0; k < 3; k++) { const v = P[i * 3 + k] / POS_M; if (Math.abs(v) > 1) throw new Error('Ort zu weit außen: ' + P[i * 3 + k]); o[i * 4 + k] = Math.round(v * 32767); } return o; };
mkdirSync(Z, { recursive: true });
if (process.argv.includes('--einlegen')) {
  const f = JSON.parse(readFileSync(Z + 'truppen.json')).fassung;
  if (f !== FASSUNG) throw new Error(`Paket-Fassung ${f}, Code erwartet ${FASSUNG}`);
  for (const n of ['truppen_farbe.webp', 'truppen_maske.webp', 'truppen_relief.webp', 'truppen.bin', 'truppen.json']) copyFileSync(Z + n, SPIEL + n);
  console.log('eingelegt, Fassung', f); process.exit(0);
}
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const J = JSON.parse(readFileSync(W + 'roh.json')), B = readFileSync(W + 'roh.bin');
const arr = (T, [o, n]) => new T(B.buffer.slice(B.byteOffset + o, B.byteOffset + o + n));
// Anteil der Dreiecke je Teil: mittlere, ferne und fernste Stufe (die nahe zeigt alles)
const TEIL = { rumpf: [0.3, 0.12, 0.045], kopf: [0.42, 0.17, 0.06], bart: [0.45, 0.2, 0.08], hand: [0.3, 0.11, 0.04], schild: [0.5, 0.25, 0.1], waffe: [0.55, 0.28, 0.12], hut: [0.45, 0.2, 0.1] };
const aus = []; let len = 0;
const leg = (a) => { while (len % 4) { aus.push(Buffer.from([0])); len++; } const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), o = len; aus.push(b); len += b.length; return [o, b.length]; };
const info = { fassung: FASSUNG, knochen: J.knochen, zeilen: J.zeilen, gesichtszeilen: J.gesichtszeilen, statur: J.statur, bewegung: J.bewegung, typen: {} };
const SJ = JSON.parse(readFileSync(W + 'stufen.json')), SB = readFileSync(W + 'stufen.bin'), sarr = (T, [o, n]) => new T(SB.buffer.slice(SB.byteOffset + o, SB.byteOffset + o + n));
for (const [typ, t] of Object.entries(J.typen)) {
  const P = arr(Float32Array, t.P), N = arr(Int8Array, t.N), U = arr(Uint16Array, t.U), T = arr(Uint32Array, t.T), JW = arr(Uint16Array, t.JW), St = arr(Int8Array, t.St), n = t.ecken, G = SJ[typ], g = n + G.neu;
  const attr = new Float32Array(n * 5); for (let i = 0; i < n; i++) { attr[i * 5] = N[i * 4] / 127; attr[i * 5 + 1] = N[i * 4 + 1] / 127; attr[i * 5 + 2] = N[i * 4 + 2] / 127; attr[i * 5 + 3] = U[i * 2] / 65535; attr[i * 5 + 4] = U[i * 2 + 1] / 65535; }
  const teile = {}; const idx = []; let k = 0;
  for (const [name, a, , f0, f1] of t.teile) {
    const src = T.slice(f0 * 3, f1 * 3), q = TEIL[name.startsWith('hut_') ? 'hut' : name] ?? [0.4, 0.2, 0.08], st = [], fehler = [];
    // Uniform, Hüte, Hände, Zöpfe: Stufen aus stufen.py; Kopf (Gesichtsformen je Ecke), Schild und Waffe: dieselben Ecken, weniger Flächen
    for (let s = 0; s < 4; s++) { let I = src; if (s && G.teile[name]) I = sarr(Uint32Array, G.teile[name][s - 1]); else if (s) { const [r, e] = MeshoptSimplifier.simplifyWithAttributes(src, P, 3, attr, 5, [0.03, 0.03, 0.03, 0.2, 0.2], null, Math.round(src.length * q[s - 1] / 3) * 3, 0.2, s > 1 ? ['Permissive'] : []); I = r; fehler.push(+e.toFixed(4)); } st.push([k, I.length]); idx.push(I); k += I.length; }
    teile[name] = st; console.log(typ, name, st.map((x) => x[1] / 3).join(' / '), 'Fehler', fehler.join(' '));
  }
  if (g > 65535) throw new Error('zu viele Ecken: ' + g);
  const mehr = (A, B) => { const C = new A.constructor(A.length + B.length); C.set(A); C.set(B, A.length); return C; };
  const I = new Uint16Array(k); let o = 0; for (const x of idx) { I.set(x, o); o += x.length; }
  console.log(typ, 'Ecken', n, '+', G.neu, 'für die gröberen Stufen');
  info.typen[typ] = { ecken: g, P: leg(ort(mehr(P, sarr(Float32Array, G.P)))), N: leg(mehr(N, sarr(Int8Array, G.N))), U: leg(mehr(U, sarr(Uint16Array, G.U))), JW: leg(mehr(JW, sarr(Uint16Array, G.JW))), St: leg(mehr(St, sarr(Int8Array, G.St))), I: leg(I), teile };
}
info.pose = leg(arr(Uint16Array, J.pose));
writeFileSync(Z + 'truppen.bin', Buffer.concat(aus)); writeFileSync(Z + 'truppen.json', JSON.stringify(info));
await sharp(W + 'farbe.png').webp({ quality: 90, smartSubsample: true, effort: 6 }).toFile(Z + 'truppen_farbe.webp');
await sharp(W + 'maske.png').webp({ quality: 92, smartSubsample: true, effort: 6 }).toFile(Z + 'truppen_maske.webp');
await sharp(W + 'relief.png').webp({ quality: 88, smartSubsample: true, effort: 6 }).toFile(Z + 'truppen_relief.webp');
console.log('Bytes', len);
