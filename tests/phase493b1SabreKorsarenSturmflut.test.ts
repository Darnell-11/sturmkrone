// Patch 4.93B-1 – Schwertkämpfer-Spezialisierung 1: Säbel „Korsaren-Sturmflut“ (Kombo-DPS). Zeitachsen der Kino-Regie, 6-Stufen-Speed-Kombo,
// Passiv „Gezeiten-Rhythmus“ mit Gischt-Sicheln, Gezeiten-Parade (Stahl auf Stahl, Krit-Konter, 0,06 s), Korsaren-Finte, Sturmschritt-Stich,
// Ultimate „Sturmflut der Hundert Schnitte“ (sieben Teleport-Schnitte, 4-Takt-Klingen-Stakkato, Landung hinter dem Ziel, Akt 3 von der Gegenseite
// der Zone), Übertragung an Mitspieler, Klang-Vertrag (12 Effekte + Sprachzeile, −14 LUFS, Rückfall-Synthese) und das Kit auf Abruf.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ActionCombatEngine, createFighter, makeInput,
  type ActionBody, type ActionInput, type ActionTarget, type ActionWorld, type HitContext,
} from '../src/combat/actionCombatEngine';
import { ACTION_STYLES, type ActionHit, type ActionMove } from '../src/data/actionStyles';
import {
  SABRE_COMBO, SABRE_DASH, SABRE_FEINT, SABRE_FORM_CD, SABRE_KIT, SABRE_RHYTHM, SABRE_SFX, SABRE_SOUNDS, SABRE_TUNING, SABRE_VOICE, SAEBEL_FORMS,
  SAEBEL_LIGHT, danceRate,
} from '../src/data/sabreForms';
import {
  DIRECTOR, DIRECTOR_TIMELINES, MANGA_SEQUENCES, SABRE_COLORS, SABRE_ULT, autoActionOf, directorActionOfAct, isSabreStyle, mangaMs, ultimateActionOf,
} from '../src/graphics/endgameDirector';
import { ULTIMATE_CINEMATICS, UltimateCinematics, awayYaw, makeAnchors, reachTarget, type CineCam } from '../src/graphics/ultimateCinematics';
import { ULTIMATES } from '../src/data/cataclysms';
import { cleanAct } from '../src/net/mmoProtocol';
import { BANK_PRELOAD, resolveSound } from '../src/audio/AudioSampleBank';
import { BELL_SOUNDS, classSounds } from '../src/audio/audio';
import { GLB_MODELS, SABRE_KIT_MODELS, START_MODELS } from '../src/entities/character/gear/glbGear';
import { CORE_VFX_FILES, VFX_MESH_FILES } from '../src/graphics/vfxMeshes';

const DT = 1 / 60;
const src = (p: string) => readFileSync(`src/${p}`, 'utf8');

// ---------------------------------------------------------------------------------------------------------------
// Spielzeug-Welt der Engine: ebener Boden, Gegner als Kreise, jeder Treffer mit Krit-Kennzeichen
// ---------------------------------------------------------------------------------------------------------------

interface Foe { id: string; x: number; y: number; z: number; yaw: number; radius: number; alive: boolean; attacking: boolean; hits: number }

class World implements ActionWorld {
  foes: Foe[] = [];
  log: { id: string; move: string; h: ActionHit; crit: number }[] = [];
  foe(x: number, z: number, o: Partial<Foe> = {}): Foe {
    const f: Foe = { id: `f${this.foes.length}`, x, y: 0, z, yaw: Math.PI, radius: 0.45, alive: true, attacking: false, hits: 0, ...o };
    this.foes.push(f);
    return f;
  }
  height(): number { return 0; }
  move(b: ActionBody, dx: number, dz: number): void { b.x += dx; b.z += dz; }
  teleport(b: ActionBody, x: number, z: number): boolean { b.x = x; b.z = z; return true; }
  targets(x: number, z: number, r: number, out: ActionTarget[]): number {
    let n = 0;
    this.foes.forEach((f, i) => {
      if (n >= out.length || !f.alive || Math.hypot(f.x - x, f.z - z) > r + f.radius) return;
      const t = out[n++];
      t.id = f.id; t.x = f.x; t.y = f.y; t.z = f.z; t.radius = f.radius; t.height = 1.8; t.yaw = f.yaw;
      t.alive = f.alive; t.airborne = false; t.mass = false; t.broken = false; t.boss = false; t.elite = false; t.attacking = f.attacking; t.ref = i;
    });
    return n;
  }
  hit(t: ActionTarget, h: ActionHit, m: ActionMove, c: HitContext): number {
    const f = this.foes[t.ref];
    f.hits++;
    this.log.push({ id: f.id, move: m.id, h, crit: c.crit });
    return 1;
  }
  drag(): void {}
  shoot(): void {}
}

function setup() {
  const w = new World();
  const eng = new ActionCombatEngine(createFighter('saebel-test', 'saebel'));
  eng.setClass(10, true);
  return { w, eng, inp: makeInput(), f: eng.f };
}

function tick(eng: ActionCombatEngine, w: World, inp: ActionInput, press: Partial<ActionInput> = {}) {
  Object.assign(inp, { light: false, heavy: false, jump: false, dash: false, skill: 0, blockPressed: false, awaken: false, aura: false }, press);
  eng.step(inp, w, DT);
  return eng.events;
}

/** Ereignisse über n Schritte (Name je Ereignis) */
function events(eng: ActionCombatEngine, w: World, inp: ActionInput, n: number, press: Partial<ActionInput> = {}): string[] {
  const seen: string[] = [];
  for (let i = 0; i < n; i++) { const ev = tick(eng, w, inp, i === 0 ? press : {}); for (let k = 0; k < ev.n; k++) seen.push(ev.items[k].type); }
  return seen;
}

// ---------------------------------------------------------------------------------------------------------------

describe('Kino-Regie des Säbels: zehn Formen, Kombo-Finisher, Ultimate', () => {
  it('Formen I – X als Regie-Aktionen (IV – X mit Impact-Frame 70 – 180 ms), Stufe 6 als Kombo-Finisher, Sturmflut als Ultimate', () => {
    for (let s = 1; s <= 10; s++) {
      const tl = DIRECTOR_TIMELINES[`saebel.k${s}` as keyof typeof DIRECTOR_TIMELINES];
      expect(tl, `saebel.k${s}`).toBeTruthy();
      expect(tl.style).toBe('saebel');
      expect(tl.slot).toBe(s);
      expect(tl.t1).toBeLessThan(tl.t2);
      expect(tl.t2).toBeLessThanOrEqual(tl.total);
      if (s >= 4) { expect(tl.impactMs, tl.id).toBeGreaterThanOrEqual(DIRECTOR.impactMin); expect(tl.impactMs, tl.id).toBeLessThanOrEqual(DIRECTOR.impactMax); }
      expect(directorActionOfAct({ t: 'art', style: 'saebel', slot: s, el: '' })).toBe(tl.id);
    }
    expect(DIRECTOR_TIMELINES['saebel.k7'].label).toBe('Gezeiten-Parade');
    expect(autoActionOf('saebel')).toEqual({ id: 'saebel.l6', stage: 6 });
    expect(DIRECTOR_TIMELINES['saebel.l6'].kind).toBe('auto');
    expect(directorActionOfAct({ t: 'swing', style: 'saebel', slot: 0, el: '', n: 6 })).toBe('saebel.l6');
    expect(directorActionOfAct({ t: 'swing', style: 'saebel', slot: 0, el: '', n: 3 })).toBeNull();
    expect(ultimateActionOf('sevenSeas')).toBe('saebel.u');
    expect(DIRECTOR_TIMELINES['saebel.u'].kind).toBe('ultimate');
    expect(isSabreStyle('saebel')).toBe(true);
    expect(isSabreStyle('sturmfaust')).toBe(false);
  });

  it('4-Beat-Manga-Tusche (4.93B-1-Overhaul): je 90 ms diagonal links, diagonal rechts, waagerecht, X – Tiefschwarz, Papierweiß, Azur', () => {
    const q = MANGA_SEQUENCES['saebel.u'];
    expect(q.id).toBe('klingenStakkato');
    expect(q.beats.map((b) => b.ms)).toEqual([90, 90, 90, 90]);
    expect(q.beats.map((b) => b.cut)).toEqual(['diagL', 'diagR', 'horiz', 'cross']);
    expect(mangaMs(q)).toBe(360);
    expect(q.signal.toUpperCase()).toBe('#00E5FF');
    expect(SABRE_COLORS.ink.toUpperCase()).toBe('#050508');
    expect(SABRE_COLORS.color.toUpperCase()).toBe('#00E5FF');
    expect(DIRECTOR_TIMELINES['saebel.u'].impactMs).toBe(360);
    // die vier Schnitt-Striche zeichnet das Overlay als SVG-Linien (kein WebGL-Shader)
    expect(src('ui/animeImpactOverlay.ts')).toMatch(/cut/);
    expect(src('ui/css/hud.css')).toMatch(/c-diagL[\s\S]*c-diagR[\s\S]*c-horiz[\s\S]*c-cross/);
  });

  it('Sturmflut-Zeitplan (4.93B-1-Overhaul): sieben aufsteigende Schnitte in Akt II, der X-Kreuzschnitt ist der Treffermoment; Landung nach der Tusche, Klick vor dem Ende', () => {
    const U = SABRE_ULT, d = ULTIMATE_CINEMATICS.sevenSeas;
    expect(U.cuts).toHaveLength(7);
    for (let i = 1; i < 7; i++) expect(U.cuts[i]).toBeGreaterThan(U.cuts[i - 1]);
    expect(U.vanish).toBeCloseTo(1.65, 6);
    expect(U.cuts[0]).toBeGreaterThan(U.vanish);
    const total = d.dur[0] + d.dur[1] + d.dur[2];
    expect(total).toBeCloseTo(5.2, 5);
    expect(d.dur[0]).toBeCloseTo(1.65, 5);
    // der X-Kreuzschnitt nach den sieben Schnitten ist der Treffermoment (Beginn von Akt III)
    expect(U.strike).toBeCloseTo(d.dur[0] + d.dur[1], 5);
    expect(U.strike).toBeGreaterThan(U.cuts[6]);
    // Landung erst nach der Manga-Tusche, Rückstecken 0,65 s, Klick vor dem Ende
    expect(U.appear).toBeCloseTo(U.manga[1], 6);
    expect(U.sheathFrom + U.sheathDur).toBeCloseTo(U.click, 6);
    expect(U.click).toBeLessThan(total);
    // Landung knapp außerhalb der Zone: die Wunden brechen hinter dem Kapitän auf, nicht in ihm
    expect(U.landBehind).toBeGreaterThan(U.radius);
    expect(ULTIMATES.saebel!.ultimate!.kind).toBe('sevenSeas');
    expect(ULTIMATES.saebel!.ultimate!.color.toUpperCase()).toBe('#00E5FF');
  });

  it('Akt I in drei Einstellungen (4.93B-1-Overhaul): Hero-Untersicht 42° mit 15° Dutch-Tilt, 180°-Iai-Orbit, Tsuba-Zoom 36°; Hand am Säbelgriff', () => {
    const d = ULTIMATE_CINEMATICS.sevenSeas;
    const ch = d.kino!.charge!;
    expect(ch).toHaveLength(3);
    expect(ch[0].to.fov).toBe(42);
    expect(ch[0].to.roll).toBeCloseTo((15 * Math.PI) / 180, 2);
    expect(ch[0].to.dy).toBeLessThan(0);
    expect(ch[2].to.fov).toBe(36);
    expect(ch[2].to.at).toBe('hand');
    expect(ch[1].to.az - ch[1].from.az).toBeCloseTo(Math.PI, 5);
    // Iai-Haltung: die rechte Hand greift den Säbelgriff an der linken Hüfte (Figurenraum: links, Hüfthöhe, knapp vor dem Körper)
    const r = d.pose.reachR!, l = d.pose.reachL!;
    expect(r[3]).toBeGreaterThan(0);
    expect(r[4]).toBeGreaterThan(0.85); expect(r[4]).toBeLessThan(1.1);
    expect(l[3]).toBeGreaterThan(0.1);
    expect(d.pose.handR).toBe('griff');
    const p = reachTarget(r, 1, 10, 2, 20, 0, { x: 0, y: 0, z: 0 });
    expect(p.y).toBeCloseTo(2 + r[4], 5);
    expect(p.z).toBeCloseTo(20 + r[5], 5);
  });

  it('Akt 3 von der Gegenseite der Zone: zu Fuß (Rücken zur Zone) wie am Steuerrad (Blick zur Zone) steht die Kamera vom Treffer abgewandt', () => {
    const cine = new UltimateCinematics();
    cine.start('sevenSeas', { strikeAt: 0.2, lag: 0.3, charge: 0.14 });
    const cam: CineCam = { px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0, fov: 50, roll: 0 };
    const away = (yawFig: number, zoneAhead: boolean) => {
      const a = makeAnchors();
      a.yaw = yawFig;
      a.feet.x = 0; a.feet.y = 0; a.feet.z = 0;
      a.chest.x = 0; a.chest.y = 1.3; a.chest.z = 0;
      a.head.x = 0; a.head.y = 1.7; a.head.z = 0;
      const dz = zoneAhead ? 9 : -9;
      a.impact.x = Math.sin(yawFig) * dz; a.impact.z = Math.cos(yawFig) * dz; a.impact.y = 0;
      cine.keyPose(2, 0.5, a, cam);
      // Kamera und Zone liegen auf verschiedenen Seiten der Figur
      return Math.sign(cam.px * a.impact.x + cam.pz * a.impact.z);
    };
    expect(away(0, false)).toBe(-1);
    expect(away(0, true)).toBe(-1);
    expect(away(1.2, true)).toBe(-1);
    const a = makeAnchors();
    a.yaw = 0.7; a.impact.x = 0.2; a.impact.z = 0.1;
    expect(awayYaw(a)).toBe(0.7);
    a.impact.x = 0; a.impact.z = 5;
    expect(awayYaw(a)).toBeCloseTo(Math.PI, 5);
  });
});

describe('6-Stufen-Speed-Kombo', () => {
  it('Daten: Vorstoß 0,8 / 0,9 / 1,1 / 1,0 / 1,3 / 1,6 m, Bögen 110° / 130° / 200°, Zwillings-Kreuzschnitt mit zwei Ticks, Mikro-Hit-Stops', () => {
    expect(SABRE_COMBO).toHaveLength(6);
    expect(SAEBEL_LIGHT).toHaveLength(6);
    expect(ACTION_STYLES.saebel.light).toBe(SAEBEL_LIGHT);
    expect(SABRE_COMBO.map((s) => s.lunge)).toEqual([0.8, 0.9, 1.1, 1.0, 1.3, 1.6]);
    expect(SABRE_COMBO.slice(0, 3).map((s) => s.arcDeg)).toEqual([110, 130, 200]);
    expect(SAEBEL_LIGHT[4].hits.length).toBe(2);
    for (let i = 0; i < 6; i++) {
      expect(SAEBEL_LIGHT[i].push, SAEBEL_LIGHT[i].id).toBeCloseTo(SABRE_COMBO[i].lunge, 5);
      expect(SABRE_COMBO[i].sfx).toBe(SABRE_SFX.combo[i]);
      expect(SABRE_COMBO[i].hitStop).toBeGreaterThanOrEqual(SABRE_TUNING.microStop[0]);
      expect(SABRE_COMBO[i].hitStop).toBeLessThanOrEqual(SABRE_TUNING.microStop[1]);
    }
    expect(SABRE_COMBO[5].hitStop).toBe(0.055);
    expect(SABRE_TUNING.bufferMs).toBe(160);
    expect(SABRE_TUNING.rollDeg).toBe(2.5);
  });

  it('Engine: Tippen im Puffer läuft durch alle sechs Stufen und trifft das Ziel in jeder Stufe', () => {
    const { w, eng, inp, f } = setup();
    const foe = w.foe(0, 1.7);
    const seq: string[] = [];
    for (let i = 0; i < 420 && seq.length < 6; i++) {
      tick(eng, w, inp, i % 6 === 0 ? { light: true } : {});
      const id = f.phase === 'move' && f.moveKind === 'light' ? eng.move?.id ?? '' : '';
      if (id && seq[seq.length - 1] !== id) seq.push(id);
    }
    expect(seq).toEqual(SAEBEL_LIGHT.map((m) => m.id));
    for (let i = 0; i < 60; i++) tick(eng, w, inp);
    const moves = new Set(w.log.map((l) => l.move));
    for (const m of SAEBEL_LIGHT) expect(moves.has(m.id), m.id).toBe(true);
    expect(foe.hits).toBeGreaterThanOrEqual(7);
  });
});

describe('Passiv „Gezeiten-Rhythmus“', () => {
  it('fünf Stapel (je Kettentreffer, 4,5 s Laufzeit), +5 % Tempo je Stapel, Gischt-Sicheln ab vier Stapeln, Verfall ohne Treffer', () => {
    expect(SABRE_RHYTHM).toMatchObject({ max: 5, dur: 4.5, speed: 0.05, sickleAt: 4 });
    expect(ACTION_STYLES.saebel.rhythm).toBe(SABRE_RHYTHM);
    const { w, eng, inp, f } = setup();
    w.foe(0, 1.7);
    const seen: string[] = [];
    let max = 0;
    for (let i = 0; i < 600; i++) {
      const ev = tick(eng, w, inp, i % 6 === 0 && i < 540 ? { light: true } : {});
      for (let k = 0; k < ev.n; k++) seen.push(ev.items[k].type);
      max = Math.max(max, f.tide);
    }
    expect(max).toBe(5);
    expect(seen.filter((s) => s === 'sickle').length).toBeGreaterThan(0);
    // ohne weitere Treffer verfällt der Rhythmus nach 4,5 s
    for (let i = 0; i < 300; i++) tick(eng, w, inp);
    expect(f.tide).toBe(0);
    // Tempo: die Kette läuft mit 1 + 0,05 · Stapel (Engine-Quelle)
    expect(src('combat/actionCombatEngine.ts')).toMatch(/st\.rhythm\.speed \* f\.tide/);
  });
});

describe('Formen I – X', () => {
  it('zehn Formen mit Abklingzeiten, Parade mit 1,1-s-Fenster, Finte 4 m zurück und 8 m Konter, Sturmschritt 12 m mit 0,18 s Nachzug', () => {
    expect(SAEBEL_FORMS).toHaveLength(10);
    expect(ACTION_STYLES.saebel.skills).toBe(SAEBEL_FORMS);
    expect(SABRE_FORM_CD).toEqual([7, 9, 10, 8, 10, 13, 14, 16, 18, 26]);
    expect(SABRE_TUNING.parryWindow).toBe(1.1);
    expect(SABRE_TUNING.parryHitStop).toBe(0.06);
    expect(SABRE_FEINT).toMatchObject({ back: 4, lunge: 8 });
    expect(SABRE_DASH).toMatchObject({ dist: 12, delay: 0.18 });
    for (let i = 0; i < 10; i++) expect(danceRate(i)).toBeCloseTo(1 + i * 0.05, 5);
    expect(danceRate(9)).toBeGreaterThan(danceRate(0));
  });

  it('Gezeiten-Parade: ein Treffer im Fenster wird zu 0 Schaden und einem garantierten Krit-Konter (Hit-Stop 0,06 s)', () => {
    const { w, eng, inp, f } = setup();
    const foe = w.foe(0, 2.0, { attacking: true });
    tick(eng, w, inp, { skill: 7 });
    for (let i = 0; i < 8; i++) tick(eng, w, inp);
    expect(eng.move?.parry).toBe(true);
    const n0 = w.log.length;
    const r = eng.incoming({ id: foe.id, x: foe.x, z: foe.z, yaw: Math.PI, radius: 0.45 }, 0, -1, w);
    expect(r).toBe('counter');
    expect(eng.takeParry()).toBe(1);
    expect(eng.takeParry()).toBe(-1);
    expect(w.log.length).toBe(n0 + 1);
    const hit = w.log[w.log.length - 1];
    expect(hit.crit).toBeGreaterThan(0);
    expect(hit.h.hitstop).toBe(SABRE_TUNING.parryHitStop);
    expect(f.iframes).toBeGreaterThan(0.3);
    // nach dem Fenster trifft der Angriff wieder
    const late = setup();
    const foe2 = late.w.foe(0, 2.0);
    tick(late.eng, late.w, late.inp, { skill: 7 });
    for (let i = 0; i < 100; i++) tick(late.eng, late.w, late.inp);
    expect(late.eng.incoming({ id: foe2.id, x: foe2.x, z: foe2.z, yaw: Math.PI, radius: 0.45 }, 0, -1, late.w)).not.toBe('counter');
  });

  it('die Welt bekommt ein eigenes Ergebnis („riposte“): keine Zeitlupe des Sturm-Schritts, Klirren und Hit-Stop zeigt die Säbel-Regie', () => {
    expect(src('entities/player/playerFoot.ts')).toMatch(/onParry\?\.\(pr, this\.fighter\); return 'riposte';/);
    const combat = src('combat/combat.ts');
    expect(combat).toMatch(/'riposte'/);
    const branch = combat.slice(combat.indexOf("res === 'riposte'"), combat.indexOf("res === 'perfect'"));
    expect(branch).toContain('parried');
    expect(branch).not.toContain('hitstop');
    expect(src('world/seaWorld.ts')).toMatch(/kinoImpactFx\(tl, SABRE_TUNING\.parryHitStop\)/);
  });

  it('Korsaren-Finte: erst 4 m zurück (unverwundbar), dann der Konter-Ausfallschritt ins Ziel', () => {
    const { w, eng, inp, f } = setup();
    const foe = w.foe(0, 3.5);
    const z0 = f.z;
    let minZ = z0, maxZ = z0;
    tick(eng, w, inp, { skill: 2 });
    let iframes = 0;
    for (let i = 0; i < 60; i++) { tick(eng, w, inp); minZ = Math.min(minZ, f.z); maxZ = Math.max(maxZ, f.z); iframes = Math.max(iframes, f.iframes); }
    expect(z0 - minZ).toBeGreaterThan(3);
    expect(maxZ).toBeGreaterThan(minZ + 3);
    expect(iframes).toBeGreaterThan(0.2);
    expect(foe.hits).toBeGreaterThan(0);
  });

  it('Sturmschritt-Stich: 12 m Blitz-Vorstoß, die Treffer auf der Linie brechen erst nach dem Einrasten auf („sheath“)', () => {
    const { w, eng, inp, f } = setup();
    const a = w.foe(0.3, 5), b = w.foe(-0.3, 9);
    const z0 = f.z;
    const seen = events(eng, w, inp, 90, { skill: 4 });
    expect(f.z - z0).toBeGreaterThan(9);
    expect(seen).toContain('sheath');
    expect(a.hits + b.hits).toBeGreaterThan(0);
  });
});

describe('Übertragung an Mitspieler', () => {
  it('die Ultimate-Art in CamelCase übersteht die Säuberung (sonst sahen Mitspieler nur die allgemeine Darstellung)', () => {
    for (const kind of ['sevenSeas', 'fistStorm', 'oceanSplit', 'skyfall']) {
      const a = cleanAct({ t: 'ult', style: 'saebel', el: kind, x: 1, y: 2, z: 3, yaw: 0.5, tx: 9, ty: 2, tz: 11 })!;
      expect(a.el).toBe(kind);
      expect(directorActionOfAct(a)).toBe(ultimateActionOf(kind));
    }
    expect(cleanAct({ t: 'ult', style: 'saebel', el: 'seven-seas!' })!.el).toBe('');
    expect(cleanAct({ t: 'ult', style: 'Saebel', el: 'sevenSeas' })!.style).toBe('');
  });

  it('die Mitspieler-Figur: Verschwinden, Auftauchen beim siebten Schnitt, Rückstecken, nach dem Klick bleibt die Klinge in der Scheide', () => {
    const live = src('world/mmoLive.ts');
    expect(live).toMatch(/U\.vanish/);
    expect(live).toMatch(/SABRE_ULT\.appear/);
    expect(live).toMatch(/sheathProgress\(\(ult\.t - U\.sheathFrom\) \/ U\.sheathDur\)/);
    expect(live).toMatch(/SABRE_ULT\.click \? SABRE_TUNING\.sheathAfter/);
    // die Darstellung des Ultimates beim Mitspieler läuft über die Kino-Effekte (Schnittbögen, Wunden), nie über Kamera oder Impact-Frame
    expect(src('world/kinoFx.ts')).toMatch(/kind === 'sevenSeas'[\s\S]{0,80}remoteFlurry/);
  });
});

describe('Klang-Vertrag und Kit auf Abruf', () => {
  it('zwölf Effekte und die Sprachzeile im Manifest, gemastert auf −14 LUFS mit höchstens 0,05 ms Vorlauf; 4.9.8a: keine Rückfall-Synthese, Sprache stillgelegt', () => {
    expect(SABRE_SOUNDS).toHaveLength(12);
    const man = JSON.parse(readFileSync('public/audio/audio-manifest.json', 'utf8')) as { sounds: Record<string, { files: string[]; bus: string }> };
    const verify = JSON.parse(readFileSync('scripts/audio/audio-verify.json', 'utf8')) as { files: { file: string; lufs: number; leadMs: number; ok: boolean }[] };
    const rep = new Map(verify.files.map((f) => [f.file, f]));
    for (const id of [...SABRE_SOUNDS, `voice.${SABRE_VOICE}`]) {
      const s = man.sounds[id];
      expect(s, id).toBeTruthy();
      for (const file of s.files) {
        expect(existsSync(`public/audio/${file}`), file).toBe(true);
        const r = rep.get(file)!;
        expect(r, file).toBeTruthy();
        expect(r.ok, file).toBe(true);
        expect(Math.abs(r.lufs + 14), file).toBeLessThanOrEqual(0.5);
        expect(r.leadMs, file).toBeLessThanOrEqual(0.05);
      }
    }
    expect(man.sounds[`voice.${SABRE_VOICE}`].bus).toBe('voice');
    // 4.9.8a: die Datei bleibt (geschützt), wird aber nie mehr gespielt; die Effekte sind echte Aufnahmen ohne Synthese-Rückfall
    expect(resolveSound(`voice.${SABRE_VOICE}`)).toBeNull();
    for (const id of SABRE_SOUNDS) expect(resolveSound(id)).toBe(id);
    const lines = JSON.parse(readFileSync('src/data/voiceLines.json', 'utf8')) as { lines?: { id: string; text: string }[] } | { id: string; text: string }[];
    const list = Array.isArray(lines) ? lines : (lines.lines ?? []);
    expect(list.find((l) => l.id === SABRE_VOICE)?.text).toBe('Sturmflut der Hundert Schnitte!');
  });

  it('0 Bytes vor dem Hauptmenü: Hüftscheide und Schnittbögen nicht im Start-Paket, keine Säbel-Klänge im Vorab-Laden', () => {
    expect(SABRE_KIT.gear).toEqual(['w_saebel_scheide']);
    expect(SABRE_KIT_MODELS).toEqual(['w_saebel_scheide']);
    expect(GLB_MODELS).toContain('w_saebel_scheide');
    expect(START_MODELS).not.toContain('w_saebel_scheide');
    for (const id of BANK_PRELOAD) expect(/sabre|sturmflut/.test(id), id).toBe(false);
    expect(VFX_MESH_FILES).toContain('vfx_sabre_flurry_arcs');
    expect(CORE_VFX_FILES).not.toContain('vfx_sabre_flurry_arcs');
    const glb = 'public/models/vfx/vfx_sabre_flurry_arcs.glb', sc = 'public/models/gear/w_saebel_scheide.glb';
    expect(existsSync(glb) && existsSync(sc)).toBe(true);
    expect(statSync(glb).size).toBeLessThan(64 * 1024);
    expect(statSync(sc).size).toBeLessThan(64 * 1024);
    // auch der Service Worker legt das Kit nicht vorab ab (er lädt sonst beim ersten Besuch alle .glb im Hintergrund)
    const vite = readFileSync('vite.config.ts', 'utf8');
    // 4.9.5: seit dem Hero-Umbau fehlt der ganze Ausrüstungs-Ordner im Vorab-Paket (schließt die Hüftscheide ein)
    expect(vite).toMatch(/'\*\*\/models\/gear\/(w_saebel_scheide\.glb|\*\*)'/);
    expect(vite).toContain("'**/models/vfx/vfx_sabre_flurry_arcs.glb'");
    // nur die Klasse Säbel lädt die Klänge ihres Kits
    const sabre = classSounds('saebel');
    // 4.9.8a-Fix: der glockige Nachhall des Ultimates (`sabre_ult_slash_burst`) lädt nicht mehr – das Ultimate klingt mit Wucht statt Glocke
    for (const id of SABRE_SOUNDS) expect(sabre.includes(id), id).toBe(!BELL_SOUNDS.includes(id));
    expect(sabre).not.toContain('sabre_ult_slash_burst');
    expect(sabre).not.toContain(`voice.${SABRE_VOICE}`);
    for (const st of ['sturmfaust', 'zweihaender', 'feuer']) for (const id of classSounds(st)) expect(/sabre_|sturmflut/.test(id), `${st}: ${id}`).toBe(false);
  });

  it('Kit-Bereiche: Klasse, Vorschau und Sichtkontakt laden über den Pool und geben beim Verlassen frei', () => {
    const sw = src('world/seaWorld.ts');
    expect(sw).toMatch(/wantSabreKit\(scope: 'class:saebel' \| 'mmo:saebel' \| 'preview:saebel'\)/);
    expect(sw).toMatch(/if \(scope !== 'class:saebel'\) void audio\.bank\.prefetch\(SABRE_KIT_AUDIO, scope\)/);
    expect(sw).toMatch(/assetPool\.leaveScope\(scope\)/);
    expect(sw).toMatch(/if \(action === 'saebel'\) this\.wantSabreKit\('preview:saebel'\); else this\.dropSabreKit\('preview:saebel'\)/);
  });
});
