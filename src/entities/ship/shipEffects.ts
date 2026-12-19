/**
 * 4.9.8c-6 – Schiffs-Effekte (Höllenfeuer, Geisterfeuer, Sturmkrone-Blitze, Königsglut, Blutmond-Abgrund) am Gold-Master.
 *
 * Alles läuft über vorhandene Zeichner, darum kostet kein Effekt ein Shader-Programm:
 *  - Flammen, Funken, Rauch und Lichthöfe der Kohlenbecken sind `GlowEmitter` (Schichten des GlowSystems); Fahrtwind (`drift` = −Fahrt)
 *    und Umfärbung (`recolor`) gehen je Instanz in den Shader (`iFx`), die Zungen lehnen sich mit dem scheinbaren Wind nach achtern.
 *  - Augen der Galionsfigur und Plasma-Kugeln sind Lichthöfe ohne Zungen (`flameK = 0`).
 *  - Lichtbögen zwischen Mast-Topps, Bugspriet, Trophäenhalter und Figur: Takt und Zickzack-Lauf im `GlowWriter`, gezeichnet als
 *    Blitz-Glieder aus dem Pool der Kampf-Effekte (`jag`, wie die Faji-Blitze) plus ein lockerer Schein aus Lichthöfen.
 *  - Königsglut-Funken, Bugnebel, dunkler Rauch und der Dampfstoß beim Untergang gehen über die Teilchen der Welt (`ShipFxHost`, setzt
 *    `SeaWorld`): sie leben in Weltlage und ziehen von selbst achteraus, wenn das Schiff fährt.
 *  - Klänge sind prozedural (`audio/shipFxSounds.ts`) bzw. die lokale Feuer-Schleife `z.fire` – 0 ElevenLabs.
 *
 * Nichts Neues je Bild: Emitter, Farben, Pfad-Puffer und Optionen entstehen beim Ausrüsten (`ShipFxRig`), danach werden nur Zahlen
 * nachgeführt. Die Regeln (scheinbarer Wind, Verlöschen, Bogen-Verbindungen, Zickzack-Pfad, Takt) sind rein und getestet.
 */
import { Color, type Object3D, type PerspectiveCamera, Vector3 } from 'three';
import { bank, distanceGain, type BankVoice } from '../../audio/AudioSampleBank';
import { registerShipFxSounds, type ShipFxSoundId } from '../../audio/shipFxSounds';
import { SHIP_EFFECTS, type ShipEffectDef, type ShipEffectId } from '../../data/shipCosmetics';
import { glowHub, makeEmitter, type GlowApi, type GlowEmitter, type GlowWriter } from '../../render/glow';
import type { LightAnchor } from '../../render/shipLights';
import type { ShipCosmetic } from './cosmeticFit';

// ------------------------------------------------------------------------------------------------ Zahlen

export const SHIP_FX = {
  /** Verlöschen beim Untergang (s) und Dampfwolken des Stoßes */
  douseS: 1.2,
  steamN: 10,
  /** Lichtbögen nur bis zu diesem Kameraabstand (m) */
  arcNear: 420,
  /** kleinster Perlenabstand (m) und Höchstzahl der Lichthöfe je Schiff und Bild; reicht das Budget nicht, wachsen Abstand und Perlen
   *  gemeinsam (die Kette bleibt geschlossen) */
  beadStep: 0.3,
  beadsMax: 150,
  /** Glieder eines Bogens und neuer Zickzack-Lauf alle … s (die Glieder leben so lange, bei voller Fahrt bleiben sie ≤ 0,35 m zurück) */
  arcSegs: 12,
  arcJitterS: 0.04,
  /** Brennzeit eines Bogens und Pause bis zum nächsten (s): ruhig bzw. im Orkan */
  arcOn: [0.12, 0.34] as const,
  arcOffCalm: [0.5, 2.4] as const,
  arcOffStorm: [0.06, 0.5] as const,
  /** Teilchen der Welt je Sekunde (nur bis `particleNear` m Kameraabstand) */
  emberRate: 30,
  mistRate: 3.4,
  smokeRate: 1.8,
  particleNear: 260,
  /** Klangschleifen: Start unter … m, Ende über … m */
  audioIn: 95,
  audioOut: 115,
  // ---- 4.9.8c-8: Ganz-Schiff-Effekte (alles Lichthöfe und kleine Zungen des GlowSystems: +0 Programme)
  /** höchstens so viele Mündungen je Schiff (offene, besetzte Pforten; gleichmäßig verteilt) */
  muzzleMax: 20,
  /** Anker am Unterliek je Segel (Anteil der Segelbreite) */
  footAt: [-0.32, 0, 0.32] as const,
  /** Segel gerafft: nur leises Glimmen (Stärke); gesetzt: voll. Lichthof am Unterliek (m) */
  footFurled: 0.22,
  footSize: 0.26,
  /** Tuch-Leuchten (Emissive-Anteil der Effektfarbe): gerafft / gesetzt */
  sailGlow: [0.025, 0.1] as const,
  /** Elmsfeuer an den Topps (m) */
  elmoSize: 0.34,
  /** Bugwellen-Glut: Teilchen je Sekunde bei 10 m/s, ab dieser Fahrt (m/s) */
  bowRate: 14,
  bowMin: 1.5,
} as const;

/** Aussehen je Effekt: Flammenhöhe (Anteil), Umfärbung, Funken/Rauch/Lichthof-Anteile, Plasma statt Flamme */
interface FxLook { flame: number; recolor: number; emberK: number; smokeK: number; haloK: number; plasma: boolean; sounds: ShipFxSoundId[]; fire: number }
const FX_LOOK: Readonly<Record<ShipEffectId, FxLook>> = {
  hellfire: { flame: 1.55, recolor: 0.12, emberK: 1.4, smokeK: 0.35, haloK: 1.25, plasma: false, sounds: [], fire: 1 },
  ghostfire: { flame: 1.5, recolor: 0.88, emberK: 0.5, smokeK: 0, haloK: 1.6, plasma: false, sounds: ['fx.ghost'], fire: 0 },
  storm_lightning: { flame: 0, recolor: 0, emberK: 0, smokeK: 0, haloK: 1.8, plasma: true, sounds: ['fx.arc', 'fx.zap'], fire: 0 },
  royal_embers: { flame: 0.7, recolor: 0.35, emberK: 2.2, smokeK: 0, haloK: 1.1, plasma: false, sounds: ['fx.sparkle'], fire: 0.45 },
  bloodmoon_abyss: { flame: 1.45, recolor: 0.62, emberK: 0.8, smokeK: 1.8, haloK: 1.35, plasma: false, sounds: ['fx.abyss'], fire: 0.6 },
};

// ------------------------------------------------------------------------------------------------ reine Regeln

/** Zusatzwind einer Quelle an Bord: der Fahrtwind = −Fahrt (Weltachsen, m/s); Kurs `h` wie `Ship.heading` (vorwärts = (sin h, cos h)) */
export function apparentDrift(heading: number, speed: number, out: { x: number; z: number }) {
  const s = Number.isFinite(speed) ? Math.max(0, speed) : 0;
  out.x = -Math.sin(heading) * s;
  out.z = -Math.cos(heading) * s;
  return out;
}

/** Stärke 0 … 1 eines Effekts beim Untergang: echtes Feuer verlischt in `douseS` s, Geisterfeuer und Blitze glühen weiter */
export function fxLevel(sinkT: number, douse: boolean): number {
  if (!douse || !(sinkT > 0)) return 1;
  return Math.max(0, 1 - sinkT / SHIP_FX.douseS);
}

/**
 * Bogen-Verbindungen als Indexpaare. Anker-Reihenfolge: Mast-Topps von achtern nach vorn (`masts` Stück), Bugspriet-Spitze, dann – falls
 * vorhanden – Figur und Trophäenhalter. Kette Mast → Mast → Bugspriet → Figur, der Trophäenhalter springt zum nächsten Mast (`trophyMast`).
 */
export function arcLinks(masts: number, sprit: boolean, fig: boolean, trophy: boolean, trophyMast: number, out: number[]): number[] {
  out.length = 0;
  const chain = masts + (sprit ? 1 : 0) + (fig && sprit ? 1 : 0);
  for (let i = 0; i + 1 < chain; i++) out.push(i, i + 1);
  if (trophy && masts > 0) {
    const t = masts + (sprit ? 1 : 0) + (fig ? 1 : 0);
    out.push(t, Math.max(0, Math.min(masts - 1, trophyMast)));
  }
  return out;
}

/** fester Zufall 0 … 1 aus zwei Zahlen (kein `Math.random`: Prüfungen sind wiederholbar) */
export function hash01(a: number, b: number): number {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/**
 * Zickzack-Pfad eines Bogens von A nach B in `segs` Gliedern (schreibt `segs + 1` Punkte nach `out`): quer zur Linie ausgelenkt, an den
 * Enden fest (Hüllkurve sin πt), dazu ein leichter Durchhang nach unten. `seed` wechselt alle `arcJitterS` s.
 */
export function arcPath(ax: number, ay: number, az: number, bx: number, by: number, bz: number, seed: number, segs: number, out: Float32Array): number {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dy, dz) || 1;
  // zwei Querachsen: waagrecht quer (u) und „oben“ senkrecht dazu (w)
  let ux = -dz, uz = dx;
  const ul = Math.hypot(ux, uz);
  if (ul < 1e-6) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
  const wx = (dy * uz) / len, wy = (dz * ux - dx * uz) / len, wz = (-dy * ux) / len;
  const amp = Math.min(1.6, len * 0.075);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, env = Math.sin(Math.PI * t);
    const a = (hash01(seed, i * 2) - 0.5) * 2 * amp * env, b = (hash01(seed, i * 2 + 1) - 0.5) * 2 * amp * env;
    const sag = -0.06 * len * env;
    out[i * 3] = ax + dx * t + ux * a + wx * b;
    out[i * 3 + 1] = ay + dy * t + wy * b + sag;
    out[i * 3 + 2] = az + dz * t + uz * a + wz * b;
  }
  return segs + 1;
}

/** Brennzeit bzw. Pause eines Bogens (s) aus einem Zufallswert; `storm` 0 … 1 verkürzt die Pausen bis auf die Orkan-Werte */
export function arcSpan(on: boolean, r: number, storm: number): number {
  if (on) return SHIP_FX.arcOn[0] + (SHIP_FX.arcOn[1] - SHIP_FX.arcOn[0]) * r;
  const s = Math.max(0, Math.min(1, storm));
  const lo = SHIP_FX.arcOffCalm[0] + (SHIP_FX.arcOffStorm[0] - SHIP_FX.arcOffCalm[0]) * s;
  const hi = SHIP_FX.arcOffCalm[1] + (SHIP_FX.arcOffStorm[1] - SHIP_FX.arcOffCalm[1]) * s;
  return lo + (hi - lo) * r;
}

// ------------------------------------------------------------------------------------------------ Anschluss an die Welt

/** Teilchen der Welt (setzt `SeaWorld`): Funken, Nebel, Rauch, Dampf – alles vorhandene Systeme */
export interface ShipFxHost {
  spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, col: Color, n: number): void;
  puff(kind: 'mist' | 'smoke' | 'steam', x: number, y: number, z: number, vx: number, vz: number, n: number, col: Color): void;
  /** Lichtbogen als Blitz-Glieder aus dem Pool der Kampf-Effekte (`n` Punkte in `pts`, Breite m, Lebensdauer s); `full` mit dunklem Mantel
   *  und weißer Ader, sonst nur der Kern */
  arc(pts: Float32Array, n: number, width: number, life: number, col: Color, full: boolean): void;
  /** wahrer Wind (m/s, Weltachsen) */
  readonly windX: number;
  readonly windZ: number;
}
let host: ShipFxHost | null = null;
export function setShipFxHost(h: ShipFxHost | null) { host = h; }

/** Was der Rig je Bild vom Schiff braucht */
export interface ShipFxState {
  heading: number; speed: number; sinkT: number; storm: number; dt: number; visible: boolean;
  /** 4.9.8c-8: gesetztes Tuch 0 (gerafft) … 1 (voll gesetzt) */
  sail: number;
  /** Kamera (Ship.viewX/viewZ) */
  camX: number; camZ: number;
}

const _v = new Vector3();
const _w = new Vector3();
const _col = new Color();

/** Bogen zwischen zwei Ankern */
interface ArcLink { a: number; b: number; on: boolean; t: number; n: number; seed: number; jit: number; pts: Float32Array; np: number }

/**
 * Effekt-Rig eines Schiffs: meldet Emitter an, führt Fahrtwind, Untergang und Klang nach und schreibt die Lichtbögen. Lebt mit dem
 * Modell (neu bei jedem Umbau), `disarm` bei Werft-Vorschau und Abbau, `arm` danach wieder.
 */
export class ShipFxRig implements GlowWriter {
  readonly def: ShipEffectDef;
  private readonly look: FxLook;
  private readonly emitters: GlowEmitter[] = [];
  private readonly base: { e: GlowEmitter; size: number }[] = [];
  /** 4.9.8c-8: Lichthöfe am Unterliek (Stärke folgt dem Segelstand) und Elmsfeuer an den Topps (Flackern) */
  private readonly footE: GlowEmitter[] = [];
  private readonly elmoE: GlowEmitter[] = [];
  private seenMuzzles = -1;
  private seenFeet = -1;
  private sailK = 0;
  private bowAcc = 0;
  private flick = 0;
  private readonly drift = { x: 0, z: 0 };
  private armed = false;
  private seenCarriers = -1;
  private seenEyes = -1;
  private seenTips = -1;
  private level = 1;
  private doused = false;
  private readonly fxCol: Color;
  private readonly coreCol: Color;
  private readonly eyeCol: Color;
  private readonly tintCol: Color;
  /** Schiffslichter und ihre Ursprungsfarbe (Rücksetzen beim Ablegen) */
  private readonly lightOrig: [LightAnchor, Color][] = [];
  // Lichtbögen
  private readonly anchors: Object3D[] = [];
  private readonly ap: Float32Array = new Float32Array(3 * 12);
  private readonly links: ArcLink[] = [];
  private readonly linkIdx: number[] = [];
  private arcClock = 0;
  private arcDist = 1e9;
  private strike = 0;
  private storm = 0;
  private rnd = 1;
  // Teilchen
  private emberAcc = 0;
  private puffAcc = 0;
  // Klang
  private loop: BankVoice | null = null;
  private loop2: BankVoice | null = null;
  private readonly pos = { x: 0, y: 0, z: 0 };
  private readonly opts = { vol: 0, organic: false, pos: this.pos, prio: 1 };
  private readonly zapPos = { x: 0, y: 0, z: 0 };
  private readonly oneOpts = { vol: 1, at: this.zapPos, profile: 'foot' as const, range: 1, prio: 1, cooldownMs: 90 };

  constructor(readonly owner: object, readonly cos: ShipCosmetic, readonly lights: readonly LightAnchor[], id: ShipEffectId) {
    this.def = SHIP_EFFECTS[id];
    this.look = FX_LOOK[id];
    this.fxCol = new Color(...this.def.color);
    this.coreCol = new Color(...this.def.core);
    this.eyeCol = new Color(...this.def.eye);
    const m = Math.max(this.def.color[0], this.def.color[1], this.def.color[2]) || 1;
    this.tintCol = new Color(this.def.color[0] / m, this.def.color[1] / m, this.def.color[2] / m);
    this.rnd = (hash01(id.length, Math.floor(Math.random() * 1e6)) * 1e6) | 0;
    registerShipFxSounds(this.look.sounds);
  }

  /** Emitter anmelden (Träger und Augen, soweit geladen), Lichter färben */
  arm() {
    if (this.armed) return;
    this.armed = true;
    this.register();
    glowHub.addWriter(this);
    for (const l of this.lights) { this.lightOrig.push([l, l.color.clone()]); l.color.lerp(this.tintCol, this.def.tint); }
  }

  /** abmelden (Werft-Vorschau, Umbau, Abbau): Emitter, Bögen, Klang, Lichtfarbe zurück */
  disarm() {
    if (!this.armed) return;
    this.armed = false;
    for (const e of this.emitters) glowHub.remove(e);
    this.emitters.length = 0;
    this.base.length = 0;
    glowHub.removeWriter(this);
    for (const [l, c] of this.lightOrig) l.color.copy(c);
    this.lightOrig.length = 0;
    this.stopSound();
    this.seenCarriers = this.seenEyes = this.seenTips = this.seenMuzzles = this.seenFeet = -1;
    this.footE.length = 0;
    this.elmoE.length = 0;
  }

  /** Lampen und Fenster des Schiffs (vom Schiff neu angemeldet) zur Effektfarbe ziehen */
  tintLamps() {
    if (!this.armed) return;
    for (const e of glowHub.list) if (e.owner === this.owner && (e.kind === 'lamp' || e.kind === 'window')) e.color.lerp(_col.copy(this.tintCol).multiplyScalar(3), this.def.tint * 0.6);
  }

  private add(e: GlowEmitter, size: number) { glowHub.add(e); this.emitters.push(e); this.base.push({ e, size }); return e; }

  private register() {
    for (const e of this.emitters) glowHub.remove(e);
    this.emitters.length = 0;
    this.base.length = 0;
    const L = this.look;
    for (const c of this.cos.carriers) {
      const s = c.obj.scale.x || 1;
      if (c.kind === 'trophy') {
        // Trophäenhalter: glimmender Kern (bei Blitzen die Bogen-Nabe), keine Zungen
        const e = this.add(makeEmitter('torch', 0, 0, 0, { obj: c.flame, size: 0.22 * s, color: this.coreCol.clone(), owner: this, day: 1 }), 0.22 * s);
        e.flameK = 0; e.emberK = 0; e.smokeK = 0; e.haloK = L.haloK * 0.8; e.oy = -0.11 * s;
        continue;
      }
      const sz = (c.kind === 'stern' ? 1.05 : 0.9) * s;
      if (L.plasma) {
        const e = this.add(makeEmitter('torch', 0, 0, 0, { obj: c.flame, size: 0.32 * s, color: this.fxCol.clone(), owner: this, day: 1 }), 0.32 * s);
        e.flameK = 0; e.emberK = 0; e.smokeK = 0; e.haloK = L.haloK;
        continue;
      }
      // Flammenhöhe über `flameK` (Zungen wachsen, ihr seitlicher Versatz bleibt beim Becken), nicht über die Größe des Emitters
      const e = this.add(makeEmitter('fire', 0, 0, 0, { obj: c.flame, size: sz, color: this.fxCol.clone(), owner: this, day: 1, pool: 3.2 * s, glint: true }), sz);
      e.drift = this.drift; e.recolor = L.recolor; e.flameK = L.flame; e.emberK = L.emberK; e.smokeK = L.smokeK; e.haloK = L.haloK;
    }
    for (const eye of this.cos.eyes) {
      const e = this.add(makeEmitter('torch', 0, 0, 0, { obj: eye, size: 0.2, color: this.eyeCol.clone(), owner: this, day: 1 }), 0.2);
      e.flameK = 0; e.emberK = 0; e.smokeK = 0; e.haloK = 2.6; e.oy = -0.1;
    }
    // 4.9.8c-8: Mündungen der offenen Pforten (kleine Zungen bzw. Plasma), Unterliek der Segel, Elmsfeuer an Topps und Klüverbaum
    for (const m of this.cos.muzzles) {
      const e = this.add(makeEmitter('torch', 0, 0, 0, { obj: m, size: 0.3, color: this.fxCol.clone(), owner: this, day: 1, pool: 0 }), 0.3);
      e.drift = this.drift; e.recolor = L.recolor; e.flameK = L.plasma ? 0 : 0.55 * L.flame; e.emberK = 0; e.smokeK = 0; e.haloK = L.haloK * 0.9;
    }
    this.footE.length = 0;
    for (const f of this.cos.feet) {
      const e = makeEmitter('torch', 0, 0, 0, { obj: f, size: SHIP_FX.footSize, color: this.fxCol.clone(), owner: this, day: 1, pool: 0 });
      e.drift = this.drift; e.recolor = L.recolor; e.flameK = L.plasma ? 0 : 0.35 * L.flame; e.emberK = 0; e.smokeK = 0; e.haloK = L.haloK * 0.7;
      glowHub.add(e); this.emitters.push(e); this.footE.push(e);
    }
    this.elmoE.length = 0;
    for (const t of this.cos.tips) {
      const e = makeEmitter('torch', 0, 0, 0, { obj: t, size: SHIP_FX.elmoSize, color: this.coreCol.clone(), owner: this, day: 1, pool: 0 });
      e.flameK = 0; e.emberK = 0; e.smokeK = 0; e.haloK = L.haloK * 1.1;
      glowHub.add(e); this.emitters.push(e); this.elmoE.push(e);
    }
    this.seenCarriers = this.cos.carriers.length;
    this.seenEyes = this.cos.eyes.length;
    this.seenMuzzles = this.cos.muzzles.length;
    this.seenFeet = this.cos.feet.length;
    this.buildArcs();
  }

  /** 4.9.8c-8: Tuch-Leuchten in der Effektfarbe (Emissive-Zusatz für `Ship.render`); Stärke 0, wenn aus */
  sailTint(out: Color): number {
    if (!this.armed || this.level <= 0.01) return 0;
    out.copy(this.fxCol);
    const m = Math.max(out.r, out.g, out.b) || 1;
    out.multiplyScalar(1 / m);
    const [lo, hi] = SHIP_FX.sailGlow;
    return (lo + (hi - lo) * this.sailK) * this.level * (0.85 + 0.15 * Math.sin(this.flick * 2.3));
  }

  /** Bogen-Anker und Verbindungen neu (Mast-Topps nach z sortiert, Bugspriet, Figur, Trophäenhalter) */
  private buildArcs() {
    this.anchors.length = 0;
    this.links.length = 0;
    this.seenTips = this.cos.tips.length;
    if (this.def.kind !== 'arc' || !this.cos.tips.length) return;
    const tips = this.cos.tips;
    const masts = tips.slice(0, tips.length - 1).sort((a, b) => a.position.z - b.position.z);
    const sprit = tips[tips.length - 1];
    this.anchors.push(...masts, sprit);
    const figA = this.cos.maw ?? this.cos.eyes[0] ?? null;
    if (figA) this.anchors.push(figA);
    const trophy = this.cos.carriers.find((c) => c.kind === 'trophy')?.flame ?? null;
    let tm = 0;
    if (trophy) {
      let bd = 1e9;
      masts.forEach((m, i) => { const d = Math.abs(m.position.z - trophy.position.z); if (d < bd) { bd = d; tm = i; } });
      this.anchors.push(trophy);
    }
    arcLinks(masts.length, true, !!figA, !!trophy, tm, this.linkIdx);
    for (let i = 0; i < this.linkIdx.length; i += 2) {
      this.links.push({ a: this.linkIdx[i], b: this.linkIdx[i + 1], on: false, t: hash01(this.rnd, i) * 1.5, n: 0, seed: this.rnd + i * 97, jit: 0, pts: new Float32Array((SHIP_FX.arcSegs + 1) * 3), np: 0 });
    }
  }

  /** je Bild aus `Ship.render` */
  update(st: ShipFxState) {
    if (!this.armed) return;
    if (this.cos.carriers.length !== this.seenCarriers || this.cos.eyes.length !== this.seenEyes || this.cos.tips.length !== this.seenTips
      || this.cos.muzzles.length !== this.seenMuzzles || this.cos.feet.length !== this.seenFeet) this.register();
    const D = this.def;
    apparentDrift(st.heading, st.sinkT > 0 ? 0 : st.speed, this.drift);
    const lvl = fxLevel(st.sinkT, D.douse);
    if (D.douse && st.sinkT > 0 && !this.doused) { this.doused = true; this.douse(st); }
    this.level = lvl;
    this.storm = st.storm;
    for (const b of this.base) b.e.on = lvl * (st.visible ? 1 : 0);
    // 4.9.8c-8: Unterliek folgt dem Segelstand (gerafft leises Glimmen, gesetzt voll), Elmsfeuer flackert
    this.sailK = Math.max(0, Math.min(1, Number.isFinite(st.sail) ? st.sail : 0));
    this.flick += st.dt;
    const fk = (SHIP_FX.footFurled + (1 - SHIP_FX.footFurled) * this.sailK) * lvl * (st.visible ? 1 : 0);
    for (const e of this.footE) e.on = fk;
    for (let i = 0; i < this.elmoE.length; i++) this.elmoE[i].on = lvl * (st.visible ? 1 : 0) * (0.65 + 0.35 * Math.sin(this.flick * (7 + i * 1.7) + i * 2.1) * Math.sin(this.flick * 3.1 + i));
    // Lichtbögen: Abstand zur Kamera für den Zeichner
    const g = this.cos.carriers[0]?.flame ?? this.cos.tips[0] ?? null;
    const cx = st.camX, cz = st.camZ;
    if (g && Number.isFinite(cx)) { g.getWorldPosition(_v); this.arcDist = Math.hypot(_v.x - cx, _v.z - cz); this.pos.x = _v.x; this.pos.y = _v.y; this.pos.z = _v.z; } else this.arcDist = 1e9;
    if (!st.visible) { this.arcDist = 1e9; this.stopSound(); return; }
    this.arcClock += st.dt;
    this.particles(st, lvl);
    this.sound(st, lvl);
  }

  /** Dampfstoß und Zischen beim Verlöschen */
  private douse(st: ShipFxState) {
    const h = host;
    for (const c of this.cos.carriers) {
      if (c.kind === 'trophy') continue;
      c.flame.getWorldPosition(_v);
      if (h) h.puff('steam', _v.x, _v.y + 0.3, _v.z, 0, 0, SHIP_FX.steamN, this.coreCol);
    }
    // 4.9.8c-8: auch die Mündungen zischen aus (jede zweite, sonst wird der Dampf zur Wand)
    for (let i = 0; i < this.cos.muzzles.length; i += 2) {
      this.cos.muzzles[i].getWorldPosition(_v);
      if (h) h.puff('steam', _v.x, _v.y + 0.1, _v.z, 0, 0, 3, this.coreCol);
    }
    if (Number.isFinite(st.camX) && Math.hypot(this.pos.x - st.camX, this.pos.z - st.camZ) < SHIP_FX.audioOut * 1.6 && bank.ready('fx.hiss')) {
      const z = this.zapPos; z.x = this.pos.x; z.y = this.pos.y; z.z = this.pos.z;
      this.oneOpts.vol = 0.9; this.oneOpts.range = 1.4; this.oneOpts.prio = 2;
      bank.play('fx.hiss', this.oneOpts);
    }
  }

  private particles(st: ShipFxState, lvl: number) {
    const h = host;
    if (!h || lvl <= 0.01 || this.arcDist > SHIP_FX.particleNear) return;
    const D = this.def;
    const wx = h.windX, wz = h.windZ;
    // 4.9.8c-8: Glut in der Bugwelle (Farbe des Effekts; Weltlage, bleibt achteraus zurück)
    const bw = this.cos.bowWave;
    if (bw && st.speed > SHIP_FX.bowMin) {
      this.bowAcc += st.dt * SHIP_FX.bowRate * Math.min(1.6, st.speed / 10) * lvl;
      if (this.bowAcc >= 1) bw.getWorldPosition(_w);
      while (this.bowAcc >= 1) {
        this.bowAcc -= 1;
        const r = (this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
        const side = r < 0.5 ? -1 : 1, fx = Math.sin(st.heading), fz = Math.cos(st.heading);
        h.spark(_w.x + fz * side * 0.5, _w.y, _w.z - fx * side * 0.5, fz * side * 1.4 - fx * 0.6, 0.9 + r * 0.8, -fx * side * 1.4 - fz * 0.6, 1.1, this.fxCol, 1);
      }
    }
    if (D.kind === 'embers') {
      // goldener Schleier: aus den Becken, der Figur und den Topps (Weltlage, zieht von selbst achteraus)
      this.emberAcc += st.dt * SHIP_FX.emberRate * lvl;
      const src = this.cos.carriers.length + this.cos.eyes.length + this.cos.tips.length;
      while (this.emberAcc >= 1 && src > 0) {
        this.emberAcc -= 1;
        const k = (this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff) % src;
        const nc = this.cos.carriers.length, ne = this.cos.eyes.length;
        const o = k < nc ? this.cos.carriers[k].flame : k < nc + ne ? this.cos.eyes[k - nc] : this.cos.tips[k - nc - ne];
        o.getWorldPosition(_w);
        h.spark(_w.x, _w.y + 0.1, _w.z, wx * 0.5, 1.1, wz * 0.5, 2.2, this.fxCol, 1);
      }
      return;
    }
    if (D.mist || D.smoke) {
      this.puffAcc += st.dt * (D.mist ? SHIP_FX.mistRate : SHIP_FX.smokeRate) * lvl;
      while (this.puffAcc >= 1) {
        this.puffAcc -= 1;
        if (D.mist) {
          const o = this.cos.maw ?? this.cos.carriers.find((c) => c.kind === 'bow')?.flame ?? null;
          if (!o) break;
          o.getWorldPosition(_w);
          h.puff('mist', _w.x, _w.y - 0.6, _w.z, wx * 0.3, wz * 0.3, 1, this.fxCol);
        } else {
          for (const c of this.cos.carriers) {
            if (c.kind === 'trophy') continue;
            c.flame.getWorldPosition(_w);
            h.puff('smoke', _w.x, _w.y + 1.1, _w.z, wx * 0.4, wz * 0.4, 1, this.fxCol);
          }
        }
      }
    }
  }

  private sound(st: ShipFxState, lvl: number) {
    if (!Number.isFinite(st.camX)) return;
    const d = Math.hypot(this.pos.x - st.camX, this.pos.z - st.camZ);
    const L = this.look;
    const loopId: string | null = L.fire > 0 ? 'z.fire' : L.sounds[0] && L.sounds[0] !== 'fx.zap' ? L.sounds[0] : null;
    const loop2Id: string | null = L.fire > 0 && L.sounds[0] ? L.sounds[0] : null;
    if (d > SHIP_FX.audioOut || lvl <= 0.01) { this.stopSound(); return; }
    if (d < SHIP_FX.audioIn) {
      if (!this.loop && loopId) this.loop = startReady(loopId, this.opts);
      if (!this.loop2 && loop2Id) this.loop2 = startReady(loop2Id, this.opts);
    }
    const g = distanceGain(d, 'foot', 1.1) * lvl;
    if (this.loop) { this.loop.setPos(this.pos.x, this.pos.y, this.pos.z, 0.15); this.loop.setGain(g * (L.fire > 0 ? L.fire * 0.8 : 0.9) * (1 + this.strike), 0.2); }
    if (this.loop2) { this.loop2.setPos(this.pos.x, this.pos.y, this.pos.z, 0.15); this.loop2.setGain(g * 0.8, 0.2); }
    this.strike *= Math.exp(-st.dt * 9);
  }

  private stopSound() {
    if (this.loop) { this.loop.fadeStop(0.4); this.loop = null; }
    if (this.loop2) { this.loop2.fadeStop(0.4); this.loop2 = null; }
  }

  /** Lichtbögen als Perlenketten (GlowWriter, vor den Emittern) */
  write(api: GlowApi, _cam: PerspectiveCamera, _t: number) {
    if (!this.armed || !this.links.length || this.arcDist > SHIP_FX.arcNear || this.level <= 0.01) return;
    const n = this.anchors.length;
    for (let i = 0; i < n; i++) { this.anchors[i].getWorldPosition(_v); this.ap[i * 3] = _v.x; this.ap[i * 3 + 1] = _v.y; this.ap[i * 3 + 2] = _v.z; }
    const dt = Math.min(0.1, Math.max(0, this.arcClock));
    this.arcClock = 0;
    const lite = api.quality < 1;
    const budget0 = lite ? SHIP_FX.beadsMax / 3 : SHIP_FX.beadsMax;
    // 1. Takt der Bögen und Zickzack-Lauf, Länge aller brennenden Bögen
    let litLen = 0;
    for (let li = 0; li < this.links.length; li++) {
      const k = this.links[li];
      k.t -= dt;
      if (k.t <= 0) {
        k.on = !k.on;
        k.n++;
        k.t = arcSpan(k.on, hash01(k.seed, k.n), this.storm);
        if (k.on) { this.strike = 1; this.zap(k); }
      }
      if (!k.on) continue;
      k.jit -= dt;
      if (k.jit <= 0 || k.np === 0) {
        k.jit = SHIP_FX.arcJitterS;
        k.seed = (k.seed + 1) | 0;
        const a = k.a * 3, b = k.b * 3, A = this.ap;
        k.np = arcPath(A[a], A[a + 1], A[a + 2], A[b], A[b + 1], A[b + 2], k.seed, SHIP_FX.arcSegs, k.pts);
        host?.arc(k.pts, k.np, 0.32 * (1 + Math.min(3, this.arcDist / 120)), SHIP_FX.arcJitterS * 1.3, this.fxCol, !lite);
      }
      const P = k.pts;
      for (let s = 0; s + 1 < k.np; s++) litLen += Math.hypot(P[s * 3 + 3] - P[s * 3], P[s * 3 + 4] - P[s * 3 + 1], P[s * 3 + 5] - P[s * 3 + 2]);
    }
    if (litLen <= 0) return;
    // 2. Schein um die Glieder: lockere Kette aus Lichthöfen (Abstand aus Entfernung und Budget), je zweite Perle ein weiter Hof
    const step = Math.max(SHIP_FX.beadStep * (lite ? 2 : 1) * (1 + Math.min(2, this.arcDist / 160)), (litLen * 1.5) / budget0);
    const rc = Math.max(0.12, step * 1.05), ro = 0.55 + rc * 1.5;
    let budget = budget0;
    const col = this.fxCol, core = this.coreCol;
    for (let li = 0; li < this.links.length && budget > 0; li++) {
      const k = this.links[li];
      if (!k.on) continue;
      const P = k.pts;
      let bead = 0;
      for (let s = 0; s + 1 < k.np && budget > 0; s++) {
        const x0 = P[s * 3], y0 = P[s * 3 + 1], z0 = P[s * 3 + 2];
        const sx = P[s * 3 + 3] - x0, sy = P[s * 3 + 4] - y0, sz = P[s * 3 + 5] - z0;
        const m = Math.max(1, Math.round(Math.hypot(sx, sy, sz) / step));
        for (let j = 0; j < m && budget > 0; j++, bead++) {
          const u = j / m;
          const x = x0 + sx * u, y = y0 + sy * u, z = z0 + sz * u;
          const fl = 0.75 + 0.25 * hash01(k.seed, bead);
          if (!api.halo(x, y, z, rc, 0.42 * fl * this.level, k.seed + bead, core)) { budget = 0; break; }
          budget--;
          if (bead % 2 === 0 && budget > 0) { if (!api.halo(x, y, z, ro, 0.2 * fl * this.level, k.seed + bead + 0.5, col)) { budget = 0; break; } budget--; }
        }
      }
    }
  }

  /** Überschlag: Knall an der Mitte des Bogens (nur nah) */
  private zap(k: ArcLink) {
    if (this.arcDist > SHIP_FX.audioOut * 1.4) return;
    if (!bank.ready('fx.zap')) { registerShipFxSounds(this.look.sounds); return; }
    const a = k.a * 3, b = k.b * 3, A = this.ap, z = this.zapPos;
    z.x = (A[a] + A[b]) / 2; z.y = (A[a + 1] + A[b + 1]) / 2; z.z = (A[a + 2] + A[b + 2]) / 2;
    this.oneOpts.vol = 0.75; this.oneOpts.range = 1.6; this.oneOpts.prio = 1;
    bank.play('fx.zap', this.oneOpts);
  }

  /** Rig abbauen */
  dispose() { this.disarm(); }

  /** Prüfen: Zahlen für QA-Skripte */
  stats() { return { armed: this.armed, emitters: this.emitters.length, links: this.links.length, level: this.level, arcDist: this.arcDist, loop: !!this.loop, doused: this.doused }; }
}

/** Schleife starten, sobald ihr Puffer bereit ist (sonst Laden anstoßen) */
function startReady(id: string, o: { vol: number; organic: boolean; pos: { x: number; y: number; z: number }; prio: number }): BankVoice | null {
  if (!bank.ready(id)) {
    // prozedurale Klänge werden angelegt (nie geladen), Aufnahmen geladen
    if (id.startsWith('fx.')) registerShipFxSounds([id as ShipFxSoundId]); else void bank.load(id);
    return null;
  }
  o.vol = 0;
  return bank.start(id, o);
}
