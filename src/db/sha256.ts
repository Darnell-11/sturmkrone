// 6.0: SHA-256 ohne Wartezeit. `crypto.subtle` rechnet nur asynchron und nur auf sicheren Seiten – die Sicherung vor der ersten Migration muss aber
// fertig sein, bevor irgendetwas anderes in den Browser-Speicher schreibt. Rein, ohne DOM.

const K = new Uint32Array(64);
const H0 = new Uint32Array(8);
{
  // Konstanten nach FIPS 180-4: Nachkommastellen der Quadrat- und Kubikwurzeln der ersten Primzahlen
  let n = 0;
  for (let c = 2; n < 64; c++) {
    let prime = true;
    for (let d = 2; d * d <= c; d++) if (c % d === 0) { prime = false; break; }
    if (!prime) continue;
    if (n < 8) H0[n] = (Math.sqrt(c) % 1) * 0x100000000;
    K[n++] = (Math.cbrt(c) % 1) * 0x100000000;
  }
}

const W = new Int32Array(64);
const enc = new TextEncoder();

/** SHA-256 eines Textes (UTF-8) als 64 Hexzeichen */
export function sha256(text: string): string {
  const msg = enc.encode(text);
  const len = msg.length;
  // Auffüllen: 0x80, Nullen, Länge in Bit (64 Bit) – nur das Ende wird kopiert, der Hauptteil läuft direkt über die Eingabe
  const full = len >> 6 << 6;
  const tail = new Uint8Array(len - full + 9 > 64 ? 128 : 64);
  tail.set(msg.subarray(full));
  tail[len - full] = 0x80;
  const dv = new DataView(tail.buffer);
  dv.setUint32(tail.length - 8, Math.floor(len / 0x20000000));
  dv.setUint32(tail.length - 4, (len << 3) >>> 0);
  const h = new Int32Array(8);
  for (let i = 0; i < 8; i++) h[i] = H0[i];
  for (let o = 0; o < full; o += 64) block(h, msg, o);
  for (let o = 0; o < tail.length; o += 64) block(h, tail, o);
  let out = '';
  for (let i = 0; i < 8; i++) out += (h[i] >>> 0).toString(16).padStart(8, '0');
  return out;
}

function block(h: Int32Array, m: Uint8Array, o: number) {
  for (let i = 0; i < 16; i++, o += 4) W[i] = (m[o] << 24) | (m[o + 1] << 16) | (m[o + 2] << 8) | m[o + 3];
  for (let i = 16; i < 64; i++) {
    const x = W[i - 15], y = W[i - 2];
    const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
    const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
    W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
  }
  let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], q = h[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const t1 = (q + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    q = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += q;
}
