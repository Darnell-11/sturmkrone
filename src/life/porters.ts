/**
 * 6.0 – Kistenträger der Häfen (rein, ohne Netze): je Strecke (`CarryRoute`) sind drei Lasten unterwegs. An jedem Ende wartet eine, die dritte trägt
 * der Mann; am Ziel setzt er sie ab, nimmt die andere auf und geht zurück. Keine Last entsteht oder verschwindet vor den Augen des Spielers. Ruft
 * der Tagesablauf oder das Wetter ihn weg, bringt er seine Last zuerst ans Ziel.
 *
 * Bewegung und Clips gehören der Figur (`TownFolk`: `bend`), die Lage der getragenen Last dem Rig (`CharacterRig.carry`); hier stehen nur der
 * Ablauf und die Ablageplätze. Gezeichnet werden alle Lasten gemeinsam von `CargoView`.
 */
import type { CargoKind, CarryRoute } from './islandLifeBlueprint';
import type { TownFolk } from './townFolk';

/** Zeitpunkte im Bück-Clip (Anteil): Last am Boden, Hände lösen bzw. greifen, Last oben */
export const BEND = { reach: 0.4, hold: 0.52, up: 0.86, free: 0.68 } as const;
/** Maße der Lasten: Maßstab des Modells, halbe Breite und Höhe (m) */
export const CARGO_DIM: Record<CargoKind, { s: number; half: number; hh: number }> = {
  kiste: { s: 0.5, half: 0.235, hh: 0.225 },
  fass: { s: 0.48, half: 0.21, hh: 0.24 },
};

export interface CargoItem { kind: CargoKind; /** Ablageplatz (Welt, y = Boden) */ x: number; y: number; z: number; yaw: number; /** Träger, der sie gerade hält */ by: TownFolk | null }

type Phase = 'ruht' | 'geht' | 'drehtAb' | 'setztAb' | 'drehtAuf' | 'nimmtAuf';
export interface RouteState { route: CarryRoute; phase: Phase; /** Ende, an dem er steht bzw. zu dem er geht (0 Land, 1 Steg) */ end: 0 | 1; slots: [[number, number], [number, number]]; hand: number; slot: number; f: TownFolk | null; stop: boolean; trips: number }

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrap = (a: number) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));

export class Porters {
  readonly items: CargoItem[] = [];
  readonly routes: RouteState[] = [];

  constructor(routes: readonly CarryRoute[], private ox: number, private oz: number, private ground: { height(x: number, z: number): number }, /** Weg zum Ende einer Strecke (Inselkoordinaten) */ private walk: (f: TownFolk, x: number, z: number, yaw: number) => void) {
    for (const route of routes) {
      const b = this.items.length;
      for (const kind of route.loads) this.items.push({ kind, x: 0, y: 0, z: 0, yaw: 0, by: null });
      this.routes.push({ route, phase: 'ruht', end: 0, slots: [[b, b + 2], [b + 1, -1]], hand: -1, slot: 0, f: null, stop: false, trips: 0 });
    }
  }

  private place(r: RouteState, end: 0 | 1, slot: 0 | 1, item: number) {
    const s = (end ? r.route.b : r.route.a).slots[slot], it = this.items[item];
    it.x = this.ox + s[0]; it.z = this.oz + s[1]; it.yaw = s[2]; it.by = null;
    const y = this.ground.height(it.x, it.z);
    it.y = Number.isFinite(y) ? y : 0;
    r.slots[end][slot] = item;
  }

  /** Alles auf Anfang (Hafen wird geladen, niemand sieht hin): zwei Lasten an Land, eine auf dem Steg – jede zweite Strecke umgekehrt */
  reset() {
    this.routes.forEach((r, i) => {
      const b = i * 3, two = (i & 1) as 0 | 1, one = (1 - two) as 0 | 1;
      r.slots = [[-1, -1], [-1, -1]];
      this.place(r, two, 0, b); this.place(r, two, 1, b + 2); this.place(r, one, 0, b + 1);
      r.hand = -1; r.end = two; r.phase = 'ruht'; r.stop = false; r.trips = 0;
      r.f?.clearLoad();
      r.f = null;
    });
  }


  /** Standplatz am Anfang (Inselkoordinaten) */
  startAt(i: number) { const r = this.routes[i]; return r.end ? r.route.b.at : r.route.a.at; }

  /** Dienst beginnen (die Figur steht oder geht schon zum Standplatz `startAt`) */
  begin(i: number, f: TownFolk) { const r = this.routes[i]; r.f = f; r.stop = false; if (r.phase === 'ruht') r.phase = 'geht'; }

  /** Dienst beenden: true = sofort frei; false = bringt erst seine Last ans Ziel (danach meldet `update` ihn frei) */
  end(i: number): boolean {
    const r = this.routes[i];
    if (!r.f || r.phase === 'ruht') return true;
    if (r.phase === 'nimmtAuf' || r.phase === 'setztAb' || r.hand >= 0) { r.stop = true; return false; }
    r.f.clearLoad(); r.f = null; r.phase = 'ruht';
    return true;
  }

  /** Ein Schritt; ruft `freed` für jeden, dessen Dienst endete */
  update(freed: (route: number) => void) {
    for (let i = 0; i < this.routes.length; i++) {
      const r = this.routes[i], f = r.f;
      if (!f || r.phase === 'ruht') continue;
      const E = r.end ? r.route.b : r.route.a, c = f.char.rigX?.carry ?? null;
      if (f.addressed && r.phase !== 'setztAb' && r.phase !== 'nimmtAuf') continue;
      switch (r.phase) {
        case 'geht': {
          if (f.moving || f.act !== 'carry') break;
          if (Math.hypot(f.x - this.ox - E.at[0], f.z - this.oz - E.at[1]) > 1.1) { this.walk(f, E.at[0], E.at[1], E.at[2]); break; }
          if (r.hand >= 0) { r.slot = r.slots[r.end][0] < 0 ? 0 : 1; r.phase = 'drehtAb'; } else { r.slot = r.slots[r.end][1] >= 0 ? 1 : 0; r.phase = 'drehtAuf'; }
          break;
        }
        case 'drehtAb': case 'drehtAuf': {
          const s = E.slots[r.slot], yaw = Math.atan2(this.ox + s[0] - f.x, this.oz + s[1] - f.z);
          f.tgt.yaw = yaw;
          if (Math.abs(wrap(yaw - f.yaw)) > 0.1) break;
          const it = this.items[r.phase === 'drehtAb' ? r.hand : r.slots[r.end][r.slot]], d = CARGO_DIM[it.kind];
          if (c) {
            c.half = d.half; c.hh = d.hh; c.syaw = s[2]; c.sx = this.ox + s[0]; c.sz = this.oz + s[1];
            const y = this.ground.height(c.sx, c.sz);
            c.sy = (Number.isFinite(y) ? y : f.y) + d.hh;
          }
          r.phase = r.phase === 'drehtAb' ? 'setztAb' : 'nimmtAuf';
          f.bend();
          break;
        }
        case 'setztAb': {
          const p = f.bendAt;
          if (c) { c.u = 1 - smooth(0.06, BEND.reach, p); c.k = 1 - smooth(BEND.hold, BEND.free, p); }
          if (r.hand >= 0 && p >= BEND.reach + 0.04) { this.place(r, r.end, r.slot as 0 | 1, r.hand); r.hand = -1; f.burden = 1; r.trips++; }
          if (p < 1) break;
          if (c) c.k = 0;
          if (r.stop) { f.clearLoad(); r.f = null; r.phase = 'ruht'; r.stop = false; freed(i); break; }
          r.slot = 1 - r.slot;
          r.phase = 'drehtAuf';
          break;
        }
        case 'nimmtAuf': {
          const p = f.bendAt, id = r.hand >= 0 ? r.hand : r.slots[r.end][r.slot];
          if (c) { c.k = smooth(0.1, BEND.reach, p); c.u = smooth(BEND.hold, BEND.up, p); }
          if (r.hand < 0 && p >= BEND.reach + 0.04) { r.hand = id; r.slots[r.end][r.slot] = -1; this.items[id].by = f; }
          if (p < 1) break;
          if (c) { c.k = 1; c.u = 1; }
          f.burden = 0.86;
          r.end = (1 - r.end) as 0 | 1;
          const N = r.end ? r.route.b : r.route.a;
          r.phase = 'geht';
          this.walk(f, N.at[0], N.at[1], N.at[2]);
          break;
        }
      }
    }
  }
}
