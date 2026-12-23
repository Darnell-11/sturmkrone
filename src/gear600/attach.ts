// 6.0 – Socket-Ausrüstung an der Figur: starre Teile an fein kalibrierten Knochen-Halterungen (Kopf, Schultern, Rücken, Gürtel, Pistole, Waffe).
// Welche Teile, steht im Aussehen (`look.extra`, Kennungen aus `catalog.ts`) – so tragen sie Spielfigur, Editor-Bühne, Mitspieler und Offiziere
// ohne eigenen Weg. Netze und Karten kommen aus dem `SocketGearPool`, die Feinlage aus gemessenen Tabellen: `headFit.ts` (je Geschlecht und
// Frisur) und `bodyFit.ts` (je Geschlecht, Oberteil und Umhang).
//
// Regeln gegen Durchstiche: Kopfteile ersetzen den Hut und legen das Haar flach (`heroOutfit`), die Maske nimmt Brille, Augenklappe und Bart ab;
// Schulterteile ersetzen den Schulterpanzer-Umhang; Rückenteile ersetzen den langen Kapitänsumhang; eine weggesteckte Rückenwaffe rückt um die
// Tiefe des Rückenteils hinaus (`backOut`). Eine Waffe, die nicht zum Kampfstil passt, wird als Trophäe getragen (Rücken bzw. rechte Hüfte).
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Euler, Matrix4, Mesh, Object3D, Quaternion, Vector3, type Bone, type SkinnedMesh } from 'three';
import type { HeroOutfit } from '../data/heroWear';
import { SHEATH } from '../data/characterRig';
import { heroStyleOf, heroWeaponsMayLoad, onHeroWeaponsArmed, type HeroWeaponId } from '../entities/character/heroWeapons';
import { BODY_FIT } from './bodyFit';
import { BeltRing, RIM } from './clothTrack';
import { SOCKET_BY_ID, type SocketModelId, type SocketPiece } from './catalog';
import { HEAD_FIT } from './headFit';
import { socketGearPool, type GearKit, type GearLevel } from './socketGearPool';

/** Was die Figur der Ausrüstung bereitstellt */
export interface GearHost {
  /** Knochen des laufenden Skeletts nach Namen */
  bone(name: string): Bone | null;
  /** Vorlage in Ruhelage: Welt-Drehung und Maßstab eines Knochens */
  rest(name: string): { q: Quaternion; unit: number } | null;
  /** Nahaufnahme (Spielfigur, Editor) oder Crew/Mitspieler */
  hi: boolean;
  /** Figur der Spielwelt (true) oder einer Bühne */
  world: boolean;
  /** Waffen in den Händen bzw. weggesteckt */
  held(side: 'r' | 'l'): Object3D | null;
  /** Halterung der Rückenwaffen (Socket `backWeapon`) */
  back(): Object3D | null;
  /** getragene Netze der Figur (neue Liste nach jedem Umziehen) */
  cloth(): readonly SkinnedMesh[];
  /** Hüftscheiden der eigenen Waffen (Netze ausblenden, wenn ein Waffen-Aussehen die Klinge ersetzt) */
  scabbards(): Object3D[];
  /** Ist die Figur angezogen (Körper geladen)? Vorher hängt nichts in der Luft */
  ready(): boolean;
  /** Netze kamen dazu oder fielen weg: Effekt-Materialien nachziehen */
  changed(): void;
  /** Waffen-Aussehen hat gewechselt: weggesteckte Waffen neu legen */
  rehold(): void;
}

const D2R = Math.PI / 180;
const HEAD = 'J_Bip_C_Head', CHEST = 'J_Bip_C_UpperChest', HIPS = 'J_Bip_C_Hips';
const SEX_K = { male: 1, female: 0.905 } as const;
const BODY_K = { male: 1, female: 0.88 } as const;
/** Bandhöhe je Kopfteil: Bezugspunkt der Feinsitz-Maße (tools/gear600/fit_check.mjs, `HEAD`) */
const BAND: Partial<Record<SocketModelId, number>> = { gear_hat_sturmkrone_captain: 0.172, gear_hat_admiral_bicorne: 0.178, gear_bandana_storm_brass: 0.163, gear_mask_ghost_corsair: 0.165, gear_crown_cursed_iron: 0.168 };
/** Kleidung, an der die Schulterstücke modelliert sind: höchster und äußerster Punkt über dem Oberarmgelenk (m) */
const SHOULDER_REF = { top: 0.085, out: 0.08, half: 0.12 };
/** so weit folgt ein Schulterstück der Hebung des Oberarms (0 = starr an der Brust, 1 = starr am Arm) */
const SHOULDER_FOLLOW = 0.42;
/** Hängender Arm im Raum der Figur (72° unter der Waagrechten – so sind Schulterstücke modelliert) */
const HANG = new Vector3(Math.cos(72 * D2R), -Math.sin(72 * D2R), 0);
/** Neigung der Pistole im Gürtel (Grad unter der Waagrechten): flach genug, dass der Oberschenkel beim Laufen nicht an den Lauf stößt */
const PISTOL_TILT = 40;
/** Eine weggesteckte Rückenwaffe liegt auf dem Rückenteil auf: Abstand ihres Griffpunkts zur äußersten Stelle des Teils (m, am Netz gemessen) */
const BACK_REST: Partial<Record<SocketModelId, number>> = { gear_back_navigator_pack: 0.009, gear_back_crossed_cutlasses: 0.015, gear_back_soul_lantern: 0.018 };
/** Hinausrücken einer Rückenwaffe (m, immer > 0), wenn das Teil `rear` Meter hinter den Socket ragt: sie liegt auf, ohne einzutauchen oder zu schweben */
export function backRest(rear: number, model: SocketModelId): number { return Math.max(0.001, rear + (BACK_REST[model] ?? 0.01) - SHEATH.clear.haut); }
/** So weit sinkt ein Rückenteil in die Kleidung ein (m): die Rückwand liegt weich an, ohne sichtbaren Spalt */
const BACK_SINK: Partial<Record<SocketModelId, number>> = { gear_back_navigator_pack: 0.034, gear_back_crossed_cutlasses: 0.026, gear_back_soul_lantern: 0.026 };
/** Feinlage der Schulterstücke: Höhe und Außenversatz (m), Rolle (Grad, + = inneres Ende tiefer), Maß */
const SHOULDER_TUNE: Partial<Record<SocketModelId, { y: number; out: number; roll: number; k: number }>> = {
  gear_pauldron_royal_epaulette: { y: -0.012, out: -0.004, roll: 9, k: 1 }, gear_pauldron_kraken_bone: { y: -0.004, out: 0.002, roll: 0, k: 1.07 },
};
/** Frisuren, die über den Rücken fallen: Rückenteile sitzen etwas weiter hinten */
const LONG_HAIR: ReadonlySet<string> = new Set(['f_curly_long', 'f_pirate_braidwaves', 'f_corsair_ponytail', 'f_layered_mid', 'm_wild_mane', 'm_pirate_halfup']);
/** Tragegurte: Lederfläche im Kartenblatt des Teils [u0, v0, u1, v1] */
const STRAP_UV: Partial<Record<SocketModelId, readonly [number, number, number, number]>> = {
  gear_back_navigator_pack: [0.5, 0.53, 0.66, 0.66], gear_back_soul_lantern: [0.1, 0.05, 0.22, 0.15], gear_back_crossed_cutlasses: [0.03, 0.3, 0.16, 0.5],
};
/** Maße der Waffen-Teile: Ansatz und Spitze des Klingenschweifs, unteres Ende */
/** Zweihänder: Abstand der zweiten Hand unter der ersten (Waffen-Raum) – eine Handbreite je Figur */
const TWO_HAND = { male: -0.128, female: -0.112 } as const;
const WEAPON_MARK: Partial<Record<SocketModelId, { base: number; tip: number; end: number; x: number }>> = {
  gear_wpn_sturmkrone_greatsword: { base: 0.2, tip: 1.18, end: -0.315, x: 0 }, gear_wpn_gilded_cutlass: { base: 0.16, tip: 0.76, end: -0.16, x: -0.02 },
  gear_wpn_storm_trident: { base: 0.6, tip: 0.92, end: -0.9, x: 0 }, gear_wpn_boarding_axe: { base: 0.45, tip: 0.64, end: -0.15, x: -0.08 },
};

export interface GearPlan { piece: SocketPiece; mode: 'body' | 'hand' | 'trophyBack' | 'trophyHip' }

/** Sichtbare Socket-Teile eines Aussehens (Reihenfolge des Katalogs, je Platz höchstens eins: das letzte gewinnt) */
export function socketPiecesOf(extra: readonly string[] | undefined): SocketPiece[] {
  const by = new Map<string, SocketPiece>();
  for (const id of extra ?? []) { const p = SOCKET_BY_ID[id]; if (p) by.set(p.cat, p); }
  return [...by.values()];
}

/** Trägt die Waffe das Aussehen in der Hand? Das Buch des Wasser-Stils bleibt ein Buch, Fäuste bleiben Fäuste */
export function weaponFits(p: SocketPiece, held: string | null): boolean {
  if (!p.styles || !held || held === 'w_wasser') return false;
  return p.styles.includes(heroStyleOf(held as HeroWeaponId));
}

/** Wie wird ein Waffen-Aussehen getragen, das nicht zur Hand passt? null = gar nicht (kein freier Platz) */
export function trophyMode(p: SocketPiece, o: { back: boolean; cape: boolean; held: string | null }): GearPlan['mode'] | null {
  const long = p.model === 'gear_wpn_sturmkrone_greatsword' || p.model === 'gear_wpn_storm_trident';
  if (!long) return o.held === 'w_doppelklinge' || o.held === 'w_wasser' ? null : 'trophyHip';
  const carries = o.held !== null && (heroStyleOf(o.held as HeroWeaponId) === 'effekt' || o.held === 'w_grossschwert') && o.held !== 'w_wasser';
  return o.back || o.cape || carries ? null : 'trophyBack';
}

const _q = new Quaternion(), _q2 = new Quaternion(), _v = new Vector3(), _v2 = new Vector3(), _e = new Euler(), I = new Quaternion();

interface Shoulder { arm: Bone; axis: Vector3; hang: Vector3; base: Quaternion; node: Object3D }
/** Teil am Gürtel: `node` hängt an der Hüfte, `held` darin folgt dem Stoff (Ruhelage = Einheit) */
interface Waist { node: Object3D; held: Object3D; ring: BeltRing | null; stiff: boolean; belt?: { mesh: Mesh; src: BufferGeometry; sy: number; own: BufferGeometry[] } }
interface Worn { plan: GearPlan; kit: GearKit | null; nodes: Object3D[]; meshes: Mesh[]; own: BufferGeometry[] }

export class SocketGearRig {
  private readonly worn = new Map<string, Worn>();
  private pieces: SocketPiece[] = [];
  private outfit: HeroOutfit | null = null;
  private sex: 'male' | 'female' = 'male';
  private key = '';
  private hiddenAll = false;
  private arms: Shoulder[] = [];
  private waists: Waist[] = [];
  private skinned: { obj: Object3D; mesh: Mesh; keep: Record<string, unknown> }[] = [];
  /** so weit rückt eine weggesteckte Rückenwaffe hinaus, damit sie auf dem Rückenteil aufliegt (m, 0 = kein Rückenteil) */
  backOut = 0;

  constructor(private readonly host: GearHost) { live.add(this); }

  /** Aussehen anwenden (billig, wenn sich nichts ändert) */
  apply(extra: readonly string[] | undefined, outfit: HeroOutfit, female: boolean) {
    this.pieces = this.hiddenAll ? [] : socketPiecesOf(extra);
    this.outfit = outfit;
    this.sex = female ? 'female' : 'male';
    this.refresh();
  }
  /** Teile zeigen oder verbergen, ohne das Aussehen zu ändern (Editor: Figur in Unterwäsche) */
  setHidden(on: boolean, extra?: readonly string[]) { if (on === this.hiddenAll) return; this.hiddenAll = on; this.pieces = on ? [] : socketPiecesOf(extra); this.refresh(); }

  /** Bestand der Socket-Teile (Prüfwerkzeuge) */
  poolReport() { return socketGearPool.report(); }

  private heldId(): string | null {
    const o = this.host.held('r');
    return (o?.userData.heroWeapon as string | undefined) ?? (o?.userData.heroWant as { id?: string } | undefined)?.id ?? null;
  }

  /** Was wird wie getragen? */
  private plans(): GearPlan[] {
    const o = this.outfit, held = this.heldId(), out: GearPlan[] = [];
    const back = this.pieces.some((p) => p.kind === 'back');
    for (const p of this.pieces) {
      if (p.kind !== 'weapon') { out.push({ piece: p, mode: 'body' }); continue; }
      if (weaponFits(p, held)) { out.push({ piece: p, mode: 'hand' }); continue; }
      const m = trophyMode(p, { back, cape: !!o?.cape && o.cape !== 'schal', held });
      if (m) out.push({ piece: p, mode: m });
    }
    return out;
  }

  /** Alles, wovon Lage und Teile abhängen: Kleidung, Frisur, Waffe */
  private fitKey(plans: GearPlan[]): string {
    const o = this.outfit;
    return `${this.sex}|${o?.top}|${o?.cape}|${o?.hair}|${plans.map((p) => `${p.piece.id}:${p.mode}`).join(',')}`;
  }

  /** Neu planen: Teile anfordern, ablegen und legen */
  refresh() {
    if (!this.outfit) return;
    const plans = this.plans(), key = this.fitKey(plans);
    if (key === this.key) { this.fill(); return; }
    this.key = key;
    const hadSkin = this.skinned.length > 0, wasOut = this.backOut;
    this.strip();
    const lvl: GearLevel = this.host.hi ? (plans.length <= 4 ? 0 : 1) : 2;
    // bleibende Teile behalten ihren Platz im Pool (kein Ab- und Anmelden beim Umziehen)
    const keep = new Set(plans.map((p) => p.piece.id));
    for (const [id, w] of [...this.worn]) if (!keep.has(id)) { socketGearPool.release(this, w.plan.piece.model); this.worn.delete(id); }
    for (const plan of plans) this.worn.set(plan.piece.id, { plan, kit: null, nodes: [], meshes: [], own: [] });
    this.level = lvl;
    this.backOut = 0;
    this.fill();
    // weggesteckte Waffen neu legen, wenn die Klinge wechselt oder das Rückenteil wegfällt (ein neues Rückenteil meldet `fill`)
    if ((hadSkin && !this.skinned.length) || (wasOut > 0 && !this.backOut)) this.host.rehold();
  }
  private level: GearLevel = 2;

  /** Fertig geladene Teile anhängen */
  private fill() {
    if (!this.worn.size || !this.host.ready() || !heroWeaponsMayLoad(this.host.world)) return;
    let n = 0, hand = false;
    const out = this.backOut;
    for (const w of this.worn.values()) {
      if (w.kit) continue;
      const k = socketGearPool.acquire(this, w.plan.piece.model, this.level);
      if (!k) continue;
      w.kit = k;
      if (w.plan.mode === 'hand') { hand = true; continue; }
      this.mount(w, k);
      n++;
    }
    if (hand) this.skinHeld();
    if (hand || out !== this.backOut) this.host.rehold();
    if (n || hand) this.host.changed();
  }

  /** Der Pool hat ein Teil geladen */
  arrived(model: SocketModelId) { for (const w of this.worn.values()) if (!w.kit && w.plan.piece.model === model) { this.fill(); return; } }

  /** Netze abhängen (Karten und Netze gehören dem Pool, eigene Gurte der Figur) */
  private strip() {
    this.unskin();
    this.arms = [];
    this.waists = [];
    for (const w of this.worn.values()) {
      for (const n of w.nodes) n.removeFromParent();
      for (const g of w.own) g.dispose();
      w.nodes = []; w.meshes = []; w.own = []; w.kit = null;
    }
  }
  /** Skelett wird neu gebaut (Geschlechtswechsel): alles abhängen, beim nächsten `apply` neu legen */
  unmount() { this.strip(); this.key = ''; }
  dispose() {
    this.strip();
    for (const w of this.worn.values()) socketGearPool.release(this, w.plan.piece.model);
    this.worn.clear();
    live.delete(this);
  }

  /** Netze auf das geteilte Material zurücksetzen (nach dem Verwerfen der Effekt-Kopien) */
  resetMaterials() { for (const w of this.worn.values()) if (w.kit) for (const m of w.meshes) m.material = w.kit.mat; for (const s of this.skinned) { const w = this.handPiece(); if (w?.kit) s.mesh.material = w.kit.mat; } }
  /** Netze des Rückenteils ohne Tragegurte (Auflage langer Rückenwaffen) */
  backMeshes(): Mesh[] { for (const w of this.worn.values()) if (w.plan.piece.kind === 'back' && w.plan.mode === 'body' && w.kit) return w.meshes.filter((m) => m.geometry === w.kit!.geo); return []; }

  /** getragene Teile (Prüfungen) */
  report() { return [...this.worn.values()].map((w) => ({ id: w.plan.piece.id, mode: w.plan.mode, ready: !!w.kit })); }

  // ---------- Lage ----------

  /** Achsparalleler Knoten (+Z vorn, +Y oben, +X links, Meter) am Knochen, Ort relativ zum Gelenk */
  private axisNode(bone: string, x: number, y: number, z: number): Object3D | null {
    const b = this.host.bone(bone), r = this.host.rest(bone);
    if (!b || !r) return null;
    const n = new Object3D();
    n.name = 'socketGear';
    n.quaternion.copy(r.q).invert();
    n.position.set(x, y, z).applyQuaternion(n.quaternion).multiplyScalar(r.unit);
    n.scale.setScalar(r.unit);
    b.add(n);
    return n;
  }
  private meshOf(w: Worn, k: GearKit, geo?: BufferGeometry): Mesh {
    const m = new Mesh(geo ?? k.geo, k.mat);
    m.castShadow = true; m.receiveShadow = true;
    m.userData.socketGear = w.plan.piece.id;
    w.meshes.push(m);
    return m;
  }
  private fit(): readonly number[] { const o = this.outfit!; return BODY_FIT[`${this.sex}:${o.top ?? ''}:${o.cape ?? ''}`] ?? BODY_FIT[`${this.sex}:${o.top ?? ''}:`] ?? BODY_FIT[`${this.sex}::`]; }
  private waist(): readonly number[] { const o = this.outfit!; return BODY_FIT[`${this.sex}:${o.top ?? ''}:`] ?? BODY_FIT[`${this.sex}::`]; }

  private mount(w: Worn, k: GearKit) {
    const p = w.plan.piece;
    if (w.plan.mode === 'trophyBack') return this.mountTrophyBack(w, k);
    if (w.plan.mode === 'trophyHip') return this.mountTrophyHip(w, k);
    if (p.kind === 'head') return this.mountHead(w, k);
    if (p.kind === 'shoulder') return this.mountShoulders(w, k);
    if (p.kind === 'back') return this.mountBack(w, k);
    if (p.kind === 'belt') return this.mountBelt(w, k);
    if (p.kind === 'pistol') return this.mountPistol(w, k);
  }

  private mountHead(w: Worn, k: GearKit) {
    const s = SEX_K[this.sex], t = HEAD_FIT[k.model] ?? {};
    const [fx, fy, fz, dz] = t[`${this.sex}:${this.outfit!.hair ?? 'glatze'}`] ?? t[`${this.sex}:glatze`] ?? [1, 1, 1, 0];
    const oy = (BAND[k.model] ?? 0.17) + 0.012, oz = 0.066;
    const n = this.axisNode(HEAD, 0, s * oy * (1 - fy), dz + s * oz * (1 - fz));
    if (!n) return;
    const m = this.meshOf(w, k);
    m.scale.set(s * fx, s * fy, s * fz);
    n.add(m);
    w.nodes.push(n);
  }

  private mountShoulders(w: Worn, k: GearKit) {
    const f = this.fit(), tune = SHOULDER_TUNE[k.model], b0 = BODY_K[this.sex], s = b0 * (tune?.k ?? 1);
    const grow = Math.max(1, Math.min(1.16, f[3] / (SHOULDER_REF.half * b0)));
    for (const side of [1, -1] as const) {
      const S = side > 0 ? 'L' : 'R', clav = `J_Bip_${S}_Shoulder`, arm = this.host.bone(`J_Bip_${S}_UpperArm`), low = this.host.bone(`J_Bip_${S}_LowerArm`);
      const b = this.host.bone(clav), r = this.host.rest(clav);
      if (!b || !r || !arm || !low) continue;
      const base = r.q.clone().invert();
      const n = new Object3D();
      n.name = 'socketGear';
      n.position.copy(arm.position);
      n.quaternion.copy(base);
      n.scale.setScalar(r.unit);
      b.add(n);
      const m = this.meshOf(w, k);
      m.scale.set(side * s, s, s * grow);
      m.position.set(side * (f[1] - SHOULDER_REF.out * b0 + (tune?.out ?? 0)), f[0] - SHOULDER_REF.top * b0 + (tune?.y ?? 0), f[2]);
      m.rotation.z = side * (tune?.roll ?? 0) * D2R;
      n.add(m);
      w.nodes.push(n);
      this.arms.push({ arm, axis: low.position.clone().normalize(), hang: HANG.clone().setX(HANG.x * side).applyQuaternion(base).normalize(), base, node: n });
    }
  }

  private mountBack(w: Worn, k: GearKit) {
    const f = this.fit(), s = BODY_K[this.sex];
    const z = Math.min(f[4] + 0.012, f[5], f[6]) + (BACK_SINK[k.model] ?? 0.01) - (LONG_HAIR.has(this.outfit!.hair ?? '') ? 0.02 : 0);
    const n = this.axisNode(CHEST, 0, -0.04 * s, z);
    if (!n) return;
    const m = this.meshOf(w, k);
    m.scale.setScalar(s === 1 ? 1 : 0.92);
    n.add(m);
    w.nodes.push(n);
    this.restBack(m, k);
    // Tragegurte aus dem Leder des Teils (nur, wenn kein Umhang darüber liegt)
    const uv = STRAP_UV[k.model], d = this.waist().slice(17);
    if (!uv || d.length < 10 || (this.outfit!.cape && this.outfit!.cape !== 'schal')) return;
    const c = this.axisNode(CHEST, 0, 0, 0);
    if (!c) return;
    const geo = strapGeometry(d, s, z, uv);
    w.own.push(geo);
    c.add(this.meshOf(w, k, geo));
    if (k.model !== 'gear_back_crossed_cutlasses') { const r = this.meshOf(w, k, geo); r.scale.x = -1; c.add(r); }
    w.nodes.push(c);
  }

  /** Wie weit ragt das Rückenteil hinter den Socket der Rückenwaffen? (beide hängen starr am oberen Brustkorb, je Figur und Kleidung anders) */
  private restBack(m: Mesh, k: GearKit) {
    const s = this.host.back();
    if (!s) return;
    if (!k.geo.boundingBox) k.geo.computeBoundingBox();
    const b = k.geo.boundingBox!;
    m.updateWorldMatrix(true, false);
    s.worldToLocal(m.localToWorld(_v.set(0, (b.min.y + b.max.y) / 2, b.min.z)));
    this.backOut = backRest(-_v.z, k.model);
  }

  private mountBelt(w: Worn, k: GearKit) {
    const n = this.axisNode(HIPS, 0, this.sex === 'male' ? 0.08 : 0.105, 0);
    if (!n) return;
    const sy = this.sex === 'male' ? 1.12 : 1, geo = beltGeometry(k.geo, this.waist().slice(11, 17), sy);
    w.own.push(geo);
    const mesh = this.meshOf(w, k, geo);
    this.onCloth(n, false).add(mesh);
    this.waists[this.waists.length - 1].belt = { mesh, src: k.geo, sy, own: w.own };
    w.nodes.push(n);
  }

  /** Knoten, der dem Stoff an der Taille folgt (`stiff` = nur Ort und Drehung, ohne Weitung) */
  private onCloth(node: Object3D, stiff: boolean): Object3D {
    const held = new Object3D();
    held.name = 'socketWaist';
    held.matrixAutoUpdate = false;
    node.add(held);
    this.waists.push({ node, held, ring: null, stiff });
    return held;
  }

  /** Pistole griffbereit vorn im Gürtel: Griff nach oben zur rechten Hand, Lauf schräg nach unten links hinter dem Gürtel */
  private mountPistol(w: Worn, k: GearKit) {
    const f = this.waist(), hw = f[8], front = f[9], s = BODY_K[this.sex];
    const belt = this.pieces.some((p) => p.kind === 'belt');
    const x = belt ? -0.55 * hw : -0.4 * hw;
    // Oberfläche des Bauchs an dieser Stelle (Ellipse der Taille)
    const cz = (front + f[10]) / 2, rz = (front - f[10]) / 2, zs = cz + rz * Math.sqrt(Math.max(0.05, 1 - (x / hw) ** 2));
    const n = this.axisNode(HIPS, 0, this.sex === 'male' ? 0.125 : 0.14, 0);
    if (!n) return;
    const m = this.meshOf(w, k);
    m.position.set(x, 0, zs + (belt ? 0.024 : 0.012));
    m.scale.setScalar(0.92 * s);
    // Teil-Raum: Griff −Y, Lauf −X → Lauf nach unten und zur Körpermitte, Flachseite an den Bauch
    const yaw = Math.atan2(x, zs) * 0.75;
    m.quaternion.setFromEuler(_e.set(0, yaw, 0)).multiply(_q.setFromEuler(_e.set(0, 180 * D2R, PISTOL_TILT * D2R)));
    this.onCloth(n, true).add(m);
    w.nodes.push(n);
  }

  private mountTrophyBack(w: Worn, k: GearKit) {
    const f = this.fit(), s = BODY_K[this.sex], z = Math.min(f[4], f[5], f[6]) - 0.03 - (LONG_HAIR.has(this.outfit!.hair ?? '') ? 0.04 : 0);
    const n = this.axisNode(CHEST, 0, -0.06, z);
    if (!n) return;
    const M = WEAPON_MARK[k.model]!, m = this.meshOf(w, k), g = 0.8 * (s === 1 ? 1 : 0.94), mid = ((M.tip + M.end) / 2) * g;
    // Griff über der rechten Schulter, Klinge schräg nach unten links; der Dreizack mit den Zinken nach oben
    const trident = k.model === 'gear_wpn_storm_trident', a = trident ? 0.42 : Math.PI - 0.5;
    m.scale.setScalar(g);
    m.rotation.z = a;
    m.position.set(Math.sin(a) * mid, -Math.cos(a) * mid + (trident ? 0 : -0.04), 0);
    n.add(m);
    w.nodes.push(n);
  }

  private mountTrophyHip(w: Worn, k: GearKit) {
    const f = this.waist(), hw = f[8], cz = (f[9] + f[10]) / 2;
    const n = this.axisNode(HIPS, -(hw + 0.035), 0.0, cz + 0.02);
    if (!n) return;
    const m = this.meshOf(w, k), y = _v.set(-0.12, -0.72, -0.68).normalize(), x = _v2.set(0, 0.68, -0.72);
    x.sub(new Vector3().copy(y).multiplyScalar(x.dot(y))).normalize();
    m.scale.setScalar(0.8);
    m.quaternion.setFromRotationMatrix(m.matrix.makeBasis(x, y, new Vector3().crossVectors(x, y)));
    n.add(m);
    w.nodes.push(n);
  }

  // ---------- Bewegung ----------

  /** Je Bild nach dem Rig: Schulterstücke folgen der Hebung des Oberarms ein Stück (sonst stieße der Arm durch die Platte) */
  update() {
    for (let i = 0; i < this.arms.length; i++) {
      const s = this.arms[i];
      _v.copy(s.axis).applyQuaternion(s.arm.quaternion);
      _q.setFromUnitVectors(s.hang, _v);
      _q2.slerpQuaternions(I, _q, SHOULDER_FOLLOW);
      s.node.quaternion.multiplyQuaternions(_q2, s.base);
    }
    if (this.waists.length) this.stepWaists();
  }

  /** Gürtel und Pistole folgen dem Stoff an der Taille (starr an der Hüfte klaffte der Gürtel bei starker Drehung bis 4 cm) */
  private stepWaists() {
    const worn = this.host.cloth(), hips = this.host.bone(HIPS);
    if (!worn.length || !hips) return;
    for (const w of this.waists) {
      if (w.ring?.worn !== worn) {
        w.ring = new BeltRing(worn, w.node, hips, RIM.half * (w.belt?.sy ?? 1));
        // Band auf den gemessenen Umriss dieser Kleidung legen (die Tafel `BODY_FIT` gibt nur Breite und Tiefe her)
        const b = w.belt;
        if (b && w.ring.rim) { const old = b.mesh.geometry, i = b.own.indexOf(old), g = wrapBelt(b.src, w.ring.rim, b.sy); if (i >= 0) b.own[i] = g; else b.own.push(g); b.mesh.geometry = g; old.dispose(); }
      }
      if (!w.ring.ok) continue;
      w.held.matrix.copy(w.ring.update());
      if (w.stiff) stiffen(w.held.matrix);
      w.held.matrixWorldNeedsUpdate = true;
    }
  }

  // ---------- Waffen-Aussehen ----------

  private handPiece(): Worn | null { for (const w of this.worn.values()) if (w.plan.mode === 'hand') return w; return null; }

  /** Neue Waffe in der Hand (vor Scheide und Laterne aufrufen): Plan prüfen und das Aussehen über die Klinge legen */
  heldChanged() {
    if (!this.pieces.some((p) => p.kind === 'weapon')) return;
    this.unskin();
    if (this.outfit && this.fitKey(this.plans()) !== this.key) { this.refresh(); return; }
    this.skinHeld();
  }

  private skinHeld() {
    this.unskin();
    const w = this.handPiece();
    if (!w?.kit) { for (const s of this.host.scabbards()) s.visible = true; return; }
    const id = w.plan.piece.model, M = WEAPON_MARK[id]!;
    for (const side of ['r', 'l'] as const) {
      const obj = this.host.held(side);
      const hero = obj?.userData.heroWeapon as string | undefined;
      if (!obj || !hero || !weaponFits(w.plan.piece, hero)) continue;
      const u = obj.userData, keep: Record<string, unknown> = { bladeLen: u.bladeLen, hipScab: u.hipScab, twoHand: u.twoHand, carryLen: u.carryLen, carryTop: u.carryTop, carryBot: u.carryBot, carrySlim: u.carrySlim };
      for (const c of obj.children) if (c.name !== 'trailBase' && c.name !== 'trailTip') { c.visible = false; c.userData.gearHid = true; }
      const mesh = new Mesh(w.kit.geo, w.kit.mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.userData.socketGear = w.plan.piece.id;
      mesh.userData.role = 'steel';
      if (side === 'l') mesh.scale.z = -1;
      obj.add(mesh);
      for (const [name, y] of [['trailBase', M.base], ['trailTip', M.tip]] as const) {
        const t = obj.children.find((c) => c.name === name);
        if (t) { keep[name] = t.position.clone(); t.position.set(M.x, y, 0); }
      }
      if (id === 'gear_wpn_sturmkrone_greatsword') { u.bladeLen = M.tip; delete u.hipScab; u.twoHand = TWO_HAND[this.sex]; }
      else if (id === 'gear_wpn_storm_trident') { u.carryLen = M.tip - M.end; u.carryTop = M.tip; u.carryBot = M.end; u.carrySlim = true; }
      else u.bladeLen = M.tip;
      this.skinned.push({ obj, mesh, keep });
    }
    const on = this.skinned.length > 0;
    for (const s of this.host.scabbards()) s.visible = !on;
  }
  /** Scheiden wurden neu gebaut: nackte Klinge am Gürtel statt fremder Scheide */
  scabbardsChanged() { const on = this.skinned.length > 0; for (const s of this.host.scabbards()) s.visible = !on; }

  private unskin() {
    for (const s of this.skinned) {
      s.mesh.removeFromParent();
      for (const c of s.obj.children) {
        if (c.userData.gearHid) { c.visible = true; delete c.userData.gearHid; }
        const p = s.keep[c.name] as Vector3 | undefined;
        if ((c.name === 'trailBase' || c.name === 'trailTip') && p) c.position.copy(p);
      }
      for (const key of ['bladeLen', 'hipScab', 'twoHand', 'carryLen', 'carryTop', 'carryBot', 'carrySlim']) { if (s.keep[key] === undefined) delete s.obj.userData[key]; else s.obj.userData[key] = s.keep[key]; }
    }
    this.skinned = [];
  }
}

/** Weitung und Scherung herausnehmen: starre Teile behalten ihre Form */
function stiffen(m: Matrix4) { m.decompose(_v, _q, _v2); m.compose(_v, _q, _v2.set(1, 1, 1)); }

const live = new Set<SocketGearRig>();
socketGearPool.onArrived((m) => { for (const r of [...live]) r.arrived(m); });
onHeroWeaponsArmed(() => { for (const r of [...live]) r.refresh(); });

/**
 * Gürtel auf die gemessene Taille ziehen: `fit` = Breite, vorn, hinten je an Unter- und Oberkante (m um das Hüftgelenk). Der Ring wird je Höhe
 * so geweitet, dass er wie Leder anliegt (Kegel statt Zylinder); Kartenlage und Dreiecke teilt er mit dem Vorbild, eigen sind nur die Punkte.
 */
export function beltGeometry(src: BufferGeometry, fit: readonly number[], sy: number, gap = 0.005): BufferGeometry {
  const p = src.getAttribute('position'), nr = src.getAttribute('normal'), pos = new Float32Array(p.count * 3), nrm = new Float32Array(p.count * 3);
  const [w0, w1, f0, f1, b0, b1] = fit, H = 0.045;
  const slope = ((w1 - w0) / (2 * H * sy) + (f1 - b1 - f0 + b0) / 2 / (2 * H * sy)) / 2;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), t = Math.min(1, Math.max(0, (y / H + 1) / 2));
    const W = w0 + (w1 - w0) * t + gap, F = f0 + (f1 - f0) * t + gap, B = b0 + (b1 - b0) * t - gap, sx = W / 0.14, sz = (F - B) / 2 / 0.1424;
    pos[i * 3] = p.getX(i) * sx; pos[i * 3 + 1] = y * sy; pos[i * 3 + 2] = (F + B) / 2 + p.getZ(i) * sz;
    const nx = nr.getX(i) / sx, nz = nr.getZ(i) / sz, ny = nr.getY(i) / sy - slope * Math.hypot(nx, nz), q = 1 / Math.max(1e-6, Math.hypot(nx, ny, nz));
    nrm[i * 3] = nx * q; nrm[i * 3 + 1] = ny * q; nrm[i * 3 + 2] = nz * q;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nrm, 3));
  g.setAttribute('uv', (src.getAttribute('uv') as BufferAttribute).clone());
  g.setIndex(src.getIndex() ? src.getIndex()!.clone() : null);
  g.computeBoundingSphere();
  return g;
}

/** Innenrand des Gürtel-Modells je Richtung (m): davon aus zählen Lederdicke, Schnalle und Taschen */
function innerRim(src: BufferGeometry, n = 24): Float32Array {
  const p = src.getAttribute('position'), r = new Float32Array(n).fill(9);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.round((Math.atan2(x, z) / (Math.PI * 2) + 1) * n) % n; r[a] = Math.min(r[a], Math.hypot(x, z)); }
  const o = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = r[(i + n - 1) % n], b = r[i], c = r[(i + 1) % n]; o[i] = (Math.min(a, 0.2) + 2 * Math.min(b, 0.2) + Math.min(c, 0.2)) / 4; }
  return o;
}
const ring = (r: Float32Array, a: number) => { const n = r.length, t = ((a / (Math.PI * 2)) % 1 + 1) % 1 * n, i = Math.floor(t) % n; return r[i] + (r[(i + 1) % n] - r[i]) * (t - Math.floor(t)); };

/** Gürtel um den gemessenen Umriss der Kleidung legen (`rim` = Halbmesser je Richtung unten/oben): Dicke, Schnalle und Taschen behalten ihr Maß */
export function wrapBelt(src: BufferGeometry, rim: readonly [Float32Array, Float32Array], sy: number, gap = 0.003): BufferGeometry {
  const p = src.getAttribute('position'), nr = src.getAttribute('normal'), pos = new Float32Array(p.count * 3), nrm = new Float32Array(p.count * 3), inner = innerRim(src), e = 0.03;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.max(1e-4, Math.hypot(x, z)), a = Math.atan2(x, z), t = Math.min(1, Math.max(0, (y / RIM.half + 1) / 2)), sx = x / r, cz = z / r;
    const at = (b: number) => { const lo = ring(rim[0], b); return lo + (ring(rim[1], b) - lo) * t - ring(inner, b); };
    const R = r + at(a) + gap, ra = (at(a + e) - at(a - e)) / (2 * e), ry = (ring(rim[1], a) - ring(rim[0], a)) / (2 * RIM.half);
    pos[i * 3] = sx * R; pos[i * 3 + 1] = y * sy; pos[i * 3 + 2] = cz * R;
    // Normale mit der inversen Ableitung der Abbildung (radial, tangential, hoch)
    const nx = nr.getX(i), nz = nr.getZ(i), a0 = nx * sx + nz * cz, b0 = nx * cz - nz * sx, mt = (b0 * r - ra * a0) / R, my = (nr.getY(i) - ry * a0) / sy, q = 1 / Math.max(1e-6, Math.hypot(a0, mt, my));
    nrm[i * 3] = (a0 * sx + mt * cz) * q; nrm[i * 3 + 1] = my * q; nrm[i * 3 + 2] = (a0 * cz - mt * sx) * q;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nrm, 3));
  g.setAttribute('uv', (src.getAttribute('uv') as BufferAttribute).clone());
  g.setIndex(src.getIndex() ? src.getIndex()!.clone() : null);
  g.computeBoundingSphere();
  return g;
}

/** Strahlen des Tragegurts (tools/gear600/fit_body.mjs, `STRAP_RAYS`): Ursprung und Richtung im Raum des oberen Brustkorbs, Maß k */
const RAYS: readonly (readonly [number, number, number, number | 'h' | 'hb' | 'hv'])[] = [
  [0, 0.03, -0.01, 150], [0.098, -0.02, 0, 'hb'], [0.1, -0.02, 0, 'h'], [0.1, -0.02, 0, 'hv'], [0, 0, 0.02, 40], [0, -0.07, 0.03, 44], [0, -0.13, 0.03, 62], [0, -0.17, 0.02, 92], [0, -0.19, 0, 130], [0, -0.2, 0, 156],
];
const rayDir = (d: number | 'h' | 'hb' | 'hv', out: Vector3) => d === 'h' ? out.set(0, 1, 0) : d === 'hb' ? out.set(0, 0.8, -0.6) : d === 'hv' ? out.set(0, 0.8, 0.6) : out.set(Math.sin(d * D2R), 0, Math.cos(d * D2R));

/**
 * Tragegurt über die linke Schulter (rechts gespiegelt): ein 3,2 cm breites, leicht gewölbtes Band entlang der vermessenen Punkte, 5 mm über dem
 * Stoff, Anfang und Ende am Rückenteil. Rund 200 Dreiecke, Lederfläche aus dem Kartenblatt des Teils.
 */
export function strapGeometry(dist: readonly number[], k: number, backZ: number, uv: readonly [number, number, number, number]): BufferGeometry {
  const pts: Vector3[] = [], nor: Vector3[] = [];
  for (let i = 0; i < RAYS.length; i++) {
    const [x, y, z, d] = RAYS[i], n = rayDir(d, new Vector3()), l = dist[i];
    // Strahl ins Leere (unter der Achsel mancher Schnitte): der Punkt fällt weg
    if (!(l > 0.03)) continue;
    pts.push(new Vector3(x * k, y * k, z * k).addScaledVector(n, l + 0.005));
    nor.push(n);
  }
  pts.unshift(new Vector3(0.075 * k, 0.05 * k, backZ - 0.01)); nor.unshift(new Vector3(0, 0, -1));
  pts.push(new Vector3(0.08 * k, -0.215 * k, backZ - 0.01)); nor.push(new Vector3(0, 0, -1));
  const curve = new CatmullRomCurve3(pts, false, 'centripetal');
  const N = 40, W = 0.016, cols = [[-1, 0], [-0.72, 0.0035], [0.72, 0.0035], [1, 0]] as const;
  const pos = new Float32Array((N + 1) * 4 * 3), nrm = new Float32Array((N + 1) * 4 * 3), tex = new Float32Array((N + 1) * 4 * 2), idx: number[] = [];
  const T = new Vector3(), S = new Vector3(), Nn = new Vector3(), P = new Vector3();
  let len = 0;
  const prev = new Vector3().copy(pts[0]);
  for (let i = 0; i <= N; i++) {
    const t = i / N, f = t * (nor.length - 1), a = Math.min(nor.length - 2, Math.floor(f));
    curve.getPoint(t, P); curve.getTangent(t, T);
    Nn.copy(nor[a]).lerp(nor[a + 1], f - a);
    Nn.addScaledVector(T, -Nn.dot(T)).normalize();
    S.crossVectors(T, Nn).normalize();
    len += P.distanceTo(prev); prev.copy(P);
    // Leder läuft im Kartenfeld hin und her (keine Naht)
    const run = (len / 0.16) % 2, v = run > 1 ? 2 - run : run;
    cols.forEach(([c, h], j) => {
      const o = (i * 4 + j) * 3;
      pos[o] = P.x + S.x * W * c + Nn.x * h; pos[o + 1] = P.y + S.y * W * c + Nn.y * h; pos[o + 2] = P.z + S.z * W * c + Nn.z * h;
      const tilt = j === 0 ? -0.5 : j === 3 ? 0.5 : 0;
      const nx = Nn.x + S.x * tilt, ny = Nn.y + S.y * tilt, nz = Nn.z + S.z * tilt, q = 1 / Math.hypot(nx, ny, nz);
      nrm[o] = nx * q; nrm[o + 1] = ny * q; nrm[o + 2] = nz * q;
      const t2 = (i * 4 + j) * 2;
      tex[t2] = uv[0] + (uv[2] - uv[0]) * (0.5 + c * 0.45); tex[t2 + 1] = uv[1] + (uv[3] - uv[1]) * v;
    });
    if (i < N) for (let j = 0; j < 3; j++) { const b = i * 4 + j; idx.push(b, b + 1, b + 4, b + 1, b + 5, b + 4); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nrm, 3));
  g.setAttribute('uv', new BufferAttribute(tex, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}
