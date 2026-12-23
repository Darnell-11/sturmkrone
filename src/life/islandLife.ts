/**
 * Patch 4.9.8b – Leben einer Insel aus ihrem `IslandLifeBlueprint`: Haupt-Figuren (eine je Mechanik, immer findbar und ansprechbar) und
 * Fill-Bevölkerung (Tagesablauf aus Uhrzeit, Wetter und Startwert). Die Engine kennt keine Insel beim Namen – alles kommt aus dem Blueprint
 * (Ankerglück: `data/ankerLifeBlueprint.ts`). Koordinaten des Blueprints sind Inselkoordinaten; `ox`/`oz` = Inselmitte in der Welt.
 */
import type { Object3D, Vector3 } from 'three';
import { randomLook, type CharacterLook, type NpcRole } from '../data/characterParts';
import { TOWN_NPCS } from '../data/quests';
import type { CharacterAssets } from '../entities/character/assets';
import type { IslandGround } from '../world/islandGround';
import type { HeroNpcDef, IslandLifeBlueprint, LifeAct, WeatherMode } from './islandLifeBlueprint';
import { LifeNav } from './lifeNav';
import { SPACE, lifeAudioLevels, npcHair, type LifeAudioLevels } from './lifeRules';
import { hashN, heroPlan, planPopulation, rosterOf, SLOT_HOURS, weatherMode, dayPhase, type Assignment, type FillAgent, type HeroPlan } from './npcSchedule';
import { Porters } from './porters';
import { TownFolk, WORK_CLIP } from './townFolk';
import { folkCloth, lcg, townLook, townSeed } from './castLook';

export interface IslandLifeHost {
  assets: CharacterAssets;
  ground: IslandGround;
  add(obj: Object3D): void;
  outline: boolean;
  /** Konrad und andere Figuren mit eigenem Gewand: Aussehen anpassen */
  dress?(id: string, look: CharacterLook): CharacterLook;
}

/** Rolle des Blueprints → Rollen-Aussehen der Figur */
/** gedeckte Arbeitskleidung (Fill-Figuren): Leinen, Erde, Schiefer, Moos – keine Bonbonfarben */
const MUTED = ['#5E5446', '#6B5B45', '#4A4F55', '#55604A', '#6E5F50', '#3F4A52', '#705A44', '#5A5048'];

/** Innenraum-Figuren am Platz: nur bis hierher (m, Kamera) gezeichnet */
const INDOOR_SHOW = 13;

export class IslandLife {
  readonly nav: LifeNav;
  readonly heroes: TownFolk[] = [];
  readonly fill: TownFolk[] = [];
  readonly all: TownFolk[] = [];
  readonly roster: FillAgent[];
  /** 6.0: Kistenträger (Strecken des Bauplans) */
  readonly porters: Porters;
  /** 6.0: Alarm (Kampf im Hafen): alle in Deckung wie im Orkan */
  alarm = false;
  /** 6.0: Podeste und Vorbauten zählen beim Aufstellen als Boden (selbst entstandene Hafenpläne) */
  porch = false;
  private readonly plan: Assignment[] = [];
  private readonly heroDefs: HeroNpcDef[] = [];
  private readonly hp: HeroPlan = { at: [0, 0, 0], working: false, sheltered: false };
  private key = '';
  private weather: WeatherMode = 'klar';
  private night = false;
  private readonly tmpPath = new Float32Array(2 * 96);
  private readonly others = new Float32Array(5 * 48);
  /** Patrouillen: nächster Punkt je Wache */
  private readonly loopAt = new Int16Array(64);
  /** Innenraum-Zonen des Bauplans */
  private readonly indoorZones = new Set<string>();
  /** Zähler (Prüfungen): Neuplanungen, Wege, Amboss-Schläge */
  readonly stats = { replans: 0, paths: 0, strikes: 0, repaths: 0, ticks: 0 };
  /** Amboss-Schlag des Schmieds (Welt) – der Klang hängt daran */
  onStrike: ((x: number, y: number, z: number) => void) | null = null;

  constructor(readonly bp: IslandLifeBlueprint, readonly ox: number, readonly oz: number, private host: IslandLifeHost) {
    this.nav = new LifeNav(bp.nav);
    this.roster = rosterOf(bp);
    for (const z of bp.fillPopulation.zones) if (z.indoor) this.indoorZones.add(z.id);
    this.porters = new Porters(bp.fillPopulation.carry ?? [], ox, oz, host.ground, (f, x, z, yaw) => this.aim(f, x, z, yaw, 'carry', null, 0, false));
  }

  /**
   * 6.0: vorhandene Figuren übernehmen (Häfen leihen sich die Bewohner von Ankerglück, während die Stadt ruht: kein Speicher, keine neuen
   * Shader, alles vorgewärmt). Je Person die Figur ihrer Rolle, versetzt nach dem Startwert der Insel; ohne passende Figur bleibt der Platz leer.
   */
  adopt(pool: readonly { f: TownFolk; role: string }[], hour: number, weatherId: string, fury: number, max = 99) {
    const taken = new Set<TownFolk>(), n = pool.length;
    this.fill.length = 0; this.all.length = 0;
    // weniger Leute (Sparstufe): gleichmäßig aus allen Rollen, der erste Träger bleibt
    const R = this.roster.length, take = Math.min(R, max);
    for (const p of pool) p.f.stow();
    for (const ag of this.roster) {
      let got: TownFolk | null = null;
      if (Math.floor(((ag.index + R - 1) * take) / R) < Math.floor(((ag.index + R) * take) / R)) {
        const o = hashN(this.bp.seed, ag.def.role.length, 5) % Math.max(1, n);
        for (let k = 0; k < n && !got; k++) { const p = pool[(o + k) % n]; if (p.role === ag.def.role && !taken.has(p.f)) got = p.f; }
      }
      this.fill.push(got as TownFolk);
      if (got) { taken.add(got); this.all.push(got); }
    }
    this.alarm = false;
    this.resume(hour, weatherId, fury);
  }

  /** 6.0: geliehene Figuren zurückgeben (unsichtbar, ohne Last); die Stadt stellt sie bei `resume` wieder an ihre Plätze */
  release() {
    this.porters.reset();
    for (const f of this.all) f.stow();
    this.fill.length = 0; this.all.length = 0;
  }

  /** Figuren anlegen (Teilschritte für den Ladebildschirm; liefert den Fortschritt 0 … 1) */
  *build(hour: number, weatherId: string, fury: number): Generator<number> {
    const total = this.bp.heroNpcs.length + this.roster.length;
    let made = 0;
    this.weather = weatherMode(weatherId, fury);
    for (const h of this.bp.heroNpcs) {
      const def = TOWN_NPCS.find((d) => d.id === h.id);
      if (!def) continue;
      const seed = townSeed(this.bp.seed, h.id);
      let look = townLook(this.bp.seed, h.id, def.role);
      look = this.host.dress?.(h.id, look) ?? look;
      const f = new TownFolk(this.host.assets, look, this.host.ground, def.role, seed, this.host.outline, 1.05 + (seed % 7) * 0.03, true);
      f.townDef = def;
      f.station = { x: this.ox + h.work[0], z: this.oz + h.work[1], yaw: h.work[2] };
      this.heroes.push(f); this.all.push(f); this.heroDefs.push(h);
      this.host.add(f.char.holder);
      yield ++made / total;
    }
    for (const ag of this.roster) {
      const npc = ag.def.npc as NpcRole;
      const look = randomLook(lcg(ag.lookSeed), npc);
      look.height = ag.scale;
      look.hairColor = npcHair(ag.lookSeed);
      if (ag.def.role !== 'wache') {
        look.outfitColor = MUTED[ag.lookSeed % MUTED.length];
        look.coatColor = MUTED[(ag.lookSeed >>> 4) % MUTED.length];
        if (look.hat === 'kochmuetze' || look.hat === 'suedwester') look.hat = 'keiner';
        folkCloth(look, this.bp.seed, ag.index);
      }
      const f = new TownFolk(this.host.assets, look, this.host.ground, npc, ag.lookSeed, this.host.outline, ag.pace, false);
      this.fill.push(f); this.all.push(f);
      this.host.add(f.char.holder);
      yield ++made / total;
    }
    this.replan(hour, true);
  }

  /** Haupt-Figur nach Kennung */
  hero(id: string): TownFolk | null { return this.heroes.find((h) => h.townDef?.id === id) ?? null; }

  private wx(x: number) { return this.ox + x; }
  private wz(z: number) { return this.oz + z; }

  /** Uhrzeit und Wetter → Ziele aller Figuren (nur bei Wechsel des Abschnitts oder des Wetters) */
  private replan(hour: number, instant: boolean) {
    const h24 = ((hour % 24) + 24) % 24;
    const slot = Math.floor(((h24 - 6 + 24) % 24) / SLOT_HOURS);
    const key = `${slot}:${dayPhase(hour)}:${this.weather}:${h24 >= 7 && h24 < 19 ? 1 : 0}`;
    if (key === this.key && !instant) return;
    this.key = key;
    this.stats.replans++;
    this.night = h24 >= 20 || h24 < 6;
    // Haupt-Figuren: Arbeitsplatz oder trockener Platz an der Station
    for (let i = 0; i < this.heroes.length; i++) {
      const f = this.heroes[i], d = this.heroDefs[i];
      heroPlan(d.work, d.shelter, hour, this.weather, this.hp);
      const at = this.hp.at;
      this.aim(f, at[0], at[1], at[2], 'stand', this.hp.working ? WORK_CLIP[d.act] ?? null : null, 0, instant);
      f.setWeather(this.weather);
    }
    planPopulation(this.bp, this.roster, hour, this.weather, this.plan);
    if (instant) this.porters.reset();
    this.slot = slot;
    for (const ag of this.roster) this.assign(ag, instant);
  }
  private slot = 0;

  /** Ziel einer Person nach ihrem Plan */
  private assign(ag: FillAgent, instant: boolean) {
    const P = this.bp.fillPopulation, slot = this.slot;
    {
      const f = this.fill[ag.index], a = this.plan[ag.index];
      if (!f) return;
      f.setWeather(this.weather);
      // 6.0: Kistenträger – im Dienst führt ihn `Porters`; wird er abgelöst, bringt er zuerst seine Last ans Ziel
      if (ag.def.schedule.mittag.act === 'carry' && P.carry && ag.roleIndex < P.carry.length) {
        const r = ag.roleIndex;
        if (a.act === 'carry') {
          f.lamp(false); f.indoor = false; f.tgt.gn = 0;
          const on = this.porters.routes[r].f === f;
          if (!on) { const at = this.porters.startAt(r); this.aim(f, at[0], at[1], at[2], 'carry', null, 0, instant); }
          this.porters.begin(r, f);
          return;
        }
        if (!this.porters.end(r)) return;
      }
      f.lamp(this.night && ag.def.role === 'wache');
      let seatY = 0, work: string | null = null;
      if (a.act === 'sit' && a.seat >= 0) seatY = P.seatAnchors[a.seat].y;
      const zid = a.act === 'sit' && a.seat >= 0 ? P.seatAnchors[a.seat].zone : a.zone;
      f.indoor = !!zid && this.indoorZones.has(zid);
      if (a.act === 'work') work = WORK_CLIP[(a.zone && P.zones.find((z) => z.id === a.zone)?.clip) || (ag.def.role === 'dock' ? 'dock' : 'guard')];
      if (a.act === 'patrol') {
        this.loopAt[ag.index] = (hashN(this.bp.seed, ag.index, slot) % P.patrolLoops[a.loop].pts.length);
        const p = P.patrolLoops[a.loop].pts[this.loopAt[ag.index]];
        this.aim(f, p[0], p[1], 0, 'patrol', null, 0, instant);
        return;
      }
      // Gesprächsrunde: Mitte der Runde (Platz der Zone)
      const tg = f.tgt;
      if (a.act === 'talk' && a.zone) {
        const c = P.zones.find((z) => z.id === a.zone)!.spots[a.spot];
        tg.gx = this.wx(c[0]); tg.gz = this.wz(c[1]); tg.gn = a.groupSize;
      } else tg.gn = 0;
      this.aim(f, a.x, a.z, a.yaw, a.act === 'shelter' ? 'stand' : a.act, work, seatY, instant);
    }
  }

  /** Ziel setzen: sofort (Laden, Figur nicht zu sehen) oder als Weg über das Netz */
  private aim(f: TownFolk, lx: number, lz: number, yaw: number, act: LifeAct, work: string | null, seatY: number, instant: boolean) {
    const t = f.tgt, x = this.wx(lx), z = this.wz(lz);
    const same = Math.abs(t.x - x) < 0.05 && Math.abs(t.z - z) < 0.05 && t.act === act;
    t.x = x; t.z = z; t.yaw = yaw; t.act = act; t.work = (work as never) ?? null; t.seatY = seatY;
    if (instant) { f.placeAt(x, z, yaw, this.porch); return; }
    if (same && Math.hypot(f.x - x, f.z - z) < 0.5) { f.settle(); return; }
    const n = this.nav.path(f.x - this.ox, f.z - this.oz, lx, lz, this.tmpPath);
    for (let i = 0; i < n; i++) { this.tmpPath[i * 2] += this.ox; this.tmpPath[i * 2 + 1] += this.oz; }
    this.stats.paths++;
    if (n) f.goTo(this.tmpPath, n);
    else f.placeAt(x, z, yaw, this.porch);
  }

  /**
   * Ein Schritt: `hour` 0 … 24, Wetterkennung und Orkan-Stärke, Spielfigur zu Fuß (Welt, y = Fuß) mit Tempo, Kamera.
   */
  update(dt: number, hour: number, weatherId: string, fury: number, player: Vector3 | null, pSpeed: number, cam: Vector3) {
    const w = this.alarm ? 'orkan' : weatherMode(weatherId, fury);
    if (w !== this.weather) { this.weather = w; this.key = ''; }
    this.replan(hour, false);
    const P = this.bp.fillPopulation;
    // Gedränge: wer dreimal in Folge festhing, bekommt einen neuen Weg von seinem jetzigen Ort
    for (const f of this.all) {
      if (!f.wantsRepath) continue;
      f.wantsRepath = false;
      const t = f.tgt, n = this.nav.path(f.x - this.ox, f.z - this.oz, t.x - this.ox, t.z - this.oz, this.tmpPath);
      for (let i = 0; i < n; i++) { this.tmpPath[i * 2] += this.ox; this.tmpPath[i * 2 + 1] += this.oz; }
      this.stats.repaths++;
      if (n) f.goTo(this.tmpPath, n, true);
    }
    // Streifen: am Ziel den nächsten Punkt der Runde nehmen
    for (const ag of this.roster) {
      const f = this.fill[ag.index], a = this.plan[ag.index];
      if (!f || a.act !== 'patrol' || f.moving) continue;
      const pts = P.patrolLoops[a.loop].pts;
      if (Math.hypot(f.x - this.wx(pts[this.loopAt[ag.index]][0]), f.z - this.wz(pts[this.loopAt[ag.index]][1])) > 1.2) continue;
      this.loopAt[ag.index] = (this.loopAt[ag.index] + 1) % pts.length;
      const p = pts[this.loopAt[ag.index]];
      const t = f.tgt; t.act = 'patrol';
      const n = this.nav.path(f.x - this.ox, f.z - this.oz, p[0], p[1], this.tmpPath);
      for (let i = 0; i < n; i++) { this.tmpPath[i * 2] += this.ox; this.tmpPath[i * 2 + 1] += this.oz; }
      t.x = this.wx(p[0]); t.z = this.wz(p[1]); t.yaw = 0;
      if (n) f.goTo(this.tmpPath, n);
    }
    if (this.porters.routes.length) this.porters.update(this.porterFreed);
    const o = this.others, max = o.length / 5;
    for (const f of this.all) {
      if (!f.shown) continue;
      // Nachbarn im Umkreis (inklusive Spielfigur mit größerem Raum)
      let n = 0;
      if (player) { o[0] = player.x; o[1] = player.z; o[2] = 0; o[3] = 0; o[4] = SPACE.player; n = 1; }
      if (f.moving) for (const g of this.all) {
        if (g === f || !g.shown || n >= max) continue;
        const dx = g.x - f.x, dz = g.z - f.z;
        if (dx * dx + dz * dz > SPACE.look * SPACE.look) continue;
        const k = n * 5; o[k] = g.x; o[k + 1] = g.z; o[k + 2] = g.vx; o[k + 3] = g.vz; o[k + 4] = SPACE.npc; n++;
      }
      f.update(dt, player, pSpeed, o, n, Math.hypot(cam.x - f.x, cam.z - f.z));
      this.stats.ticks++;
    }
  }

  /** 6.0: Träger abgelöst (Last steht): jetzt nach seinem Plan weiter */
  private readonly porterFreed = (route: number) => {
    for (const ag of this.roster) if (ag.def.schedule.mittag.act === 'carry' && ag.roleIndex === route) { this.assign(ag, false); return; }
  };

  /**
   * 4.9.8b-MemOpt: nach einer Pause (Spieler auf hoher See, `SeaWorld.updateNpcs`) nahtlos weiter – jede Figur steht sofort dort, wo sie zur
   * jetzigen Weltzeit und beim jetzigen Wetter nach ihrem Tagesablauf sein soll (dieselbe Planung wie beim Laden, deterministisch).
   */
  resume(hour: number, weatherId: string, fury: number) {
    this.weather = weatherMode(weatherId, fury);
    this.key = '';
    this.replan(hour, true);
  }

  /**
   * Sichtbarkeit nach Abstand (Grafikstufe); im Haus Verschwundene bleiben verborgen. Wer im Innenraum an seinem Platz steht oder sitzt
   * (Taverne, Kathedrale, Schmiede), zeichnet nur bei Kamera näher als `INDOOR_SHOW` – von draußen liegt er hinter Mauern, kostete aber
   * Skinning und Zeichenaufrufe (im Orkan sitzt die halbe Stadt drinnen). Unterwegs bleibt jeder sichtbar, kein Aufploppen an der Tür.
   */
  cull(cam: Vector3, lim2: number) {
    const near2 = INDOOR_SHOW * INDOOR_SHOW;
    for (const f of this.all) {
      const h = f.char.holder;
      const d2 = (h.position.x - cam.x) ** 2 + (h.position.z - cam.z) ** 2;
      h.visible = f.shown && d2 < (f.indoor && !f.moving ? Math.min(lim2, near2) : lim2);
    }
  }

  /** Pegel des Lebens-Klangs (Markt, Hammer, Möwen, Taverne) für Uhrzeit und Wetter */
  audio(hour: number, out: LifeAudioLevels): LifeAudioLevels { return lifeAudioLevels(hour, this.weather, out); }

  /** Amboss-Schläge der Schmiede an den Klang koppeln (Figur mit Arbeit `hammer`) */
  wireStrikes() {
    for (let i = 0; i < this.heroes.length; i++) {
      if (this.heroDefs[i].act !== 'hammer') continue;
      this.heroes[i].onStrike = (f) => {
        this.stats.strikes++;
        if (!f.char.holder.visible) return;
        const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
        this.onStrike?.(f.x + fx * 0.7, f.y + 1, f.z + fz * 0.7);
      };
    }
  }

  dispose() {
    for (const f of this.all) f.dispose();
    this.all.length = 0; this.heroes.length = 0; this.fill.length = 0;
  }
}

