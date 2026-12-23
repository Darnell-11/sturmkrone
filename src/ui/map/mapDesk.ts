// 6.0 – Kartenpult: verbindet das Kartenwerk mit dem laufenden Spiel. Hier (und nur hier) werden Weltzustand und Spielstand in das übersetzt, was
// Ortskarte, Seekarte, Minikarte und Kompass lesen; dazu gehört der eigene Wegpunkt samt Marke in der Welt. Zeichnen tun andere (`mapScreen.ts`,
// `../compass.ts`, `../minimap.ts`); das Spiel ruft je Bild `frame`, beim Druck auf M `open`.
import { Vector3, type Camera } from 'three';
import { fmtDist } from '../../core/format';
import { FACTIONS } from '../../data/factions';
import { MEGA_BY_ID, isMegaId } from '../../data/megaIslands';
import { KAISER_SPEC_BY_ID, isKaiserId } from '../../data/kaiserIslands';
import { TOWN_NPCS, VILLAGE_NPCS, type ShopKind, type TownNpcDef } from '../../data/quests';
import { REGIONS, type IslandDef } from '../../data/regions';
import { SITES } from '../../data/settlements';
import { SHIP_CLASSES } from '../../data/ships';
import type { SaveData } from '../../core/save/types';
import type { QuestSystem } from '../../story/questSystem';
import { harborMasterPose } from '../../fleet/harborMasterSpot';
import { raidEntry, type RaidWorldInfo } from '../../raid/raidCatalog';
import { siteOfKaiser } from '../../raid/raidSites';
import { isTravelPort } from '../../world/fastTravel';
import { styleOfDef } from '../../world/islandBlueprint';
import { chartLevel } from '../../world/mapDiscovery';
import type { SeaWorld } from '../../world/seaWorld';
import type { CompassPoi } from './compassLayout';
import { chartDataOf, chartIsleOf, toneOf } from './chartData';
import type { ChartData } from './chartArt';
import { glyphUrl } from './glyphs';
import type { PlanSource } from './islandPlan';
import { KIND_LABEL } from './mapDossier';
import { SEA_REGIONS, expeditionMarks, glowOf, raidMarks } from './mapLinks';
import type { Poi, PoiKind, ShapeLike, WorldMapData } from './mapMarks';
import type { MapLayers } from './chartLive';
import { MapService, type IslandPreview, type MapSource } from './mapService';
import type { PlanLive } from './planLive';
import { clampWaypoint, waypointReached, type Waypoint } from './waypoint';

export interface DeskHost {
  readonly world: SeaWorld;
  save(): SaveData | null;
  quests(): QuestSystem | null;
  /** Orientierungspunkte des Spiels (Feinde, Auftraggeber, Schlachten, Ereignisse, Gruppe …) */
  pois(): Poi[];
  target(): { x: number; z: number } | null;
  targetName(): string | undefined;
  raidInfo(): RaidWorldInfo | null;
  party(): WorldMapData['party'];
  /** Meldung an den Spieler */
  toast(text: string): void;
  persist(): void;
  /** Blätter, die keine Insel der offenen Welt sind (Belagerungsfestung im Raid-Planer); eigene Kennung wie `festung:albion`, sonst null */
  foreignPlan?(id: string): { stamp: string; source: () => PlanSource } | null;
}

const SHOP_POI: Record<ShopKind, PoiKind> = { harbor: 'harbormaster', tavern: 'tavern', smith: 'smith', market: 'trader', shrine: 'shrine', shipyard: 'yard' };
const SHOP_WORD: Record<ShopKind, string> = { harbor: 'Hafenkontor', tavern: 'Taverne', smith: 'Schmiede', market: 'Markt', shrine: 'Faji-Schrein', shipyard: 'Werft' };
/** Diese Zeichen setzt die Ortskarte selbst (mit Namen und Dienst) */
const OWN: ReadonlySet<PoiKind> = new Set<PoiKind>(['npc', 'quest', 'turnin', 'harbormaster', 'party']);
/** Takt der Orientierungspunkte (ms): Peilungen rechnet der Kompass je Bild aus den Weltlagen */
const POI_MS = 120;
const _v = new Vector3();

export class MapDesk {
  readonly service: MapService;
  private poiList: Poi[] = [];
  private poiAt = -1e9;
  private readonly bearings: CompassPoi[] = [];
  private readonly bearingPool: CompassPoi[] = [];
  private readonly shapes = new Map<string, ShapeLike>();
  private readonly nearIsles: IslandDef[] = [];
  private nearAt = -1e9;
  private hereId: string | null = null;
  private stampAt = -1e9;
  private stampVal = '';
  private layers: MapLayers | null = null;
  private wpIsle: IslandDef | null = null;
  private wpY = 0;
  private wpT = 0;
  private readonly roof = { y: 0, x0: 0, x1: 0 };
  private mark: { el: HTMLElement; name: HTMLElement; dist: HTMLElement; shown: boolean } | null = null;

  constructor(private readonly h: DeskHost, private readonly root: HTMLElement) {
    const src: MapSource = {
      planStamp: (id) => this.planStamp(id), planSource: (id) => this.planSource(id), chartStamp: () => this.chartStamp(), chartData: () => this.chart(),
    };
    this.service = new MapService(src);
  }

  /** Insel-Vorschau für andere Fenster (Raid-Planer): Küste, Berge, Wege, Mauern und Bauten, soweit vermessen; zwischengespeichert, siehe `IslandPreview` */
  islandPreview(id: string, w: number, h = w): IslandPreview | null { return this.service.preview(id, w, h); }

  // ---------- Quellen des Kartenwerks ----------

  private slot(id: string) { return this.h.world.mapSlots.find((s) => s.spec.def.id === id); }
  /** Belagerungs-Instanz dieser Insel (dann zeigt die Ortskarte die Festung, nicht die Insel der offenen Welt) */
  private siege(id: string) { const r = this.h.world.raid; return r && r.def.id === id && r.world ? r : null; }

  private planStamp(id: string): string | null {
    const f = this.h.foreignPlan?.(id);
    if (f) return f.stamp;
    const r = this.siege(id);
    if (r) return `raid:${r.session.state.ctx.seed}`;
    const s = this.slot(id);
    return s ? (s.detailDone ? `gebaut:${s.walk.blockers.length}` : 'roh') : null; // ein Überfall-Lager kommt und geht mit seinen Hindernissen
  }
  private planSource(id: string): PlanSource | null {
    const f = this.h.foreignPlan?.(id);
    if (f) return f.source();
    const w = this.h.world, s = this.slot(id), r = this.siege(id);
    if (!s) return null;
    const def = s.spec.def, walk = r ? r.world!.walk : s.walk, topo = w.topoOf(id), site = def.site ? SITES[def.site] : null;
    const reg = REGIONS.find((q) => q.id === def.region)?.name;
    return {
      def, walk, sub: r ? 'Belagerung' : reg && !KIND_LABEL[def.kind].includes(reg) ? `${KIND_LABEL[def.kind]} · ${reg}` : KIND_LABEL[def.kind],
      height: (x, z) => w.ground.islandHeight(walk, x, z, true, false),
      built: !!r || s.detailDone, site: r ? null : site, piers: r ? w.ground.piers : s.bp.piers, rifts: r ? [] : topo?.rifts ?? [],
      districts: r ? [] : (isMegaId(id) ? MEGA_BY_ID[id].districts : []), tone: toneOf(styleOfDef(def, REGIONS)),
    };
  }

  /** Küstenform einer Insel (für Minikarte und Seekarte) */
  readonly shape = (id: string): ShapeLike | undefined => {
    const r = this.siege(id);
    if (r) return r.world!.walk;
    let q = this.shapes.get(id);
    if (!q) { const s = this.slot(id); if (!s) return undefined; q = { x: s.spec.def.x, z: s.spec.def.z, base: s.walk.r, r: s.spec.def.r, coast: s.walk.coast }; this.shapes.set(id, q); }
    return q;
  };

  /** Die gewählten Ebenen der Seekarte (Machtgebiete und Seenamen stehen auf dem gemalten Blatt) */
  setLayers(l: MapLayers): void { this.layers = l; this.stampAt = -1e9; }
  private chartStamp(): string {
    const now = performance.now();
    if (now - this.stampAt > 900) {
      this.stampAt = now;
      const w = this.h.world, l = this.layers;
      this.stampVal = `${w.discovered.size}|${w.chartZones?.length ?? 0}|${l?.sectors !== false}|${l?.seas !== false}|${!!this.h.save()?.progress.allegiance?.horizon}`;
    }
    return this.stampVal;
  }
  private chartVal: { stamp: string; d: ChartData } | null = null;
  /** Daten des gemalten Blatts der Seekarte (neu nur bei verändertem Stempel: die offene Karte fragt beim Schieben je Bild) */
  chart(): ChartData {
    const stamp = this.chartStamp();
    if (this.chartVal?.stamp === stamp) return this.chartVal.d;
    const d = this.buildChart();
    this.chartVal = { stamp, d };
    return d;
  }
  private buildChart(): ChartData {
    const w = this.h.world, home = this.slot('ankerglueck')?.spec.def, l = this.layers;
    const isles = w.mapSlots.filter((s) => chartLevel(s.spec.def, w.discovered) !== 'hidden').map((s) => {
      const d = s.spec.def;
      return chartIsleOf(d, w.discovered.has(d.id), this.shape(d.id), w.topoOf(d.id), styleOfDef(d, REGIONS));
    });
    return chartDataOf(isles, { zones: w.chartZones, own: { x: home?.x ?? 0, z: home?.z ?? 0 }, seas: [...SEA_REGIONS], sectors: l?.sectors !== false, seaNames: l?.seas !== false, horizon: !!this.h.save()?.progress.allegiance?.horizon });
  }

  // ---------- Wo bin ich? ----------

  /** Insel, auf der, an der oder vor der man gerade steht (an Land großzügig, auf See nur innerhalb der Küstenlinie bzw. auf der Reede eines Hafens) */
  here(): string | null {
    const w = this.h.world, p = w.playerPos, foot = w.mode === 'foot';
    if (w.raid) return w.raid.def.id;
    const moored = !!w.ship?.moored;
    let best: string | null = null, bd = Infinity;
    for (const s of w.mapSlots) {
      const d = s.spec.def, q = Math.hypot(d.x - p.x, d.z - p.z) - d.r;
      if (q < bd && q < (foot || moored ? d.r * 0.55 + 70 : isTravelPort(d.kind) ? 45 : 0) && chartLevel(d, w.discovered) !== 'hidden') { bd = q; best = d.id; }
    }
    return best;
  }
  /** Ortskarte zuerst? An Land, am Steg und im Hafenbecken ja, draußen auf See nein */
  prefersLocal(): boolean { return this.here() !== null; }

  // ---------- Ortskarte: alles Lebendige ----------

  /** Dienste und Leute einer Siedlung: echte Standorte, solange sie dort stehen, sonst ihre festen Plätze */
  private folk(id: string, def: IslandDef, out: Poi[]): void {
    const w = this.h.world, qs = this.h.quests(), s = this.h.save();
    const list: readonly TownNpcDef[] = id === 'ankerglueck' ? TOWN_NPCS : VILLAGE_NPCS[id] ?? [];
    for (const n of list) {
      const at = w.npcPos(n.id) ?? (id === 'ankerglueck' ? { x: def.x + n.x, z: def.z + n.z } : null);
      if (!at) continue;
      const mark = qs?.available(n.id).length ? 'quest' as const : s?.progress.quests.some((p) => { const st = qs?.step(p.id); return st?.type === 'talk' && st.npc === n.id; }) ? 'turnin' as const : undefined;
      const kind: PoiKind = n.shop ? SHOP_POI[n.shop] : mark ?? 'npc';
      out.push({ x: at.x, z: at.z, kind, name: n.shop ? `${SHOP_WORD[n.shop]} · ${n.name}` : n.name, ...(n.shop && mark ? { badge: mark } : {}) });
    }
    if (id === 'ankerglueck') { const m = harborMasterPose(); out.push({ x: def.x + m.x, z: def.z + m.z, kind: 'harbormaster', name: 'Hafenmeister · Flotte & Werft' }); }
  }

  /** Gasthäuser und Märkte anderer Siedlungen: aus dem vermessenen Plan, also genau dort, wo das Haus steht */
  private houses(id: string, def: IslandDef, out: Poi[]): void {
    const plan = this.service.plan(id);
    if (!plan || id === 'ankerglueck') return;
    let inns = 0, mx = 0, mz = 0, mn = 0;
    for (const b of plan.buildings) {
      if (b.kind !== 'taverne' && b.kind !== 'markt' && b.kind !== 'schmiede') continue;
      let x = 0, z = 0; const n = b.poly.length / 2;
      for (let k = 0; k < b.poly.length; k += 2) { x += b.poly[k] / n; z += b.poly[k + 1] / n; }
      if (b.kind === 'markt') { mx += x; mz += z; mn++; } else if (inns++ < 4) out.push({ x: def.x + x, z: def.z + z, kind: b.kind === 'schmiede' ? 'smith' : 'tavern', name: b.kind === 'schmiede' ? 'Schmiede' : 'Gasthaus' });
    }
    if (mn) out.push({ x: def.x + mx / mn, z: def.z + mz / mn, kind: 'trader', name: 'Markt' });
  }

  /** Festungsziele: in der laufenden Belagerung die echten Marken, sonst die festen Plätze der Zitadelle */
  private targets(id: string, def: IslandDef, out: Poi[]): void {
    if (this.h.world.raid) return;
    const site = siteOfKaiser(id), e = raidEntry(id);
    if (site) {
      if (site.gate) out.push({ x: def.x + site.gate.x, z: def.z + site.gate.z, kind: 'gate', name: 'Seetor' });
      for (const b of site.batteries) out.push({ x: def.x + b.x, z: def.z + b.z, kind: 'battery', name: b.label });
      out.push({ x: def.x + site.arena.x, z: def.z + site.arena.z, kind: 'boss', name: isKaiserId(id) ? KAISER_SPEC_BY_ID[id].boss.name : e?.name ?? 'Endboss' });
    } else if (e) {
      // Außenposten: sein Platz steht fest, sobald das Lager einmal gebaut war; vorher das Zeichen in der Inselmitte
      const p = this.h.world.skirmish?.spots.get(id);
      out.push({ x: def.x + (p?.x ?? 0), z: def.z + (p?.z ?? 0), kind: 'raid', name: e.name });
      if (p) for (const t of p.towers) out.push({ x: def.x + t.x, z: def.z + t.z, kind: 'battery', name: 'Küstenturm' });
    }
  }

  /** Lebendiges einer Insel für die Ortskarte */
  local(id: string): PlanLive | null {
    const w = this.h.world, s = this.slot(id);
    if (!s) return null;
    const def = s.spec.def, R = def.r * 1.45 + 60, near = (x: number, z: number, k = 1) => Math.hypot(x - def.x, z - def.z) < R * k, p = w.playerPos, foot = w.mode === 'foot', pois: Poi[] = [];
    if (!w.raid) { this.folk(id, def, pois); this.houses(id, def, pois); }
    this.targets(id, def, pois);
    // Anleger: Stege derselben Pier zählen einmal; an Häfen führt die Schnellreise hierher
    const port = isTravelPort(def.kind), seen: { x: number; z: number }[] = [];
    if (!w.raid) for (const q of s.bp.piers) {
      const a = Math.hypot(q.ax - def.x, q.az - def.z) > Math.hypot(q.bx - def.x, q.bz - def.z), x = a ? q.ax : q.bx, z = a ? q.az : q.bz;
      if (seen.some((o) => Math.hypot(o.x - x, o.z - z) < 24)) continue;
      seen.push({ x, z });
      pois.push({ x, z, kind: 'pier', name: port ? 'Anleger · Schnellreise-Hafen' : 'Anleger' });
      if (port && id !== 'ankerglueck' && seen.length === 1) pois.push({ x: a ? q.bx : q.ax, z: a ? q.bz : q.az, kind: 'harbormaster', name: 'Hafenkontor' });
    }
    const sh = w.ship;
    if (sh && near(sh.x, sh.z, 1.25)) pois.push({ x: sh.x, z: sh.z, kind: 'ship', name: `Dein Schiff · ${SHIP_CLASSES[this.h.save()?.ship.tier ?? 0]?.n ?? 'Schiff'}` });
    for (const d of w.life?.digs ?? []) if (d.island === id) pois.push({ x: d.x, z: d.z, kind: 'chest', name: 'Vergrabener Schatz' });
    const hc = w.treasureSpot;
    if (hc && near(hc.x, hc.z)) pois.push({ x: hc.x, z: hc.z, kind: 'chest', name: 'Schatztruhe' });
    const site = pois.some((q) => q.kind === 'gate');
    for (const q of this.pois()) if (!OWN.has(q.kind) && near(q.x, q.z) && !(site && Math.hypot(q.x - def.x, q.z - def.z) < 1.5)) pois.push(q);
    const t = this.h.target(), wp = this.waypoint;
    return {
      ox: def.x, oz: def.z, player: { x: p.x, z: p.z, heading: p.heading }, view: w.cameraYaw, foot, pois, target: t && near(t.x, t.z, 1.4) ? t : null, targetName: this.h.targetName(),
      waypoint: wp && near(wp.x, wp.z, 1.4) ? wp : null, party: (this.h.party() ?? []).filter((m) => near(m.x, m.z)),
    };
  }

  // ---------- Seekarte: Ergänzungen zu den Weltdaten des Spiels ----------

  world(base: WorldMapData): WorldMapData {
    const w = this.h.world, s = this.h.save(), info = this.h.raidInfo(), home = this.slot('ankerglueck')?.spec.def ?? { x: 0, z: 0 };
    // während einer Belagerung ist die offene Welt nur beiseitegestellt: auf der Seekarte bleibt sie vollständig
    if (w.raid) base.islands = this.allDefs().filter((d) => chartLevel(d, w.discovered) !== 'hidden');
    base.markers.waypoint = this.waypoint;
    base.shape = this.shape;
    base.owner = (d) => w.ownerFaction(d);
    base.seas = [...SEA_REGIONS];
    base.expeditions = expeditionMarks(s?.armada, Date.now(), { x: home.x, z: home.z }, this.allDefs());
    base.raids = info ? raidMarks(info, (id) => this.slot(id)?.spec.def) : [];
    base.glow = glowOf(w.biolum.areas());
    base.targetName = this.h.targetName();
    return base;
  }
  private defs: IslandDef[] | null = null;
  private allDefs(): IslandDef[] { return (this.defs ??= this.h.world.mapSlots.map((s) => s.spec.def)); }

  // ---------- Wegpunkt ----------

  get waypoint(): Waypoint | null { return this.h.save()?.world.waypoint ?? null; }
  setWaypoint(w: Waypoint | null): void {
    const s = this.h.save();
    if (!s) return;
    s.world.waypoint = w ? { ...clampWaypoint(w.x, w.z), ...(w.name ? { name: w.name } : {}) } : null;
    this.wpT = 0; this.wpIsle = null;
    this.h.persist();
  }

  /** Marke in der Welt: goldgefasstes Zeichen mit Name und Entfernung, genau über dem Punkt */
  private showMark(cam: Camera | null, dt: number): void {
    const wp = cam ? this.waypoint : null, w = this.h.world;
    let on = !!wp && !!cam;
    if (on && wp && cam) {
      const p = w.playerPos, foot = w.mode === 'foot', dist = Math.hypot(wp.x - p.x, wp.z - p.z);
      this.wpT -= dt;
      if (this.wpT <= 0) {
        this.wpT = 0.5;
        this.wpIsle = this.allDefs().find((d) => Math.hypot(d.x - wp.x, d.z - wp.z) < 1.5) ?? null;
        const g = w.ground.height(wp.x, wp.z);
        this.wpY = Math.max(0, Number.isFinite(g) ? g : 0);
        this.measureRoof();
      }
      const isle = this.wpIsle;
      // Ein Wegpunkt auf der Inselmitte gilt vor der Küste als erreicht, jeder andere erst am Punkt selbst
      if (isle && !foot ? dist < isle.r + 150 : waypointReached(wp, p.x, p.z, foot)) { this.h.toast(wp.name ? `Wegpunkt erreicht: ${wp.name}.` : 'Wegpunkt erreicht.'); this.setWaypoint(null); on = false; }
      else {
        _v.set(wp.x, this.wpY + (foot ? 2.6 : 9) + Math.min(60, dist * 0.02), wp.z).project(cam);
        on = _v.z < 1 && Math.abs(_v.x) < 1 && Math.abs(_v.y) < 1.1;
        if (on) {
          const m = (this.mark ??= this.buildMark()), t = fmtDist(dist), name = wp.name ?? 'Wegpunkt';
          if (m.dist.textContent !== t) m.dist.textContent = t;
          if (m.name.textContent !== name) m.name.textContent = name;
          const x = ((_v.x + 1) / 2) * innerWidth, y0 = ((1 - _v.y) / 2) * innerHeight, y = x > this.roof.x0 && x < this.roof.x1 ? Math.max(y0, this.roof.y) : y0;
          m.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
        }
      }
    }
    if (this.mark && on !== this.mark.shown) { this.mark.shown = on; this.mark.el.style.display = on ? '' : 'none'; }
  }
  /** Unterkante von allem, was oben in der Mitte steht (Kompass, Sektor-Einblendung, Bossbalken, Meldungen): darunter bleibt die Marke frei. Zweimal je Sekunde gemessen */
  private measureRoof(): void {
    const roof = this.roof, h = this.mark?.shown ? this.mark.el.offsetHeight : 84;
    let y = 0, x0 = innerWidth, x1 = 0;
    for (const e of this.root.querySelectorAll<HTMLElement>('.hud-tc > *, .hud-notice > *')) {
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom > innerHeight * 0.5 || +getComputedStyle(e).opacity < 0.1) continue;
      y = Math.max(y, r.bottom); x0 = Math.min(x0, r.left); x1 = Math.max(x1, r.right);
    }
    roof.y = y > 0 ? y + 4 + h : 0; roof.x0 = x0 - 50; roof.x1 = x1 + 50;
  }
  private buildMark() {
    const el = document.createElement('div'), img = document.createElement('img'), name = document.createElement('b'), dist = document.createElement('span');
    el.className = 'wpmark'; el.style.display = 'none'; img.src = glyphUrl('waypoint'); img.alt = '';
    el.append(name, dist, img); this.root.appendChild(el);
    return { el, name, dist, shown: false };
  }

  // ---------- je Bild ----------

  /** Orientierungspunkte (höchstens alle 120 ms neu gesammelt) */
  pois(): Poi[] {
    const now = performance.now();
    if (now - this.poiAt > POI_MS) { this.poiAt = now; this.poiList = this.h.pois(); }
    return this.poiList;
  }

  /** Peilungen für den Kompass: Objekte werden wiederverwendet */
  compass(): readonly CompassPoi[] {
    const w = this.h.world, pos = w.playerPos, foot = w.mode === 'foot', out = this.bearings;
    out.length = 0;
    const add = (x: number, z: number, kind: PoiKind, name?: string, color?: string) => {
      const n = out.length, q = (this.bearingPool[n] ??= { bearing: 0, dist: 0, kind }), dx = x - pos.x, dz = z - pos.z;
      q.bearing = Math.atan2(dx, dz); q.dist = Math.hypot(dx, dz); q.kind = kind; q.name = name; q.color = color;
      out.push(q);
    };
    for (const p of this.pois()) {
      const d = Math.hypot(p.x - pos.x, p.z - pos.z);
      // an Land zählen Gegner und Bewohner nur in der Nähe, auf See Grenzfestungen erst ab Sichtweite; die Gruppe steht immer da
      if (p.kind !== 'party') { if (foot ? d > (p.kind === 'enemy' ? 70 : 400) || (p.kind === 'npc' && d > 26) : (p.kind === 'fort' && d > 2600) || (p.kind === 'citadel' && d > 6500)) continue; }
      add(p.x, p.z, p.kind, p.name, p.color);
    }
    if (foot) {
      const sh = w.ship, d = sh ? Math.hypot(sh.x - pos.x, sh.z - pos.z) : 0;
      if (sh && d > 22 && d < 900) add(sh.x, sh.z, 'ship', 'Dein Schiff');
    } else {
      for (const e of w.enemyShips) if (!e.ally && Math.hypot(e.x - pos.x, e.z - pos.z) < 300) add(e.x, e.z, e.legend ? 'boss' : 'enemy');
      this.isles(pos.x, pos.z);
      for (const d of this.nearIsles) { const f = w.ownerFaction(d); add(d.x, d.z, 'isle', d.name, f ? FACTIONS[f].color : undefined); }
    }
    const t = this.h.target(), wp = this.waypoint;
    if (t) add(t.x, t.z, 'target', this.h.targetName());
    if (wp) add(wp.x, wp.z, 'waypoint', wp.name ?? 'Wegpunkt');
    return out;
  }
  /** die vier nächsten kartierten Inseln (zweimal je Sekunde neu gesucht) */
  private isles(x: number, z: number): void {
    const now = performance.now(), w = this.h.world;
    if (now - this.nearAt < 500) return;
    this.nearAt = now; this.nearIsles.length = 0;
    const at: number[] = [];
    for (const d of this.allDefs()) {
      if (d.skerry || !w.discovered.has(d.id)) continue;
      const q = Math.hypot(d.x - x, d.z - z) - d.r;
      if (q > 3600) continue;
      let k = at.length; while (k > 0 && at[k - 1] > q) k--;
      if (k < 4) { at.splice(k, 0, q); this.nearIsles.splice(k, 0, d); if (at.length > 4) { at.pop(); this.nearIsles.pop(); } }
    }
  }

  /** Je gezeichnetem Bild: Karten in Häppchen vorbereiten, Weltmarke führen. `play` = Spiel läuft und zeigt sein HUD */
  frame(dt: number, play: boolean, cam: Camera, w = innerWidth, h = innerHeight): void {
    if (play) {
      const now = performance.now();
      if (now - this.hereAt > 700) {
        this.hereAt = now; this.hereId = this.h.world.raid ? this.h.world.raid.def.id : this.closest();
        this.service.setPort(...this.portOf(w, h));
      }
      this.service.tick(1.1, this.hereId, this.h.world.threat < 0.12);
    }
    this.service.previewTick(play ? 1.1 : 4);
    this.showMark(play ? cam : null, dt);
  }
  private hereAt = -1e9;
  /** Insel, deren Plan als Nächstes gebraucht wird: großzügiger als `here`, damit das Blatt beim Landgang fertig ist */
  private closest(): string | null {
    const w = this.h.world, p = w.playerPos;
    let best: string | null = null, bd = 420;
    for (const s of w.mapSlots) { const d = s.spec.def, q = Math.hypot(d.x - p.x, d.z - p.z) - d.r; if (q < bd && w.discovered.has(d.id)) { bd = q; best = d.id; } }
    return best;
  }
  /** Größe der Kartenfläche schon vor dem Öffnen: dieselben Maße wie `map.css` (Kopfleiste und Seitenspalte abgezogen) */
  private portOf(w: number, h: number): [number, number, number] {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, dpr = devicePixelRatio || 1;
    if (this.port && this.port.w === w && this.port.h === h && this.port.rem === rem) return [this.port.cw, this.port.ch, dpr];
    if (w < 1000 || h < 520) return [w, h - Math.round(3.05 * rem), dpr];
    return [w - Math.round(w <= 1500 ? 18.5 * rem : Math.max(17.5 * rem, Math.min(21 * rem, w))), h - Math.round(3.9 * rem), dpr];
  }
  private port: { w: number; h: number; rem: number; cw: number; ch: number } | null = null;
  /** Echte Maße der zuletzt offenen Karte merken (dann passt die Vorarbeit auf den Bildpunkt) */
  notePort(cw: number, ch: number): void { this.port = { w: innerWidth, h: innerHeight, rem: parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, cw, ch }; }
  dispose(): void { this.service.dispose(); this.mark?.el.remove(); this.mark = null; }
}
