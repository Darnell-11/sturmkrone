// Patch 5.0a-4 · Enter-Trupp am echten Enter-System (Seite, Brücken, Reihenfolge, Kapitäns-Schutz, Rückkehr), fünf Offiziere mit eigenen
// Runden, Bilge in 120-L-Eimern mit Sink-Zeiten je Klasse, Messing-Leiste ohne Abschneiden mit Sofort-Hinweisen, Ausweichen,
// Tau-Zonen der Segel-Mannschaft auf allen sieben Klassen, Budget-Regeln (keine Morphs, keine neuen Texturen/Shader, keine bezahlten Dienste).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '../src/data/ships';
import { goldMasterLayout, gmOpenOf } from '../src/data/shipGoldMaster';
import { hullFnsOf } from '../src/entities/ship/hullMath';
import { ShipNavGraph, navPlanOf, type NavTag } from '../src/crew/shipNavGraph';
import { BOARD_X, boardRole, boardSide, crewHitCap, crewHitDamage, polyAt, polyLength, spacingClear, type P3 } from '../src/crew/crewBoarding';
import { OFFICER_DUTY, dutyContext, dutyRound, dutyStep, type DutyContext } from '../src/crew/crewOfficerDuty';
import { AVOID, avoidLateral, makeWay, slotClear } from '../src/crew/crewAvoid';
import { STATION_CONTROLS, bucketShare, stationInfo, type StationInfoCtx } from '../src/crew/stationInfo';
import { HULL_DAMAGE as H } from '../src/data/hullDamage';
import { HullDamage, type BilgeEnv } from '../src/naval/hullDamage';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const env = (o: Partial<BilgeEnv> = {}): BilgeEnv => ({ sea: 0, dip: null, frozen: false, pump: 0, cap: 100, ...o });
const TIER: Record<string, number> = Object.fromEntries(SHIP_CLASSES.map((c, i) => [c.id, i]));

function graphOf(id: string): { g: ShipNavGraph; masts: number[] } {
  const c = SHIP_CLASSES.find((k) => k.id === id)!;
  const gm = goldMasterLayout(c)!;
  const fn = hullFnsOf(c.id);
  const hw = (z: number) => Math.max(0.05, fn.widthAt(z / (c.L / 2))) * c.W / 2;
  return { g: new ShipNavGraph(navPlanOf(gm as never, hw, gmOpenOf(c.id, 3))), masts: gm.masts.map((m) => m.z) };
}

/** Sekunden bis 100 % ohne Eimer: `levels` = Stufe je Leck (1 klein, 2 mittel, 3 groß) */
function sinkS(tier: number, levels: number[]): number {
  const d = new HullDamage(Math.max(16, levels.length));
  d.setVolume(tier);
  levels.forEach((lv, k) => { d.levels[k] = lv; });
  let t = 0;
  while (d.bilge < 100 && t < 900) { d.step(1 / 60, env()); t += 1 / 60; }
  return t;
}

describe('5.0a-4 Bilge: 120-L-Eimer, Lecks 9 / 15 / 22 L/s, Sink-Zeiten je Klasse', () => {
  it('Volumen 1 400 … 11 500 L, ein Eimer 120 L', () => {
    expect(H.volumeL).toEqual([1400, 2200, 3200, 4600, 6400, 8600, 11500]);
    expect(H.cycleL).toBe(120);
    expect(bucketShare(120, 1400)).toBe('8,6 %');
  });
  it('Brigg: 4 mittlere Lecks sinken in 35 – 42 s', () => {
    const t = sinkS(TIER.brigg, [2, 2, 2, 2]);
    expect(t).toBeGreaterThanOrEqual(35);
    expect(t).toBeLessThanOrEqual(42);
  });
  it('Schaluppe: 3 – 4 Löcher in 25 – 32 s (3 mittlere; 2 kleine + 2 mittlere)', () => {
    for (const mix of [[2, 2, 2], [1, 1, 2, 2]]) {
      const t = sinkS(TIER.schaluppe, mix);
      expect(t, mix.join('/')).toBeGreaterThanOrEqual(25);
      expect(t, mix.join('/')).toBeLessThanOrEqual(32);
    }
  });
  it('Leviathan: 4 mittlere ≈ 3 min, 8 – 10 Löcher 75 – 90 s', () => {
    const four = sinkS(TIER.leviathan, [2, 2, 2, 2]);
    expect(four).toBeGreaterThan(160);
    expect(four).toBeLessThan(200);
    for (const mix of [[2, 2, 2, 2, 2, 2, 2, 2], [1, 1, 1, 1, 2, 2, 2, 2, 2, 2]]) {
      const t = sinkS(TIER.leviathan, mix);
      expect(t, mix.join('/')).toBeGreaterThanOrEqual(75);
      expect(t, mix.join('/')).toBeLessThanOrEqual(90);
    }
  });
});

describe('5.0a-4 Kampfsperre an F2/F4', () => {
  const ctx = (lock: number): StationInfoCtx => ({ lock, bucketL: 120, volumeL: 2200, openLeaks: 0, fieldHull: 6, fieldSail: 8 });
  it('Restzeit in Hinweis und Leiste; Lecks flicken läuft weiter, nur die passive Feld-Reparatur ruht', () => {
    const s = stationInfo('schaden', 2, 4, '', ctx(7.2));
    expect(s.status).toMatch(/Kampfsperre: 8s/);
    expect(s.status).toMatch(/Lecks flicken läuft weiter/);
    expect(s.warn).toBe(true);
    expect(stationInfo('segel', 2, 4, '', ctx(3)).status).toMatch(/3s – Feld-Reparatur ruht/);
    expect(stationInfo('feuer', 2, 4, '', ctx(3)).status).not.toMatch(/Sperre/);
    expect(stationInfo('eimer', 2, 4, '', ctx(0)).status).toMatch(/120 L/);
    const hud = src('ui/hud.ts');
    expect(hud).toMatch(/Feld-Rep\. ruht: \$\{lock\}s/);
    expect(hud).toMatch(/setText\(el\.lkT!, `\$\{lock\}s`\)/);
  });
  it('die Sperre hängt an echten Ereignissen: eigener Schuss (`noteAttack`) und echter Treffer (`sinceHit = 0`)', () => {
    expect(src('entities/ship/ship.ts')).toMatch(/noteAttack\(\) \{ this\.sim\.sinceAct = 0; \}/);
    expect(src('naval/shipSim.ts')).toMatch(/s\.sinceHit = 0;/);
    expect(src('naval/seaWear.ts')).toMatch(/lockLeft/);
  });
});

describe('5.0a-4 Messing-Leiste: nie abgeschnitten, Sofort-Hinweise', () => {
  it('unten 16 px, Höhe begrenzt auf den Bildschirm, border-box (16:9, 21:9, 32:9)', () => {
    const css = src('ui/css/crew.css');
    const rule = css.slice(css.indexOf('.hud-orders {'), css.indexOf('}', css.indexOf('.hud-orders {')));
    expect(rule).toMatch(/bottom: 16px/);
    expect(rule).toMatch(/max-height: calc\(100vh - 220px\)/);
    expect(rule).toMatch(/box-sizing: border-box/);
    expect(css).toMatch(/\.crew-tip \{[^}]*pointer-events: none !important/);
    expect(css).toMatch(/\.crew-tip \{[^}]*max-width: calc\(100vw - 16px\)/);
  });
  it('Hinweis mit Titel, Wirkung, Offizier, +1-Vorschau, Status und Steuerzeile', () => {
    const s = stationInfo('segel', 1, 4, 'Navigator Ilse: +6 % Wende', { lock: 0, bucketL: 120, volumeL: 2200, openLeaks: 0, fieldHull: 6, fieldSail: 8 });
    expect(s.title).toBeTruthy();
    expect(s.bonus).toMatch(/Matrosen \(1\/4\)/);
    expect(s.next).toMatch(/\+1 Mann/);
    expect(s.officer).toMatch(/Navigator/);
    expect(s.controls).toBe('Linksklick +1 · Rechtsklick −1 · Doppelklick: alle Mann · G halten: Befehlsrad');
    expect(STATION_CONTROLS).toBe(s.controls);
    // der Hinweis öffnet nach innen und wird an den Bildrand geklemmt
    expect(src('ui/hud.ts')).toMatch(/paintCrewTip/);
  });
});

describe('5.0a-4 Enter-Trupp: Rollen, Seite, Reihenfolge', () => {
  it('Hauptmann führt, Kanonenmeister und Arzt gehen mit, Navigator bleibt, Zimmermann bleibt bei Lecks oder Wasser', () => {
    expect(boardRole('enterer', null, 0, 0, 120)).toBe('lead');
    expect(boardRole('kanonier', null, 0, 0, 120)).toBe('cross');
    expect(boardRole('arzt', null, 0, 0, 120)).toBe('cross');
    expect(boardRole('navigator', null, 0, 0, 120)).toBe('stay');
    expect(boardRole('zimmermann', null, 0, 0, 120)).toBe('cross');
    expect(boardRole('zimmermann', null, 1, 0, 120)).toBe('stay');
    expect(boardRole('zimmermann', null, 0, 60, 120)).toBe('stay');
  });
  it('F5-Matrosen gehen hinüber, F1 – F4 und Freiwache bleiben; ein neuer F5-Mann mitten im Entern geht nach (Verstärkung)', () => {
    expect(boardRole('', 'entern', 0, 0, 120)).toBe('cross');
    for (const st of ['feuer', 'schaden', 'eimer', 'segel', null]) expect(boardRole('', st, 0, 0, 120)).toBe('stay');
    const deck = src('crew/crewDeck.ts');
    // jede Planungsrunde fragt die Rolle neu (keine Momentaufnahme beim Beginn) und zählt Verstärkung
    expect(deck).toMatch(/if \(this\.boardPlan\(a\)\) continue;/);
    expect(deck).toMatch(/reinforce\+\+/);
    expect(deck).toMatch(/stayCarpenter\+\+/);
  });
  it('Seite kommt aus dem echten Brücken-Anker (Backbord UND Steuerbord), nie aus der Nähe anderer Schiffe', () => {
    expect(boardSide(2.1)).toBe(1);
    expect(boardSide(-2.1)).toBe(-1);
    const deck = src('crew/crewDeck.ts');
    const body = deck.slice(deck.indexOf('private boardSense'), deck.indexOf('private boardStaging'));
    expect(body).toMatch(/bridgeEnds\(/);
    expect(body).toMatch(/localOf\(/);
    expect(body).not.toMatch(/\.foes\(/);
    const sea = src('world/seaWorld.ts');
    expect(sea).toMatch(/boarding: \(out\)/);
    expect(sea).toMatch(/docking\.session/);
    expect(sea).toMatch(/composite\.bridge\(/);
  });
  it('Abstand 0,6 – 0,8 m auf der Brücke; niemand startet, solange der Vordermann näher ist', () => {
    expect(BOARD_X.spacing).toBeGreaterThanOrEqual(0.6);
    expect(BOARD_X.spacing).toBeLessThanOrEqual(0.8);
    expect(spacingClear([])).toBe(true);
    expect(spacingClear([0.5])).toBe(false);
    expect(spacingClear([0.72, 3])).toBe(true);
  });
});

/** Überquerung im Seegang: eigene Deckskante bei y0, Feinddeck bei y1, beide Schiffe rollen gegeneinander */
function cross(kind: 'plank' | 'ladder'): { minY: number; minGap: number; minAir: number; arrived: number } {
  const n = 5, team = 8, dt = 1 / 60;
  const pts: P3[] = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0 }));
  const u = new Array(team).fill(-1), done = new Array(team).fill(false);
  const p: P3 = { x: 0, y: 0, z: 0 }, q: P3 = { x: 0, y: 0, z: 0 };
  let minY = 99, minGap = 99, minAir = 99, t = 0;
  const low = kind === 'ladder' ? 0 : 0.6, high = kind === 'ladder' ? 3.4 : 1.1;
  while (t < 60 && done.some((d) => !d)) {
    const r0 = Math.sin(t * 0.9) * 0.35, r1 = Math.sin(t * 0.7 + 1.3) * 0.45;
    pts[0].x = 0; pts[0].y = low + r0; pts[0].z = 0;
    pts[1].x = 1.2; pts[1].y = low + 0.9 + r0; pts[1].z = 0;
    pts[2].x = kind === 'ladder' ? 1.9 : 5.2; pts[2].y = high + 0.9 + r1; pts[2].z = 0.3;
    pts[3].x = pts[2].x + BOARD_X.swingIn; pts[3].y = high + r1; pts[3].z = 0.3;
    const L = polyLength(pts, 4);
    const ahead: number[] = [];
    for (let i = 0; i < team; i++) {
      if (done[i]) continue;
      if (u[i] < 0) {
        ahead.length = 0;
        for (let j = 0; j < team; j++) if (j !== i && u[j] >= 0 && !done[j]) ahead.push(u[j]);
        if (i > 0 && u[i - 1] < 0 && !done[i - 1]) continue;
        if (!spacingClear(ahead)) continue;
        u[i] = 0;
      }
      const seg = polyAt(pts, 4, u[i], p, 2, BOARD_X.swingHop);
      const sp = kind === 'ladder' && seg === 1 ? BOARD_X.climbSpeed : BOARD_X.plankSpeed;
      // Vordermann: nie näher als der Abstand aufrücken
      let lim = Infinity;
      for (let j = 0; j < team; j++) if (j !== i && u[j] > u[i] && !done[j]) lim = Math.min(lim, u[j] - BOARD_X.spacing);
      u[i] = Math.min(u[i] + sp * dt, lim, L);
      polyAt(pts, 4, u[i], p, 2, BOARD_X.swingHop);
      minY = Math.min(minY, p.y - (low - 0.35));
      // Abstand entlang der Brücke (Laufweg); an Knicken (Reling, Leiterkopf) ist die Luftlinie bis 0,12 m kürzer
      for (let j = 0; j < team; j++) if (j !== i && u[j] >= 0 && !done[j]) { polyAt(pts, 4, u[j], q, 2, BOARD_X.swingHop); minGap = Math.min(minGap, Math.abs(u[j] - u[i])); minAir = Math.min(minAir, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)); }
      if (u[i] >= L - 1e-6) done[i] = true;
    }
    t += dt;
  }
  return { minY, minGap, minAir, arrived: done.filter(Boolean).length };
  void n;
}

describe('5.0a-4 Überquerung über Planke UND Leiter im Seegang', () => {
  for (const kind of ['plank', 'ladder'] as const) {
    it(`${kind}: alle acht kommen an, niemand fällt unter die eigene Deckskante, Abstand ≥ 0,6 m Laufweg`, () => {
      const r = cross(kind);
      expect(r.arrived).toBe(8);
      expect(r.minY).toBeGreaterThanOrEqual(0);
      expect(r.minGap).toBeGreaterThanOrEqual(0.6);
      expect(r.minAir).toBeGreaterThanOrEqual(0.55);
    });
  }
  it('Ankunft rastet ins Wegenetz der feindlichen Klasse ein (alle sieben Klassen haben Hauptdeck-Knoten an beiden Seiten)', () => {
    for (const c of SHIP_CLASSES) {
      const { g } = graphOf(c.id);
      for (const side of [-1, 1]) {
        const k = g.nearest(side * 1.2, 0, 0);
        expect(k, `${c.id} Seite ${side}`).toBeGreaterThanOrEqual(0);
        expect(g.adj[k].length, `${c.id}`).toBeGreaterThan(0);
      }
    }
    expect(src('crew/crewDeck.ts')).toMatch(/boardSnaps\+\+/);
  });
});

describe('5.0a-4 Kampf auf dem Feinddeck', () => {
  it('der Kapitän bleibt über 10 %, bis die Spielfigur ihn getroffen hat', () => {
    let hp = 1000;
    for (let i = 0; i < 400; i++) hp -= crewHitCap(crewHitDamage(60, true, 1), hp, 1000, true, false);
    expect(hp).toBeGreaterThanOrEqual(100 - 1e-9);
    expect(crewHitCap(50, 120, 1000, true, true)).toBe(50);
    expect(crewHitCap(50, 120, 1000, false, false)).toBe(50);
  });
  it('Schaden über die Verbündeten-Regel, Funken und Klingen-Klang aus vorhandenen Pools bzw. WebAudio', () => {
    const sea = src('world/seaWorld.ts');
    expect(sea).toMatch(/boardHit: \(e, dmg, dx, dz\) => [^\n]*allyHit\(/);
    const snd = src('crew/crewSound.ts');
    expect(snd).toMatch(/export function crewClang/);
    expect(snd).toMatch(/export function crewThud/);
    expect(snd).not.toMatch(/fetch\(|elevenlabs|\.ogg|\.mp3/i);
  });
  it('Rückkehr: Brücken bleiben, bis alle zurück sind (höchstens 12 s), Sicherung holt jeden heim', () => {
    const sea = src('world/seaWorld.ts');
    expect(sea).toMatch(/away === 0 \|\| this\.boardBack > BOARD_X\.returnWait/);
    const deck = src('crew/crewDeck.ts');
    expect(deck).toMatch(/private boardRescue/);
    expect(deck).toMatch(/boardRescued\+\+/);
  });
});

describe('5.0a-4 fünf Offiziere mit eigenen Aufgaben', () => {
  const roles = ['kanonier', 'zimmermann', 'navigator', 'enterer', 'arzt'];
  const ctxs: DutyContext[] = ['hafen', 'see', 'sturm', 'gefecht', 'leck', 'entern'];
  it('jede Rolle hat in jeder Lage eine Runde; auf See mindestens zwei verschiedene Plätze', () => {
    for (const r of roles) {
      expect(OFFICER_DUTY[r], r).toBeTruthy();
      for (const c of ctxs) expect(dutyRound(r, c).length, `${r}/${c}`).toBeGreaterThan(0);
      expect(new Set(dutyRound(r, 'see').map((s) => s.tag)).size, r).toBeGreaterThanOrEqual(2);
      expect(dutyStep(r, 'see', 7)).toBe(dutyRound(r, 'see')[7 % dutyRound(r, 'see').length]);
    }
  });
  it('Lage: Entern > Gefecht > Leck > Sturm > Hafen > See', () => {
    expect(dutyContext({ moored: true, storm: 1, fight: true, leaks: 2, boarding: true })).toBe('entern');
    expect(dutyContext({ moored: true, storm: 1, fight: true, leaks: 2, boarding: false })).toBe('gefecht');
    expect(dutyContext({ moored: true, storm: 1, fight: false, leaks: 2, boarding: false })).toBe('leck');
    expect(dutyContext({ moored: true, storm: 1, fight: false, leaks: 0, boarding: false })).toBe('sturm');
    expect(dutyContext({ moored: true, storm: 0, fight: false, leaks: 0, boarding: false })).toBe('hafen');
    expect(dutyContext({ moored: false, storm: 0, fight: false, leaks: 0, boarding: false })).toBe('see');
  });
  it('Plätze der Runden gibt es auf allen sieben Klassen (mindestens zwei je Rolle auf See)', () => {
    for (const c of SHIP_CLASSES) {
      const { g } = graphOf(c.id);
      for (const r of roles) {
        const ok = dutyRound(r, 'see').filter((s) => g.tagged(s.tag as NavTag).length > 0).length;
        expect(ok, `${c.id}/${r}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
  it('der Navigator steht im Gefecht am Kompass/Steuer, der Zimmermann flickt zuerst, der Kanonenmeister zeigt die Feuerseite', () => {
    expect(dutyRound('navigator', 'see').some((s) => s.gesture === 'compass')).toBe(true);
    expect(dutyRound('navigator', 'see').some((s) => s.tool === 'fernrohr')).toBe(true);
    expect(dutyRound('kanonier', 'gefecht').some((s) => s.gesture === 'signal')).toBe(true);
    expect(dutyRound('zimmermann', 'see').some((s) => s.gesture === 'knock')).toBe(true);
    expect(dutyRound('arzt', 'gefecht').some((s) => s.gesture === 'aura')).toBe(true);
    expect(src('crew/crewDeck.ts')).toMatch(/dutyStep\(/);
  });
});

describe('5.0a-4 Ausweichen und Tau-Zonen', () => {
  it('Bogen 0,55 – 0,75 m ab 0,85 m, zur freien Seite; hinter einem oder weit weg: nichts', () => {
    const o = { x: 0, z: 0 };
    expect(AVOID.near).toBe(0.85);
    let a = avoidLateral(0, 0, 0, 1, 0.1, 0.5, o);
    expect(a).toBeGreaterThanOrEqual(0.55);
    expect(a).toBeLessThanOrEqual(0.75);
    expect(o.x).toBeLessThan(0); // Hindernis rechts vorn (+x) → nach links
    expect(Math.abs(o.z)).toBeLessThan(1e-9);
    a = avoidLateral(0, 0, 0, 1, -0.1, 0.5, o);
    expect(o.x).toBeGreaterThan(0);
    expect(avoidLateral(0, 0, 0, 1, 0, 0.9, o)).toBe(0);
    expect(avoidLateral(0, 0, 0, 1, 0, -0.5, o)).toBe(0);
    expect(makeWay(0.3, 0, 0, 0, o)).toBeGreaterThan(0);
    expect(o.x).toBeGreaterThan(0);
    expect(makeWay(2, 0, 0, 0, o)).toBe(0);
    expect(slotClear(0, 0, [{ x: 0.9, z: 0 }])).toBe(false);
    expect(slotClear(0, 0, [{ x: 1.05, z: 0 }])).toBe(true);
  });
  it('alle sieben Klassen: Belegnägel in vier Tau-Zonen, am Mastfuß genau EIN Platz je Mast, Plätze ≥ 1,0 m auseinander', () => {
    for (const c of SHIP_CLASSES) {
      const { g, masts } = graphOf(c.id);
      const z = [0, 0, 0, 0, 0];
      for (const [, rz] of g.ropeZone) z[rz]++;
      for (let k = 1; k <= 4; k++) expect(z[k], `${c.id} Zone ${k}`).toBeGreaterThan(0);
      expect(z[4], `${c.id} Mastfuß`).toBeLessThanOrEqual(masts.length);
      for (const mz of masts) {
        let at = 0;
        for (const [k, rz] of g.ropeZone) if (rz === 4 && Math.abs(g.nodes[k].z - (mz + 0.9)) < 0.6) at++;
        expect(at, `${c.id} Mast ${mz.toFixed(1)}`).toBeLessThanOrEqual(1);
      }
      const pins = g.tagged('pins');
      for (const a of pins) for (const b of pins) {
        if (a >= b) continue;
        const A = g.nodes[a], B = g.nodes[b];
        if (A.zone !== B.zone || Math.abs(A.y - B.y) > 0.5) continue;
        expect(Math.hypot(A.x - B.x, A.z - B.z), `${c.id} ${a}/${b}`).toBeGreaterThanOrEqual(AVOID.slotGap);
      }
    }
  });
  it('Plätze halten 1,0 m Abstand, überzählige Segel-Leute schießen an der Reling auf statt am Mast zu warten', () => {
    const deck = src('crew/crewDeck.ts');
    expect(deck).toMatch(/private slotFree\(/);
    expect(deck).toMatch(/private pinNode\(/);
    expect(deck).toMatch(/goal = this\.freeNode\(a, 'rail', blocked, 0, false\)/);
    expect(deck).not.toMatch(/a\.tag === 'gun' \|\| a\.tag === 'pins' \|\| a\.tag === 'capstan'/);
  });
  it('Bewegungsabläufe: drei Züge + Achterknoten beim Holen, drei Phasen am Leck mit 3 – 4 Schlägen', () => {
    const deck = src('crew/crewDeck.ts');
    expect(deck).toMatch(/HAUL_CHOREO = \{ cycle: [\d.]+, pull: [\d.]+, knot: [\d.]+, pulls: 3/);
    expect(deck).toMatch(/a\.blows >= 3 \+ \(a\.phase > 0\.5 \? 1 : 0\)/);
    expect(deck).toMatch(/brows\+\+/);
  });
});

describe('5.0a-4 Budget-Regeln', () => {
  it('Planken und Leitern: nur die vier geteilten Toon-Materialien, keine Textur, kein Shader', () => {
    const fx = src('world/dockingFx.ts');
    expect((fx.match(/= toon\(/g) ?? []).length).toBe(4);
    expect(fx).not.toMatch(/Texture\(|TextureLoader|ShaderMaterial|onBeforeCompile/);
  });
  it('neue Crew-Module: keine Morph-Ziele, keine Shader, keine bezahlten Dienste', () => {
    for (const f of ['crew/crewBoarding.ts', 'crew/crewOfficerDuty.ts', 'crew/crewAvoid.ts', 'crew/stationInfo.ts', 'crew/crewDeck.ts']) {
      const s = src(f);
      expect(s, f).not.toMatch(/morphAttributes|morphTargetDictionary\[|ShaderMaterial|onBeforeCompile|meshy|elevenlabs/i);
    }
  });
});

describe('5.0a-4 · Rückweg vom Feinddeck', () => {
  it('plant den Weg nur im Takt neu (kein Pendeln zwischen zwei Knoten nach dem Sieg)', () => {
    const deck = src('crew/crewDeck.ts');
    const body = deck.slice(deck.indexOf('private enemyStep'), deck.indexOf('private enemyIdle'));
    expect(body).not.toMatch(/ePlanT === 0\.8/);
    expect(body).toMatch(/if \(leaving\) \{\s*\n\s*a\.ePlanT -= dt;/);
    expect(body).toMatch(/\|\| replan\)/);
    // Start am zuletzt erreichten Knoten, kein Zurücklaufen hinter den ersten Knoten
    expect(body).toMatch(/a\.eNode >= 0 && a\.eNode < eg\.nodes\.length/);
    expect(body).toMatch(/a\.epi = 1;/);
  });
});

describe('5.0a-4 · Wartefrist der Brücken', () => {
  it('reicht für drei Mann eine hohe Leiter hinab (zu Fuß heim statt Sicherung)', () => {
    // Deck bis 10 s, Leiter 7,7 m bei climbSpeed, zwei Vordermänner im Abstand spacing
    const ladder = 7.7 / BOARD_X.climbSpeed + 2 * (BOARD_X.spacing / BOARD_X.climbSpeed);
    expect(10 + ladder).toBeLessThan(BOARD_X.returnWait);
  });
});
