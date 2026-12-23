// Kleider ohne Browser zeichnen: mehrere Netze (Lage, Dreiecke, UV, Karte oder Kennfarbe) in einer Ansicht, Rückseiten dunkler; für die Stoffgitter-Prüfung
import sharp from 'sharp';
import { existsSync } from 'node:fs';
const OWN = 'public/assets/gear600/wear/', HERO = 'public/assets/characters/hero495/wear/', maps = new Map();
export async function mapOf(stem) {
  if (!maps.has(stem)) { const f = existsSync(`${OWN}${stem}_col.webp`) ? `${OWN}${stem}_col.webp` : `${HERO}${stem}_col.webp`; const { data, info } = await sharp(f).removeAlpha().resize(1024, 1024).raw().toBuffer({ resolveWithObject: true }); maps.set(stem, { data, T: info.width }); }
  return maps.get(stem);
}
/** sets: [{ pos, idx, uv?, map?, tint? }] · view { yaw, y0, y1, x0, W, H }: Kamera waagerecht, rechtwinklige Abbildung; `push` = Tiefen-Rücktritt je Netz (m, auch je Punkt); liefert { img, id, dep } (id = Netz + 1 je Bildpunkt) */
export function draw(sets, { yaw = 0, y0 = 0, y1 = 1.1, W = 420, H = 520, cx = 0, cz = 0, push = [] }) {
  const PX = H / (y1 - y0), c = Math.cos(yaw), s = Math.sin(yaw), zb = new Float32Array(W * H).fill(-9), img = Buffer.alloc(W * H * 3, 70), id = new Uint8Array(W * H), dep = new Float32Array(W * H).fill(-9);
  sets.forEach((m, k) => {
    const n = m.pos.length / 3, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n), off = push[k] ?? 0;
    for (let i = 0; i < n; i++) { const x = m.pos[i * 3] - cx, z = m.pos[i * 3 + 2] - cz; X[i] = (x * c - z * s) * PX + W / 2; Y[i] = (y1 - m.pos[i * 3 + 1]) * PX; Z[i] = x * s + z * c - (off.length ? off[i] : off); }
    for (let t = 0; t < m.idx.length; t += 3) {
      const a = m.idx[t], b = m.idx[t + 1], d = m.idx[t + 2], D = (X[b] - X[a]) * (Y[d] - Y[a]) - (X[d] - X[a]) * (Y[b] - Y[a]); if (Math.abs(D) < 1e-9) continue;
      const u = [m.pos[b * 3] - m.pos[a * 3], m.pos[b * 3 + 1] - m.pos[a * 3 + 1], m.pos[b * 3 + 2] - m.pos[a * 3 + 2]], w = [m.pos[d * 3] - m.pos[a * 3], m.pos[d * 3 + 1] - m.pos[a * 3 + 1], m.pos[d * 3 + 2] - m.pos[a * 3 + 2]];
      let nx = u[1] * w[2] - u[2] * w[1], ny = u[2] * w[0] - u[0] * w[2], nz = u[0] * w[1] - u[1] * w[0]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const back = D > 0; if (back && m.one) continue;
      const vx = nx * c - nz * s, vz = nx * s + nz * c, f = back ? -1 : 1, sh = (0.35 + 0.65 * Math.max(0, f * (vx * 0.45 + ny * 0.5 + vz * 0.75))) * (back ? 0.5 : 1);
      for (let y = Math.max(0, Math.floor(Math.min(Y[a], Y[b], Y[d]))); y <= Math.min(H - 1, Math.max(Y[a], Y[b], Y[d])); y++) for (let x = Math.max(0, Math.floor(Math.min(X[a], X[b], X[d]))); x <= Math.min(W - 1, Math.max(X[a], X[b], X[d])); x++) {
        const q = ((x + .5 - X[a]) * (Y[d] - Y[a]) - (X[d] - X[a]) * (y + .5 - Y[a])) / D, r = ((X[b] - X[a]) * (y + .5 - Y[a]) - (x + .5 - X[a]) * (Y[b] - Y[a])) / D; if (q < 0 || r < 0 || q + r > 1) continue;
        const z = Z[a] + (Z[b] - Z[a]) * q + (Z[d] - Z[a]) * r, o = y * W + x; if (z <= zb[o]) continue; zb[o] = z; id[o] = k + 1; dep[o] = z;
        let C = m.tint ?? [180, 180, 180]; if (m.map) { const T = m.map.T, U = m.uv[a * 2] * (1 - q - r) + m.uv[b * 2] * q + m.uv[d * 2] * r, V = m.uv[a * 2 + 1] * (1 - q - r) + m.uv[b * 2 + 1] * q + m.uv[d * 2 + 1] * r, p = (Math.min(T - 1, Math.floor((((V % 1) + 1) % 1) * T)) * T + Math.min(T - 1, Math.floor((((U % 1) + 1) % 1) * T))) * 3; C = [m.map.data[p], m.map.data[p + 1], m.map.data[p + 2]]; }
        for (let e = 0; e < 3; e++) img[o * 3 + e] = Math.min(255, C[e] * sh * 1.35);
      }
    }
  });
  return { img, id, dep, W, H };
}
export async function sheet(tiles, cols, file, labels = []) {
  const { W, H } = tiles[0], R = Math.ceil(tiles.length / cols), buf = Buffer.alloc(W * cols * H * R * 3, 40);
  tiles.forEach((t, k) => { const X = (k % cols) * W, Y = Math.floor(k / cols) * H; for (let y = 0; y < H; y++) t.img.copy(buf, ((Y + y) * W * cols + X) * 3, y * W * 3, (y + 1) * W * 3); });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * cols}" height="${H * R}">${labels.map((l, k) => `<text x="${(k % cols) * W + 6}" y="${Math.floor(k / cols) * H + 16}" font-size="14" fill="#fff" font-family="sans-serif">${l}</text>`).join('')}</svg>`;
  await sharp(buf, { raw: { width: W * cols, height: H * R, channels: 3 } }).composite([{ input: Buffer.from(svg), left: 0, top: 0 }]).jpeg({ quality: 90 }).toFile(file);
}
