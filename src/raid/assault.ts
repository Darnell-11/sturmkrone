// Sturm-Ausrüstung eines Raids oder Überfalls (6.0, Phase 5.2): Landungstruppe, Küsten-Bombardement der ankernden Flotte ([F1] an Land) und die
// Mörser der Verteidiger mit ihren glühenden Zielkreisen im Wasser. Belagerung (`raidDirector.ts`) und kleiner Überfall (`skirmishLive.ts`) nutzen
// dieselbe Klasse; die Regeln stehen rein in `bombardment.ts` und `landing*.ts`. Alles Sichtbare kommt aus vorhandenen Pools (Effekt-Schmiede,
// Rauch, Bilderserien) – kein neues Programm, nichts Neues je Bild.
import { Color } from 'three';
import { audio } from '../audio/audio';
import type { Enemy } from '../entities/enemy';
import type { TroopSquad } from '../entities/troops/squad';
import type { Ship } from '../entities/ship/ship';
import type { NavalSystem } from '../naval/naval';
import { playerDps } from '../data/balanceConfig';
import { battleFx } from '../vfx/battleFx';
import { groundSigns, type GroundSign, type SignOpts } from '../vfx/groundSigns';
import type { SmokeSystem } from '../world/smoke';
import {
  BOMBARD, BOMBARD_TEXT, bombardAim, bombardBlock, bombardK, mortarHits, newBombard, newMortars, startBombard, stepBombard, stepMortars,
  type BombardState, type MortarGun, type MortarShot, type MortarState, type MortarTarget,
} from './bombardment';
import { LandingParty, type LandingHost } from './landingParty';

export interface AssaultHost extends LandingHost {
  naval: NavalSystem;
  smoke: SmokeSystem;
  ship(): Ship;
  /** Wasserspiegel und Boden (NaN bzw. unter dem Meer = Wasser) */
  seaY(x: number, z: number): number;
  landY(x: number, z: number): number;
  shake(k: number): void;
}

const HOT = new Color('#FFB45A'), FIRE = new Color('#FF8A3A');
const _aim = { x: 0, z: 0 };
const _foes: { x: number; z: number; w: number }[] = [];
/** Zielkreise: das eigene Bombardement als Runenkreis, Mörser als gezackte Warnfläche auf den Wellen */
const OWN: SignOpts = { friend: true, time: 0 }, FOE: SignOpts = { sea: true, time: 0 };
/** Breitseite rollt von vorn nach achtern (s je Rohr) */
const ROLL = 0.055;
const HIT = { poise: BOMBARD.poise as number, knock: BOMBARD.knock as number, heavy: true, ranged: true, breakGuard: true, num: true, src: '' };

export class Assault {
  readonly party: LandingParty;
  readonly bombard: BombardState = newBombard();
  mortars: MortarState = newMortars([]);
  private gunY: number[] = [];
  /** Mörser schweigen (Seeschlacht gewonnen, Überfall vorbei) */
  mortarsOn = false;
  /** offene Zielkreise der Mörsergeschosse, der des eigenen Bombardements und die Rohre, die noch feuern */
  private readonly marks: { q: MortarShot; s: GroundSign | null }[] = [];
  private own: GroundSign | null = null;
  private readonly guns: { s: Ship; a: number; side: number; t: number }[] = [];
  private readonly targets: MortarTarget[] = [];
  private readonly prev = new Map<string, { x: number; z: number }>();
  private readonly whistled = new WeakSet<MortarShot>();
  private readonly shellFx = new WeakSet<object>();
  readonly stats = { thrown: 0, mortarHits: 0, mortarMisses: 0, bombards: 0, bombHits: 0, bombDmg: 0 };

  constructor(readonly h: AssaultHost) { this.party = new LandingParty(h); }

  /** Mörser aufstellen (Weltkoordinaten, `y` = Mündungshöhe) */
  setMortars(guns: readonly (Omit<MortarGun, 'cd' | 'alive'> & { y: number })[]) {
    this.mortars = newMortars(guns);
    this.gunY = guns.map((g) => g.y);
    this.mortarsOn = guns.length > 0;
  }

  /** Schiffe der eigenen Flotte, die feuern können (Begleiter) */
  private escorts(): Ship[] {
    const out: Ship[] = [];
    for (const e of this.h.naval.enemies) if (e.companion && !e.peer && e.ship.alive && e.ship.sinking <= 0 && !e.retreatT) out.push(e.ship);
    return out;
  }

  // ------------------------------------------------------------------ Bombardement

  /** [F1] an Land: Zielkreis in Blickrichtung setzen. Liefert '' (unterwegs) oder den Grund, warum es nicht geht. */
  call(): string {
    const L = this.h.leader(), s = this.h.ship();
    if (!L || L.hp <= 0) return 'Das geht nur an Land.';
    const why = bombardBlock(this.bombard, { shipAfloat: s.alive && s.sinking <= 0, shipDist: Math.hypot(s.x - L.x, s.z - L.z) });
    if (why) return why === 'laedt' && this.bombard.cd > 0 ? `Die Geschütze der Flotte laden noch ${Math.ceil(this.bombard.cd)} s.` : BOMBARD_TEXT[why];
    const cb = this.h.combat;
    _foes.length = 0;
    for (const e of cb.enemies) if (e.alive) _foes.push({ x: e.x, z: e.z, w: e.def.raid === 'boss' || e.def.boss ? 5 : e.def.raid || e.def.elite ? 3 : 1 });
    for (const q of cb.mass) if (q.alive) _foes.push({ x: q.x, z: q.z, w: 1 + q.heads * 0.35 });
    bombardAim(L.x, L.z, L.yaw, _foes, _aim);
    startBombard(this.bombard, L.entityId, _aim.x, _aim.z, this.escorts().length, Math.random);
    this.stats.bombards++;
    this.h.message('Küsten-Bombardement! Die Flotte richtet ihre Geschütze auf den Zielkreis.');
    return '';
  }

  /** Anzeige: Rest der Abklingzeit (0 = bereit) */
  get cooldown(): number { return this.bombard.cd; }

  private readonly onBombard = (e: 'horn' | 'salve' | 'einschlag' | 'ende', x: number, z: number, i: number) => {
    const h = this.h, s = h.ship();
    if (e === 'horn') {
      const p = { x: s.x, y: 6, z: s.z };
      audio.play('foghorn', 0.95, p);
      audio.play('horn', 0.5);
    } else if (e === 'salve') {
      this.volley(s, x, z, 1);
      let k = 0;
      for (const q of this.escorts()) this.volley(q, x, z, 0.8 - 0.1 * k++);
      audio.play('ballWhistle', 0.8, { x, y: this.ground(x, z) + 20, z });
    } else if (e === 'einschlag') this.shellHit(x, z, i);
  };

  /** Breitseite eines Schiffs auf die Küste: die Rohre der zugewandten Bordwand feuern nacheinander (Mündung aus dem Gefechts-Baukasten) */
  private volley(s: Ship, tx: number, tz: number, vol: number) {
    const side = (tx - s.x) * Math.cos(s.heading) - (tz - s.z) * Math.sin(s.heading) >= 0 ? 1 : -1;
    for (let i = 0; i < 7; i++) this.guns.push({ s, a: (0.5 - i / 6) * s.cls.L * 0.55, side, t: i * ROLL + Math.random() * 0.03 });
    audio.play('broadside', vol, { x: s.x, y: 4, z: s.z });
  }

  private fireGuns(dt: number) {
    let n = 0;
    for (const g of this.guns) {
      g.t -= dt;
      if (g.t > 0) { this.guns[n++] = g; continue; }
      const s = g.s, sin = Math.sin(s.heading), cos = Math.cos(s.heading), ox = cos * g.side, oz = -sin * g.side, w = s.cls.W * 0.5 + 0.7;
      const x = s.x + sin * g.a + ox * w, z = s.z + cos * g.a + oz * w;
      battleFx().muzzle(x, this.h.seaY(x, z) + 2.6, z, ox, oz, 1.25);
    }
    this.guns.length = n;
  }

  private ground(x: number, z: number): number {
    const g = this.h.landY(x, z), w = this.h.seaY(x, z);
    return Number.isFinite(g) && g > w - 0.1 ? g : w;
  }

  private shellHit(x: number, z: number, i: number) {
    const h = this.h, y = this.ground(x, z), cb = h.combat, at = { x, y, z }, fx = battleFx();
    // Erdfontäne mit Staubpilz an Land, Wassersäule in der Bucht
    if (fx.land(x, z) && y > h.seaY(x, z) + 0.2) fx.landHit(x, y, z, 2);
    else fx.waterColumn(x, z, 1.3);
    audio.play('landhit', 1, at);
    if (i % 2 === 0) audio.play('boom', 0.8, at);
    const L = h.leader();
    h.shake(L ? Math.max(0.1, 0.62 - Math.hypot(L.x - x, L.z - z) / 60) : 0.1);
    // Druckwelle: jeder Gegner im Wirkradius, zur Mitte hin stärker; Verbündete und die Spielfigur trifft das eigene Feuer nie
    const base = playerDps(cb.atk, cb.critChance) * BOMBARD.dpsSeconds;
    HIT.src = this.bombard.by;
    const hit = (o: Enemy | TroopSquad, r: number) => {
      const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz);
      if (d > BOMBARD.blast + r) return;
      const k = 1 - 0.55 * Math.min(1, d / (BOMBARD.blast + r)), dmg = Math.round(base * k);
      if (cb.landHit(o, dmg, dx / (d || 1), dz / (d || 1), HIT as Parameters<typeof cb.landHit>[4]) !== 'blocked') { this.stats.bombHits++; this.stats.bombDmg += dmg; }
    };
    for (const e of [...cb.enemies]) if (e.alive) hit(e, e.radius);
    for (const q of [...cb.mass]) if (q.alive) hit(q, q.radius);
  }

  // ------------------------------------------------------------------ Mörser

  private readonly onMortar = (e: 'wurf' | 'einschlag', q: MortarShot) => {
    const h = this.h;
    if (e === 'wurf') {
      this.stats.thrown++;
      const y = this.gunY[q.gun] ?? 8, x = q.fromX, z = q.fromZ, d = Math.hypot(q.x - x, q.z - z) || 1, ux = (q.x - x) / d, uz = (q.z - z) / d;
      battleFx().mortar(x, y, z, ux, uz);
      audio.play('boom', 0.95, { x, y, z });
      // die Granate steigt sichtbar aus dem Hof
      this.tracer(x, y, z, x + ux * 40, y + 62, z + uz * 40, 0.75, 1.5);
      return;
    }
    const y = h.seaY(q.x, q.z), fx = battleFx();
    // schwere Granate: hohe Säule, zwei Nebensäulen am Rand des Kreises, Schaumfront bis an den Rand der Wirkung
    fx.waterColumn(q.x, q.z, 1.7);
    for (let i = 0; i < 2; i++) { const a = q.t * 7 + i * 2.6, r = q.r * 0.5; fx.waterColumn(q.x + Math.sin(a) * r, q.z + Math.cos(a) * r, 0.65); }
    groundSigns().wave(q.x, y, q.z, q.r * 1.15, 0.7);
    audio.play('splash', 1, { x: q.x, y, z: q.z });
    const hitShip = (s: Ship): boolean => mortarHits(q, { x: s.x, z: s.z, heading: s.heading, L: s.cls.L, W: s.cls.W });
    const p = h.ship();
    let any = false;
    if (p.alive && p.sinking <= 0 && hitShip(p)) {
      any = true;
      p.damage(q.dmg, 'kugel', null, 'hull', 4);
      h.shake(0.85);
      fx.explode(p.x, y + 3, p.z, 1.5);
      audio.play('woodImpact', 1, { x: p.x, y: 3, z: p.z });
      h.message('Mörsertreffer! Weiche den glühenden Kreisen im Wasser aus.');
    } else if (p.alive) h.shake(Math.max(0, 0.4 - Math.hypot(p.x - q.x, p.z - q.z) / 260));
    for (const s of this.escorts()) if (hitShip(s)) { any = true; s.damage(q.dmg * 0.6, 'kugel', null, 'hull', 4); fx.explode(s.x, y + 3, s.z, 1.3); }
    if (any) this.stats.mortarHits++; else this.stats.mortarMisses++;
  };

  /** Leuchtspur einer Kugel (ein Funke entlang der Flugbahn, dahinter Glut) */
  private tracer(ax: number, ay: number, az: number, bx: number, by: number, bz: number, life: number, size: number) {
    const fx = this.h.vfx().fx, b = fx.brush;
    b.reset().at(ax, ay, az).vel((bx - ax) / life, (by - ay) / life, (bz - az) / life).size(size * 0.7, size * 3.2, size * 0.7, size * 0.5, size * 4, size * 0.5).span(life).col(HOT, 3).fade(0.02, 0.1);
    fx.emit('spark');
    b.reset().at(ax, ay, az).vel((bx - ax) / life, (by - ay) / life, (bz - az) / life).size(size, size, size, size * 0.8, size * 0.8, size * 0.8).span(life).col(FIRE, 2.4).fade(0.02, 0.1);
    fx.emit('ember');
  }

  private mortarTargets(dt: number) {
    const T = this.targets;
    let n = 0;
    const put = (id: string, s: Ship) => {
      const p = this.prev.get(id);
      const q = T[n] ??= { id: '', x: 0, z: 0, vx: 0, vz: 0, r: 0 };
      const k = 1 / Math.max(dt, 1e-3);
      const vx = p ? (s.x - p.x) * k : 0, vz = p ? (s.z - p.z) * k : 0;
      if (q.id !== id) { q.vx = 0; q.vz = 0; }
      // geglättete Fahrt (Sprünge nach einem Versetzen zählen nicht)
      if (Math.hypot(vx, vz) < 40) { q.vx += (vx - q.vx) * Math.min(1, dt * 3); q.vz += (vz - q.vz) * Math.min(1, dt * 3); }
      q.id = id; q.x = s.x; q.z = s.z; q.r = s.cls.W * 0.5;
      if (p) { p.x = s.x; p.z = s.z; } else this.prev.set(id, { x: s.x, z: s.z });
      n++;
    };
    const s = this.h.ship();
    if (s.alive && s.sinking <= 0 && !this.h.leader()) put('spieler', s);
    for (const e of this.h.naval.enemies) if (e.companion && !e.peer && e.ship.alive && e.ship.sinking <= 0 && !e.retreatT) put(e.ship.entityId, e.ship);
    T.length = n;
    return T;
  }

  // ------------------------------------------------------------------ Zielkreise

  /**
   * Zielkreise nachführen: je Granate eine gezackte Warnfläche, die auf den Wellen liegt und sich bis zum Einschlag füllt; das eigene Bombardement
   * trägt einen Runenkreis (andere Form, nicht nur andere Farbe). Verschwundene Geschosse schließen ihren Kreis.
   */
  private syncMarks() {
    const G = groundSigns(), M = this.marks, S = this.mortars.shots;
    let n = 0;
    for (const m of M) { if (S.includes(m.q)) M[n++] = m; else G.close(m.s); }
    M.length = n;
    for (const q of S) {
      let m = M.find((o) => o.q === q);
      if (!m) { m = { q, s: G.open('circle', q.x, this.ground(q.x, q.z), q.z, 0, q.r, FOE) }; M.push(m); }
      if (m.s) m.s.k = q.t / q.T;
    }
    const B = this.bombard;
    if (B.t >= 0) {
      this.own ??= G.open('circle', B.x, this.ground(B.x, B.z), B.z, 0, BOMBARD.r, OWN);
      if (this.own) this.own.k = bombardK(B);
    } else if (this.own) { G.close(this.own); this.own = null; }
  }

  // ------------------------------------------------------------------ Schleife

  update(dt: number) {
    this.party.update(dt);
    this.fireGuns(dt);
    stepBombard(this.bombard, dt, this.onBombard);
    if (this.mortars.guns.length) {
      for (const g of this.mortars.guns) if (!this.mortarsOn) g.cd = Math.max(g.cd, 2);
      stepMortars(this.mortars, this.mortarTargets(dt), dt, Math.random, this.onMortar);
      for (const q of this.mortars.shots) {
        const left = q.T - q.t;
        if (left < 1.5 && !this.whistled.has(q)) { this.whistled.add(q); audio.play('ballWhistle', 0.9, { x: q.x, y: 30, z: q.z }); }
        if (left < 0.6 && !this.shellFx.has(q)) {
          this.shellFx.add(q);
          const d = Math.hypot(q.x - q.fromX, q.z - q.fromZ) || 1;
          this.tracer(q.x - ((q.x - q.fromX) / d) * 26, this.h.seaY(q.x, q.z) + 58, q.z - ((q.z - q.fromZ) / d) * 26, q.x, this.h.seaY(q.x, q.z), q.z, left, 1.7);
        }
      }
    }
    // pfeifende Salven: Leuchtspuren vom Schiff her, kurz vor jedem Einschlag
    const B = this.bombard;
    if (B.t >= 0) {
      const s = this.h.ship(), d = Math.hypot(s.x - B.x, s.z - B.z) || 1, ux = (s.x - B.x) / d, uz = (s.z - B.z) / d;
      for (const q of B.shells) if (!q.done && q.at - B.t < 0.5 && !this.shellFx.has(q)) {
        this.shellFx.add(q);
        const y = this.ground(q.x, q.z);
        this.tracer(q.x + ux * 34, y + 40, q.z + uz * 34, q.x, y, q.z, Math.max(0.1, q.at - B.t), 1.1);
      }
    }
    this.syncMarks();
  }

  render() { this.party.render(); }

  dispose() {
    this.party.dispose();
    this.mortars = newMortars([]);
    this.bombard.t = -1; this.bombard.shells.length = 0;
    this.syncMarks();
    this.guns.length = 0;
    this.prev.clear();
  }
}
