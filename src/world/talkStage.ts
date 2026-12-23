// Update 6.0 · Gesprächs-Bühne: wer spricht mit der Spielfigur (Stadtleute, Hafenmeister am Tresen, Offiziere an Deck), wohin sie schauen, wessen
// Mund sich bewegt und welche Einstellung die Kamera zeigt. Die Einstellungen rechnet `graphics/talkCam.ts` rein aus den beiden Köpfen; hier
// kommen Figuren, Sichtprüfung und Schärfe dazu. Läuft im Zustand `pause`: Kampf und Fahrt stehen, Bewohner, Mannschaft, Seegang und Flammen leben
// weiter (`SeaWorld.dialogTick`).
import type { Object3D, PerspectiveCamera } from 'three';
import { Vector3 } from 'three';
import type { CrewDeck } from '../crew/crewDeck';
import { NPC_LIFE, type ExpressionId } from '../data/characterRig';
import type { Character } from '../entities/character/character';
import { crowdsFrame, inTheWay, planTalk, talkPose, TALK_CAM, type HeadPos, type TalkPose, type TalkSetup, type TalkShot, type TalkSight } from '../graphics/talkCam';
import type { TownFolk } from '../life/townFolk';
import type { LineCue } from '../story/dialog';
import type { HarborMasterNpc } from './harborMaster';

export interface TalkPartner {
  readonly char: Character;
  /** Grundneigung zu Gesten 0 … 1 */
  readonly gesture: number;
  /** ein Logikschritt: stehen bleiben und dem Gesicht der Spielfigur zuwenden (die Animation rechnet die Welt) */
  tick(dt: number, x: number, y: number, z: number): void;
  free(): void;
}

export function townPartner(n: TownFolk): TalkPartner {
  const life = NPC_LIFE[n.role];
  n.converse(true);
  return { char: n.char, gesture: life.gesture, tick: () => {}, free: () => { n.converse(false); n.char.lookAt(null); n.char.setMood(life.face, 0.8); } };
}
export function harborPartner(hm: HarborMasterNpc): TalkPartner {
  return { char: hm.char, gesture: 0.45, tick: () => {}, free: () => { hm.char.setMood(NPC_LIFE.haendler.face, 0.8); } };
}
/** Offizier an Deck: `CrewDeck.converse` hält ihn an und dreht ihn im Schiffsraum */
export function officerPartner(deck: CrewDeck, uid: string, char: Character): TalkPartner {
  return {
    char, gesture: 0.5,
    tick: (dt, x, y, z) => { deck.converse(uid, x, y, z, dt); },
    free: () => { deck.converse(null); char.setMood('hafen', 0.8); },
  };
}

export interface TalkStageHost {
  player(): Character | null;
  /** Spielfigur ruhig stehen lassen und zum Partner drehen */
  face(x: number, z: number, dt: number): void;
  aspect(): number;
  sight: TalkSight;
  /** einmal vor der Sichtprüfung: Umgebung sammeln (Schiffe, Bauten) */
  gather(): void;
  /** alle anderen Figuren in der Nähe */
  others(visit: (holder: Object3D) => void): void;
}

/** Kopfmitte einer Figur, ruhig nachgeführt: Atmen und Gesten bewegen die Kamera nicht, Haltungswechsel schon */
class CalmHead {
  readonly p: HeadPos = { x: 0, y: 0, z: 0 };
  private bone: Object3D | null = null;
  private of: Object3D | null = null;
  private readonly off = new Vector3();
  private readonly w = new Vector3();
  update(c: Character, dt: number): HeadPos {
    const h = c.holder;
    if (this.of !== h) { this.of = h; this.bone = h.getObjectByName('J_Bip_C_Head') ?? null; this.w.set(0, 0, 0); this.off.set(0, -1, 0); }
    if (this.bone) { h.updateWorldMatrix(true, false); this.bone.updateWorldMatrix(true, false); this.bone.getWorldPosition(this.w); this.w.y += 0.075; } else this.w.copy(h.position).y += 1.64;
    this.w.sub(h.position);
    if (this.off.y < 0) this.off.copy(this.w);
    else this.off.lerp(this.w, 1 - Math.exp(-1.6 * dt));
    this.p.x = h.position.x + this.off.x; this.p.y = h.position.y + this.off.y; this.p.z = h.position.z + this.off.z;
    return this.p;
  }
  reset() { this.of = null; }
}

/** Ausdruck im Gespräch: Entschlossenheit ohne die glühenden Augen des Kampfes */
const moodK = (m: ExpressionId): number => (m === 'entschlossen' ? 0.55 : m === 'schmerz' ? 0.7 : 0.95);

export class TalkStage {
  private partner: TalkPartner | null = null;
  private setup: TalkSetup | null = null;
  private tall = false;
  private shot: TalkShot = 'npc';
  private shotT = 0;
  /** Zeit seit Gesprächsbeginn (s) */
  private runT = 0;
  private side = 1;
  private readonly headN = new CalmHead();
  private readonly headS = new CalmHead();
  private readonly pose: TalkPose = { px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0, fov: 40 };
  private readonly look = new Vector3();
  /** Gesicht im Bild (Schärfe) und harter Schnitt in diesem Bild */
  readonly focus = new Vector3();
  cut = false;
  /** kurz nach einem Schnitt: die Schärfe springt mit, statt zu wandern */
  get sharp(): boolean { return this.stats.cuts > 0 && this.framed && this.shotT < 0.08; }
  /** Sichtfeld der Einstellung */
  fov = 40;
  readonly stats = { talks: 0, cuts: 0, hidden: 0, npc: '', self: '' };

  constructor(private readonly h: TalkStageHost) {}

  get on(): boolean { return !!this.partner; }
  get sight(): TalkSight { return this.h.sight; }
  get framed(): boolean { return !!this.partner && !!this.setup; }
  /** Köpfe der laufenden Einstellung, Seite der Kamera (wie in `talkPose`) und Kennung der Einstellung – Grundlage des Filmlichts (`talkLights.ts`) */
  get speaker(): HeadPos { return this.shot === 'npc' ? this.headN.p : this.headS.p; }
  get listener(): HeadPos { return this.shot === 'npc' ? this.headS.p : this.headN.p; }
  get camSide(): number { return (this.setup?.side ?? 1) * (this.shot === 'npc' ? 1 : -1); }
  get planKey(): string { return this.shot === 'npc' ? `${this.stats.talks}n` : `${this.stats.talks}s`; }

  /** `cam`: Kamera beim Ansprechen – auf ihrer Seite der Blickachse beginnt das Gespräch (die Fahrt führt nie um die Figuren herum) */
  begin(p: TalkPartner, cam: { x: number; z: number }) {
    if (this.partner) this.end();
    this.partner = p;
    this.setup = null;
    this.shot = 'npc';
    this.shotT = 0;
    this.runT = 0;
    this.cut = false;
    this.headN.reset(); this.headS.reset();
    {
      const me = this.h.player();
      if (me) {
        const s = me.holder.position, n = p.char.holder.position, ux = n.x - s.x, uz = n.z - s.z;
        this.side = (cam.x - s.x) * -uz + (cam.z - s.z) * ux >= 0 ? 1 : -1;
      }
    }
    this.stats.talks++;
    p.char.setMood('gespraech');
    this.h.player()?.setMood('gespraech');
  }

  /** Eine Zeile beginnt: Sprecher, Miene, Geste; der Mund läuft so lange, wie der Text erscheint */
  line(cue: LineCue, sec: number) {
    const p = this.partner, me = this.h.player();
    if (!p || !me) return;
    const who = cue.self ? me : p.char, other = cue.self ? p.char : me;
    other.talk(0);
    who.setMood(cue.mood ?? 'gespraech', moodK(cue.mood ?? 'gespraech'));
    who.talk(sec, cue.g ?? (cue.self ? 0.4 : p.gesture));
    this.to(cue.self ? 'self' : 'npc');
  }
  /** Der Text steht: Mund zu */
  hush() { this.partner?.char.talk(0); this.h.player()?.talk(0); }
  /** Antworten liegen offen: Gegenschuss auf den Kapitän, sein Gesicht zeigt, was die gewählte Antwort sagt */
  answers(mood: ExpressionId | undefined, turn: boolean) {
    const me = this.h.player();
    if (!this.partner || !me) return;
    if (turn) this.to('self');
    if (mood) me.setMood(mood, moodK(mood));
  }
  private to(s: TalkShot) {
    if (s === this.shot) return;
    this.shot = s;
    this.shotT = 0;
    if (this.setup) { this.cut = true; this.stats.cuts++; }
  }

  end() {
    const p = this.partner, me = this.h.player();
    this.partner = null;
    this.setup = null;
    if (p) { p.char.talk(0); p.free(); }
    if (me) { me.talk(0); me.lookAt(null); me.setMood('hafen', 0.8); }
  }

  tick(dt: number) {
    const p = this.partner, me = this.h.player();
    if (!p || !me) return;
    const a = me.holder.position, b = p.char.holder.position;
    p.tick(dt, a.x, a.y + 1.55, a.z);
    this.h.face(b.x, b.z, dt);
    me.lookAt(b.x, b.y + 1.55, b.z);
    me.update(dt);
  }

  /** Kamera des Gesprächs setzen; false = kein Gespräch */
  camera(cam: PerspectiveCamera, dt: number): boolean {
    const p = this.partner, me = this.h.player();
    if (!p || !me) return false;
    this.shotT += dt;
    this.runT += dt;
    const n = this.headN.update(p.char, dt), s = this.headS.update(me, dt), aspect = this.h.aspect(), tall = aspect < 0.8;
    if (!this.setup || tall !== this.tall) {
      this.tall = tall;
      this.h.gather();
      this.setup = planTalk(n, s, aspect, this.h.sight, this.side);
      const tag = (v: { kind: string; back: number }) => `${v.kind} ${v.back}`;
      this.stats.npc = tag(this.setup.npc); this.stats.self = tag(this.setup.self);
    }
    const sp = this.shot === 'npc' ? n : s, li = this.shot === 'npc' ? s : n;
    const q = talkPose(sp, li, this.shot, this.setup.side, this.setup[this.shot], aspect, this.shotT, this.pose);
    cam.position.set(q.px, q.py, q.pz);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look.set(q.lx, q.ly, q.lz));
    this.fov = q.fov;
    this.focus.set(sp.x, sp.y, sp.z);
    // Umstehende, die durchs Bild laufen oder in der Kamera stünden, sind für die Dauer des Gesprächs nicht zu sehen; im Blick der zuhörenden
    // Figur steht die Kamera in deren Kopf: dann auch sie nicht
    this.stats.hidden = 0;
    const settled = this.runT > TALK_CAM.blend * TALK_CAM.crowd;
    this.h.others((h) => {
      if (h === p.char.holder || h === me.holder || !h.visible) return;
      if (inTheWay(q, sp, h.position.x, h.position.z) || (settled && crowdsFrame(q, sp, aspect, h.position.x, h.position.z))) { h.visible = false; this.stats.hidden++; }
    });
    if (this.setup[this.shot].kind === 'blick') (this.shot === 'npc' ? me : p.char).holder.visible = false;
    return true;
  }
}
