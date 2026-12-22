// Etappe 5.0b · Der Hafenmeister als Figur im Holzstand am Hauptsteg: ein älterer Seebär im langen Rock mit Dreispitz und grauem Vollbart.
// Gleiche Figur-Technik wie die Stadtbewohner (`Character`, gleiche Programme, gleiche Kleidungsteile – keine neue Textur, kein Morph); Platz und
// Verhalten rein in `fleet/harborMasterSpot.ts`. Er schreibt am Tresen, schaut auf, sobald die Spielfigur näher als 5 m kommt, und zeigt einladend
// auf den Tresen. Er wird nur gezeichnet und bewegt, solange Ankerglück lebt (Inselleben nicht pausiert, Figuren-Sichtweite).

import type { Vector3 } from 'three';
import { defaultLook, type CharacterLook } from '../data/characterParts';
import type { CharacterAssets } from '../entities/character/assets';
import { Character } from '../entities/character/character';
import { HARBOR_MASTER, harborMasterPose, harborMasterStep, type HarborMasterMood } from '../fleet/harborMasterSpot';
import { NPC_LIFE } from '../data/characterRig';

/** Aussehen: Rock (lang), Dreispitz, grauer Vollbart – aus denselben Teilen wie die Bewohner der Stadt */
export function harborMasterLook(): CharacterLook {
  const l = defaultLook('pirat');
  l.gender = 'male';
  l.body = 'kraeftig';
  l.height = 1.0;
  l.skin = '#DDA77F';
  l.hair = 'm_rogue_crop' as CharacterLook['hair'];
  l.hairColor = '#8C8A88';
  l.beard = 'vollbart';
  l.outfit = 'weste';
  l.outfitColor = '#D8C8A8';
  l.accentColor = '#8A6A3A';
  l.pantsColor = '#2A2420';
  l.coat = 'lang';
  l.coatColor = '#1F3A5A';
  l.hat = 'dreispitz';
  l.hatColor = '#1E1A20';
  l.shoes = 'stiefel';
  l.shoesColor = '#2A1C12';
  l.scar = false; l.eyepatch = false; l.earring = true; l.scarf = false;
  return l;
}

const WRITE = 'Working_B', LOOK = 'Idle_A', POINT = 'Interact';

export class HarborMasterNpc {
  readonly char: Character;
  readonly x: number;
  readonly z: number;
  y = 0;
  /** Blickrichtung des Platzes (zur Gasse) */
  readonly homeYaw: number;
  /** Punkt vor dem Tresen (Welt): dort steht die Spielfigur zum Reden */
  readonly cx: number;
  readonly cz: number;
  private yaw: number;
  private mood: HarborMasterMood = 'write';
  private gestureLeft = 0;
  private cooldown = 4;
  private clip = '';
  private acc = 0;
  /** Zähler für Prüfungen */
  readonly stats = { looks: 0, gestures: 0, writes: 0 };

  constructor(assets: CharacterAssets, ox: number, oz: number, groundY: (x: number, z: number) => number, outline: boolean) {
    const p = harborMasterPose();
    this.x = ox + p.x; this.z = oz + p.z; this.cx = ox + p.cx; this.cz = oz + p.cz;
    this.homeYaw = this.yaw = p.yaw;
    const gy = groundY(this.x, this.z);
    this.y = Number.isFinite(gy) ? gy : p.y;
    this.char = new Character(assets, harborMasterLook(), outline);
    const life = NPC_LIFE.haendler;
    this.char.presence({ stance: life.stance, face: life.face, breath: life.breath });
    this.char.stepVol = 0;
    this.char.showLamp(false);
    this.char.place(this.x, this.y, this.z, this.yaw);
    this.play(WRITE, true);
  }

  get holder() { return this.char.holder; }
  get state(): HarborMasterMood { return this.mood; }

  /** Abstand der Spielfigur zum Tresen (für die Kontext-Taste) */
  counterDist(px: number, pz: number): number { return Math.hypot(px - this.cx, pz - this.cz); }

  private play(name: string, loop: boolean) {
    if (name === this.clip && loop) return;
    this.clip = name;
    this.char.playClip(name, { loop, fade: 0.45, onDone: loop ? undefined : () => { this.clip = ''; this.gestureLeft = 0; } });
  }

  /** Ein Schritt: `player` = Fußfigur (Welt) oder null; `camDist` drosselt die Animation wie bei den Bewohnern */
  update(dt: number, player: Vector3 | null, camDist: number) {
    const d = player ? Math.hypot(player.x - this.x, player.z - this.z) : 999;
    this.cooldown -= dt;
    if (this.gestureLeft > 0) this.gestureLeft -= dt;
    const st = harborMasterStep(this.mood, d, this.gestureLeft, this.cooldown);
    if (st.mood !== this.mood) {
      if (st.mood === 'look') this.stats.looks++;
      else if (st.mood === 'write') this.stats.writes++;
    }
    this.mood = st.mood;
    if (st.startGesture) {
      this.stats.gestures++;
      this.gestureLeft = 2.2;
      this.cooldown = HARBOR_MASTER.gestureCd;
      this.play(POINT, false);
    } else if (this.mood === 'look' || (this.mood === 'gesture' && this.gestureLeft <= 0)) {
      if (this.mood === 'gesture') this.mood = d <= HARBOR_MASTER.lookR ? 'look' : 'write';
      if (this.mood === 'look') this.play(LOOK, true);
    }
    if (this.mood === 'write') this.play(WRITE, true);
    // Körper: ruhig zur Spielfigur drehen (höchstens `turnMax` aus der Blickrichtung zum Steg), Kopf und Augen über das Rig
    let want = this.homeYaw;
    if (player && this.mood !== 'write') {
      const a = Math.atan2(player.x - this.x, player.z - this.z);
      let rel = a - this.homeYaw;
      rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      want = this.homeYaw + Math.max(-HARBOR_MASTER.turnMax, Math.min(HARBOR_MASTER.turnMax, rel));
      this.char.lookAt(player.x, player.y + 1.55, player.z);
    } else this.char.lookAt(null);
    let dy = want - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * Math.min(1, dt * 2.4);
    this.char.place(this.x, this.y, this.z, this.yaw);
    this.acc += dt;
    const every = camDist < 8 ? 0 : camDist < 22 ? 1 / 24 : camDist < 60 ? 1 / 12 : 1 / 6;
    if (this.acc >= every) { this.char.update(this.acc); this.acc = 0; }
  }

  dispose() { this.char.dispose(); }
}
