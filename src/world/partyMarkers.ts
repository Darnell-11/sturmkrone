// Phase 4.9 – Gruppenmitglieder in der Welt: pulsierende smaragdgrüne Marke auf Boden bzw. Wellen und die Ansichten (Lage über Kopf bzw. Mast,
// Name, Stufe, Rolle, Emblem) für die Namensschilder (`ui/partyPlates.ts`). Liest nur die Mitspieler-Darstellung (`MmoLive`) und die Gruppe
// des Clients; je Bild entsteht nichts Neues (vier Ansichten vorab). Die Marken zeichnet
// `vfx/groundSigns.ts` (gleiche Bodenzeichen wie Zielmarke und Breitseite, kein eigenes Netz).
import { Color } from 'three';
import { groundSigns, type GroundSign } from '../vfx/groundSigns';
import { PARTY_COLORS, PARTY_MARK, partyEmblem, partyRingRadius, plateLine } from '../data/partyMarks';
import type { MmoLive } from './mmoLive';

export interface PartyMarkHost {
  live(): MmoLive | null;
  waterY(x: number, z: number): number;
  /** Ort der Kamera (Entfernung der Schilder) */
  camPos(out: { x: number; y: number; z: number }): void;
}

/** Ansicht eines markierten Mitglieds (vorab angelegt, je Bild aufgefrischt) */
export interface PartyMarkView {
  id: string;
  name: string;
  /** „Stufe 12 · Kombo-DPS“ */
  line: string;
  emblem: string;
  /** Anker des Schilds in Weltkoordinaten (über dem Kopf bzw. dem Masttopp) */
  x: number; y: number; z: number;
  /** Entfernung zur Kamera (m) */
  dist: number;
  dom: 'land' | 'deck' | 'sea';
  /** Stand von Stufe und Rolle, aus dem `line` entstand (der Text entsteht nur bei Änderungen neu) */
  lvl: number;
  role: string;
}

const _cam = { x: 0, y: 0, z: 0 };

export class PartyMarkers {
  readonly views: PartyMarkView[] = [];
  /** gültige Ansichten in `views` (die übrigen sind frei) */
  count = 0;
  /** Marken am Boden bzw. auf den Wellen (`vfx/groundSigns.ts`) */
  private readonly rings: (GroundSign | null)[] = [];
  private readonly col = new Color(PARTY_COLORS.emerald);
  private t = 0;
  /** Zahlen für Prüfungen */
  readonly stats = { rings: 0, plates: 0 };

  constructor(private readonly host: PartyMarkHost) {
    for (let i = 0; i < PARTY_MARK.max; i++) {
      this.rings.push(null);
      this.views.push({ id: '', name: '', line: '', emblem: '', x: 0, y: 0, z: 0, dist: 0, dom: 'land', lvl: -1, role: '' });
    }
  }

  /** Je gezeichnetem Bild (Echtzeit): Ringe setzen, Ansichten für die Schilder auffrischen */
  render(frameDt: number, hidden: boolean) {
    this.t += frameDt;
    this.count = 0;
    const live = this.host.live();
    const c = live?.client, party = c?.party;
    if (!hidden && live && c && party) {
      this.host.camPos(_cam);
      for (const m of party.members) {
        if (m.id === c.id || this.count >= PARTY_MARK.max) continue;
        const r = c.remotes.get(m.id);
        if (!r || !r.live) continue;
        const v = this.views[this.count];
        let rx = 0, ry = 0, rz = 0, rad = 0;
        if (r.last.ride || r.last.dom === 'land') {
          const ch = live.rigOf(m.id);
          if (!ch || !ch.holder.visible) continue;
          const p = ch.holder.position;
          rx = p.x; ry = p.y + PARTY_MARK.liftLand; rz = p.z; rad = partyRingRadius(false, 0);
          v.x = p.x; v.y = p.y + PARTY_MARK.plateLand * (ch.holder.scale.y || 1); v.z = p.z;
          v.dom = r.last.ride ? 'deck' : 'land';
        } else {
          const e = live.shipOf(m.id);
          if (!e || !e.ship.model.group.visible) continue;
          const sh = e.ship, g = sh.model.group.position;
          rx = g.x; rz = g.z; ry = this.host.waterY(g.x, g.z) + PARTY_MARK.liftSea; rad = partyRingRadius(true, sh.cls.L);
          v.x = g.x; v.y = g.y + sh.model.deckY + sh.cls.mh + PARTY_MARK.plateMast; v.z = g.z;
          v.dom = 'sea';
        }
        const ph = this.t * PARTY_MARK.pulseW + this.count * 1.3;
        this.rings[this.count] = groundSigns().mark(this.rings[this.count], rx, ry, rz, rad, v.dom === 'sea', this.col, PARTY_MARK.opacity + Math.sin(ph) * PARTY_MARK.opacityAmp);
        v.id = m.id;
        if (v.name !== m.name) v.name = m.name;
        if (v.lvl !== m.level || v.role !== m.role) { v.lvl = m.level; v.role = m.role; v.line = plateLine(m.level, m.role); }
        const em = partyEmblem(m.spec, r.profile.base);
        if (v.emblem !== em) v.emblem = em;
        v.dist = Math.hypot(v.x - _cam.x, v.y - _cam.y, v.z - _cam.z);
        this.count++;
      }
    }
    for (let i = this.count; i < this.rings.length; i++) this.drop(i);
    this.stats.rings = this.count;
  }

  dispose() {
    for (let i = 0; i < this.rings.length; i++) this.drop(i);
    this.count = 0;
  }

  private drop(i: number) { const r = this.rings[i]; if (r) { groundSigns().close(r); this.rings[i] = null; } }
}
