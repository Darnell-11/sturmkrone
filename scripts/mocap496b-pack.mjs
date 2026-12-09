// Patch 4.9.6b – Mocap-Bündel der Hero-Grundfiguren.
// Eingang: Welt-Bewegungen je J_Bip-Knochen aus Blender (tools/blender/mocap496b/retarget496b.py → qa_tmp/496b/work/mocap_deltas.json,
// Δd = Ziel(t) · Ziel(Ruhe)⁻¹ im glTF-Raum, je Grundfigur) und das Spiel-Skelett (src/data/heroSkeleton.ts).
// Ausgabe:
//  • public/assets/characters/mocap/mocap496b.glb – NUR Animationen: je Grundfigur und Clip 24 Drehspuren (Quaternion) der J_Bip-Knochen
//    plus die Hüft-Position mit fester Ruhe-X/Z (nur die senkrechte Bewegung, keine Wurzelbewegung); keine Skalen-, keine Morph-Spuren.
//  • src/data/mocap496bMarks.ts – gemessene Marken: Dauer, Fußaufsätze und natürliches Lauftempo (Schritte), Schwungfenster der Angriffe.
// Haltungs-Korrekturen je Clip stehen in POSE_FIX (feste Drehung je Knochen im Figurenraum, als konstante lokale Vor-Drehung eingerechnet –
// Atem und Wiegen des Clips bleiben): 08_combat_idle_1h (rechter Arm, Klinge vor der Brust statt vor dem Gesicht) und seit 4.9.6c die Lauf-Clips
// 02/03/04 (Wirbelsäule und Hals: aufrechte Haltung, Blick zum Horizont).
// Aufruf: node scripts/mocap496b-pack.mjs [pfad/zu/mocap_deltas.json]
import { Document, NodeIO } from '@gltf-transform/core';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const deltasPath = process.argv[2] ?? join(root, 'qa_tmp/496b/work/mocap_deltas.json');
const D = JSON.parse(readFileSync(deltasPath, 'utf8'));

// Spiel-Skelett aus den Daten (gleiche Quelle wie HeroBase)
const skelSrc = readFileSync(join(root, 'src/data/heroSkeleton.ts'), 'utf8');
const skelJson = skelSrc.slice(skelSrc.indexOf('= {', skelSrc.indexOf('HERO_SKELETON')) + 2);
const SKEL = JSON.parse(skelJson.slice(0, skelJson.indexOf('};') + 1));

export const BONES = ['J_Bip_C_Hips', 'J_Bip_C_Spine', 'J_Bip_C_Chest', 'J_Bip_C_UpperChest', 'J_Bip_C_Neck', 'J_Bip_C_Head',
  ...['L', 'R'].flatMap((s) => [`J_Bip_${s}_Shoulder`, `J_Bip_${s}_UpperArm`, `J_Bip_${s}_LowerArm`, `J_Bip_${s}_Hand`, `J_Bip_${s}_Middle1`]),
  ...['L', 'R'].flatMap((s) => [`J_Bip_${s}_UpperLeg`, `J_Bip_${s}_LowerLeg`, `J_Bip_${s}_Foot`, `J_Bip_${s}_ToeBase`])];

/** Ruhe-Welt (Armature-Raum) je Knochen */
function restWorld(joints) {
  const byName = new Map(joints.map((j, i) => [j.name, i]));
  const W = joints.map(() => null);
  const get = (i) => {
    if (W[i]) return W[i];
    const j = joints[i];
    const m = new Matrix4().compose(new Vector3(...j.t), new Quaternion(...j.r), new Vector3(...j.s));
    W[i] = j.parent < 0 ? m : new Matrix4().multiplyMatrices(get(j.parent), m);
    return W[i];
  };
  joints.forEach((_, i) => get(i));
  return { W, byName };
}

const r6 = (x) => Math.round(x * 1e6) / 1e6;

// Haltungs-Korrekturen einzelner Clips (nach der Übertragung, vor dem Schreiben der Drehspuren).
// Je Knochen eine Drehung im Figurenraum der Armatur (+X = rechts der Figur, +Y = oben, −Z = vorn) um das eigene Gelenk, gemessen am
// ersten Bild: die Welt-Lage des Knochens wird R · Original (kumulativ, unabhängig von der Korrektur der Eltern). Umgesetzt als feste
// Vor-Multiplikation der lokalen Drehung (L = (R_Eltern · P)⁻¹ · R · P, P = Original-Welt der Eltern im ersten Bild) – das Atmen und Wiegen
// des Clips bleibt erhalten, nur die Grundhaltung dreht. Achsen: 'x' (+° hebt Vorwärtszeigendes, schwingt Herabhängendes nach vorn),
// 'y' (−° dreht Vorwärtszeigendes zur rechten Figurenseite), 'f' (Vorwärtsachse, +° kippt Aufrechtes zur rechten Figurenseite).
// Reihenfolge der Teil-Drehungen wie notiert (erste zuerst).
/** Lauf-Clips, deren Fußaufsätze am Zehenballen gemessen werden (4.9.6c Teil 2: nur der neue Jogging-Clip – Gehen und Sprint behalten ihre
 * abgenommenen Marken) */
const STEP_CONTACT = new Set(['03_jog']);

const POSE_FIX_NONE = process.env.MOCAP_NOFIX ? process.env.MOCAP_NOFIX.split(',') : [];
const POSE_FIX = {
  // 08: die Klinge stand fast senkrecht (≈ 68°) bis über Augenhöhe und schwang beim Wiegen in den Gesichts-Korridor – jetzt liegt die Hand
  // etwas vor der Hüfte, die Klinge zeigt flach nach vorn-oben und leicht nach außen, die Spitze bleibt unter Kinnhöhe seitlich vor der Brust
  '08_combat_idle_1h': [
    { bone: 'J_Bip_R_UpperArm', rot: [['x', 25]] },
    { bone: 'J_Bip_R_LowerArm', rot: [['x', 60]] },
    { bone: 'J_Bip_R_Hand', rot: [['x', -38], ['f', 10], ['y', -40]] },
  ],
  // 4.9.6c-3 Haltung & Arme (ersetzt die Lauf-Aura aus 4.9.6c): aufrechter Rumpf, Kopf über den Schultern, Blick zum Horizont, Arme näher am
  // Körper. Eintrag eines Knochens = seine Welt-Lage im ersten Bild (R · Original, unabhängig von den Eltern) – Oberarme und Unterarme tragen
  // darum den Rumpf-Anteil selbst mit. Die Beine bleiben unberührt: Schrittlänge und Fußaufsätze ändern sich nicht.
  '01_idle_hero': [
    { bone: 'J_Bip_C_Neck', rot: [['x', 2]] },
    { bone: 'J_Bip_C_Head', rot: [['x', 5]] },
    { bone: 'J_Bip_L_Shoulder', rot: [['y', 4]] },
    { bone: 'J_Bip_R_Shoulder', rot: [['y', -4]] },
  ],
  '02_walk': [
    { bone: 'J_Bip_C_Neck', rot: [['x', 3]] },
    { bone: 'J_Bip_L_UpperArm', rot: [['f', -6]] },
    { bone: 'J_Bip_R_UpperArm', rot: [['f', 4]] },
    { bone: 'J_Bip_L_LowerArm', rot: [['x', -16], ['f', -6]] },
    { bone: 'J_Bip_R_LowerArm', rot: [['x', -9], ['f', 4]] },
  ],
  // 4.9.6e: neuer Clip „Slow Run“ (roh: Rumpf 18°, Brust-Blick −26°, Kopf −13,5°) – stärker aufgerichtet als das alte „Jogging“
  '03_jog': [
    { bone: 'J_Bip_C_Spine', rot: [['x', 10]] },
    { bone: 'J_Bip_C_Chest', rot: [['x', 17]] },
    { bone: 'J_Bip_C_UpperChest', rot: [['x', 22]] },
    { bone: 'J_Bip_C_Neck', rot: [['x', 19]] },
    { bone: 'J_Bip_C_Head', rot: [['x', 13]] },
    { bone: 'J_Bip_L_UpperArm', rot: [['x', 10], ['f', -8]] },
    { bone: 'J_Bip_R_UpperArm', rot: [['x', 10], ['f', 8]] },
    { bone: 'J_Bip_L_LowerArm', rot: [['x', 22], ['f', -8]] },
    { bone: 'J_Bip_R_LowerArm', rot: [['x', 20], ['f', 8]] },
  ],
  '04_sprint': [
    { bone: 'J_Bip_C_Spine', rot: [['x', 9]] },
    { bone: 'J_Bip_C_Chest', rot: [['x', 15]] },
    { bone: 'J_Bip_C_UpperChest', rot: [['x', 21]] },
    { bone: 'J_Bip_C_Neck', rot: [['x', 20]] },
    { bone: 'J_Bip_C_Head', rot: [['x', 15]] },
    { bone: 'J_Bip_L_UpperArm', rot: [['x', 9], ['f', -17]] },
    { bone: 'J_Bip_R_UpperArm', rot: [['x', 9], ['f', 9]] },
    { bone: 'J_Bip_L_LowerArm', rot: [['x', 21], ['f', -17]] },
    { bone: 'J_Bip_R_LowerArm', rot: [['x', 19], ['f', 9]] },
  ],
};
// Messhilfe: MOCAP_NOFIX=03_jog packt einen Clip ohne Haltungs-Korrektur (nur zum Vermessen des Roh-Clips, nie so ausliefern)
for (const c of POSE_FIX_NONE) delete POSE_FIX[c];
const AXIS = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), f: new Vector3(0, 0, -1) };
function figRot(list) {
  const R = new Quaternion();
  for (const [a, deg] of list) R.premultiply(new Quaternion().setFromAxisAngle(AXIS[a], (deg * Math.PI) / 180));
  return R;
}

const marks = {};
const doc = new Document();
const buf = doc.createBuffer();
const nodes = {};
const scene = doc.createScene('mocap');
for (const b of BONES) { nodes[b] = doc.createNode(b); scene.addChild(nodes[b]); }

for (const [clip, c] of Object.entries(D)) {
  const n = c.n, fps = c.fps;
  const times = new Float32Array(n).map((_, i) => i / fps);
  const dur = (n - 1) / fps;
  marks[clip] = { dur: r6(dur), fps, n };
  for (const sex of ['male', 'female']) {
    const g = c[sex];
    const joints = SKEL[sex];
    const { W, byName } = restWorld(joints);
    const restQ = {}, restT = {};
    for (const b of BONES) {
      const j = joints[byName.get(b)];
      if (!j) throw new Error(`Knochen fehlt im Skelett: ${b}`);
      restQ[b] = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(W[byName.get(b)]));
      restT[b] = j.t;
    }
    const tq = Object.fromEntries(BONES.map((b) => [b, new Float32Array(n * 4)]));
    const hipT = new Float32Array(n * 3);
    // Welt je Bild (für die Marken)
    const world = Array.from({ length: n }, () => ({}));
    const worldM = Array.from({ length: n }, () => ({}));
    const dW = {}, q = new Quaternion(), qp = new Quaternion();
    // Haltungs-Korrektur: feste lokale Vor-Multiplikation je Knochen aus dem ersten Bild
    const fixL = {};
    if (POSE_FIX[clip]) {
      const w0 = {}, Rfix = {};
      for (const b of BONES) {
        const a = g.bones[b];
        w0[b] = new Quaternion(a[0], a[1], a[2], a[3]).multiply(restQ[b]).normalize();
      }
      // kumulative Korrektur eines Knochens: eigene oder (ohne eigene) die seiner Eltern
      const cum = (name) => { for (let i = byName.get(name); i >= 0; i = joints[i].parent) if (Rfix[joints[i].name]) return Rfix[joints[i].name]; return new Quaternion(); };
      for (const { bone, rot } of POSE_FIX[clip]) {
        const pn = joints[joints[byName.get(bone)].parent].name;
        const P = w0[pn] ?? new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(W[byName.get(pn)]));
        const R = figRot(rot);
        const Pn = cum(pn).clone().multiply(P);
        fixL[bone] = Pn.invert().multiply(R).multiply(P).normalize();
        Rfix[bone] = R;
      }
    }
    for (let f = 0; f < n; f++) {
      for (const b of BONES) {
        const a = g.bones[b];
        dW[b] = new Quaternion(a[f * 4], a[f * 4 + 1], a[f * 4 + 2], a[f * 4 + 3]).multiply(restQ[b]).normalize();
      }
      for (const b of BONES) {
        const pj = joints[joints[byName.get(b)].parent];
        // Eltern: animierter J_Bip-Knochen oder (Hüfte) die ruhende Wurzel
        if (dW[pj.name]) qp.copy(dW[pj.name]).invert();
        else qp.setFromRotationMatrix(new Matrix4().extractRotation(W[byName.get(pj.name)])).invert();
        q.copy(qp).multiply(dW[b]).normalize();
        if (fixL[b]) q.premultiply(fixL[b]).normalize();
        // stetige Vorzeichen (keine 360°-Sprünge beim Interpolieren)
        if (f > 0) {
          const o = (f - 1) * 4, t = tq[b];
          if (t[o] * q.x + t[o + 1] * q.y + t[o + 2] * q.z + t[o + 3] * q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        }
        q.toArray(tq[b], f * 4);
      }
      const ht = restT['J_Bip_C_Hips'];
      hipT[f * 3] = ht[0]; hipT[f * 3 + 1] = ht[1] + g.hipY[f]; hipT[f * 3 + 2] = ht[2];
      // Vorwärtskinematik für die Marken
      const M = {};
      for (const b of BONES) {
        const ji = byName.get(b), j = joints[ji];
        const pj = joints[j.parent];
        const parentM = M[pj.name] ?? W[byName.get(pj.name)];
        const t = b === 'J_Bip_C_Hips' ? [hipT[f * 3], hipT[f * 3 + 1], hipT[f * 3 + 2]] : j.t;
        M[b] = new Matrix4().multiplyMatrices(parentM, new Matrix4().compose(new Vector3(...t), new Quaternion().fromArray(tq[b], f * 4), new Vector3(...j.s)));
        world[f][b] = new Vector3().setFromMatrixPosition(M[b]);
        worldM[f][b] = M[b];
      }
    }
    const pre = `${sex}/${clip}`;
    const anim = doc.createAnimation(pre);
    const inAcc = doc.createAccessor(`${pre}/t`).setType('SCALAR').setArray(times).setBuffer(buf);
    for (const b of BONES) {
      const out = doc.createAccessor(`${pre}/${b}/r`).setType('VEC4').setArray(tq[b]).setBuffer(buf);
      const s = doc.createAnimationSampler().setInput(inAcc).setOutput(out).setInterpolation('LINEAR');
      anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(nodes[b]).setTargetPath('rotation').setSampler(s));
    }
    {
      const out = doc.createAccessor(`${pre}/hips/t`).setType('VEC3').setArray(hipT).setBuffer(buf);
      const s = doc.createAnimationSampler().setInput(inAcc).setOutput(out).setInterpolation('LINEAR');
      anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(nodes['J_Bip_C_Hips']).setTargetPath('translation').setSampler(s));
    }
    if (/^0[234]_/.test(clip)) {
      // 4.9.6c Teil 2: Haltung der Lauf-Clips (Mittel über den Clip) – Rumpf = Neigung Hüfte → Hals nach vorn (°), Brust-/Kopf-Blick =
      // Neigung der Blickachse (Ruhe −Z) von UpperChest/Head gegen die Waagrechte (− = zum Boden)
      const rq = new Quaternion(), dir = new Vector3();
      let lean = 0, chest = 0, head = 0;
      for (let f = 0; f < n; f++) {
        const h = world[f]['J_Bip_C_Hips'], k = world[f]['J_Bip_C_Neck'];
        lean += (Math.atan2(-(k.z - h.z), k.y - h.y) * 180) / Math.PI;
        for (const [b, add] of [['J_Bip_C_UpperChest', (v) => { chest += v; }], ['J_Bip_C_Head', (v) => { head += v; }]]) {
          rq.setFromRotationMatrix(new Matrix4().extractRotation(worldM[f][b])).multiply(restQ[b].clone().invert());
          dir.set(0, 0, -1).applyQuaternion(rq);
          add((Math.asin(Math.max(-1, Math.min(1, dir.y))) * 180) / Math.PI);
        }
      }
      console.log(`Haltung ${clip} ${sex}: Rumpf ${(lean / n).toFixed(1)}° Brust-Blick ${(chest / n).toFixed(1)}° Kopf-Blick ${(head / n).toFixed(1)}°`);
    }
    if (POSE_FIX[clip] && clip.startsWith('08')) {
      // Kontrolle: Lage der Waffenhand gegen den Kopf (Armatur-Raum, Mittel über den Clip)
      const avg = (b) => world.reduce((s, w) => s.add(w[b]), new Vector3()).multiplyScalar(1 / n).toArray().map((v) => +v.toFixed(3));
      console.log(`Haltungs-Korrektur ${clip} ${sex}: Kopf ${avg('J_Bip_C_Head')} Schulter ${avg('J_Bip_R_UpperArm')} Ellbogen ${avg('J_Bip_R_LowerArm')} Hand ${avg('J_Bip_R_Hand')} Finger ${avg('J_Bip_R_Middle1')}`);
    }
    if (sex === 'male') marks[clip].male = measure(clip, world, fps, n);
    else marks[clip].female = measure(clip, world, fps, n);
  }
}

/** Marken eines Clips aus den Weltlagen (Armature-Raum, Meter) */
function measure(clip, world, fps, n) {
  const out = {};
  if (/^0[234]_/.test(clip)) {
    // Fußaufsätze: Knöchel nahe am tiefsten Punkt; Tempo = Rückwärtsgleiten des Standfußes (Clip auf der Stelle)
    const steps = [];
    const speeds = [];
    for (const s of ['L', 'R']) {
      const ys = world.map((w) => w[`J_Bip_${s}_Foot`].y);
      const lo = Math.min(...ys), hi = Math.max(...ys);
      // Hysterese: Aufsatz unter 25 % des Hubs, Abheben über 50 % (Schleife: Zustand des letzten Bilds gilt am Anfang)
      const enter = lo + (hi - lo) * 0.25, leave = lo + (hi - lo) * 0.5;
      let was = false;
      for (let f = 0; f < n; f++) { if (ys[f] < enter) was = true; else if (ys[f] > leave) was = false; }
      // 4.9.6c Teil 2 (nur Clips in STEP_CONTACT): echter Bodenkontakt statt Hysterese am Knöchel – der Knöchel unterschreitet 25 % seines
      // Hubs schon im Abschwung (beim neuen Joggen 4 Bilder ≈ 130 ms zu früh). Hier zählt der Zehenballen unter 12 % seines Hubs, zwischen
      // zwei Bildern auf Bruchteile eingemittelt (Schleife: das letzte Bild gleicht dem ersten)
      if (STEP_CONTACT.has(clip)) {
        const ts = world.map((w) => w[`J_Bip_${s}_ToeBase`].y);
        const tlo = Math.min(...ts), thi = Math.max(...ts), th = tlo + (thi - tlo) * 0.12, m = n - 1;
        for (let f = 0; f < m; f++) {
          const a = ts[(f + m - 1) % m], b = ts[f];
          // 4.9.6e: nur ein Aufsatz, der hält (zwei weitere Bilder am Boden) – beim Slow Run streift der Ballen im Vorschwung kurz die Schwelle
          if (a > th && b <= th && ts[(f + 1) % m] <= th && ts[(f + 2) % m] <= th) steps.push({ t: r6((((f - 1 + (a - th) / (a - b)) % m) + m) % m / fps), foot: s });
        }
      }
      for (let f = 0; f < n; f++) {
        const on = ys[f] < enter || (was && ys[f] <= leave);
        if (on && !was && f < n - 1 && !STEP_CONTACT.has(clip)) steps.push({ t: r6(f / fps), foot: s });
        // fester Stand (unter 12 % des Hubs): der Fuß gleitet nach hinten (+Z, die Figur blickt nach −Z) – genau so schnell muss sie laufen
        if (f > 0 && ys[f] < lo + (hi - lo) * 0.12 && ys[f - 1] < lo + (hi - lo) * 0.12) {
          const a = world[f - 1][`J_Bip_${s}_Foot`], b = world[f][`J_Bip_${s}_Foot`];
          speeds.push((b.z - a.z) * fps);
        }
        was = on;
      }
    }
    steps.sort((a, b) => a.t - b.t);
    speeds.sort((a, b) => a - b);
    out.steps = steps;
    out.speed = r6(speeds[Math.floor(speeds.length / 2)] ?? 0);
    // 4.9.6e (nur Clips in STEP_CONTACT): beim Lauf mit Flugphase zählt die Hochebene des Standfußes (Werte ab 80 % des Höchstwerts) – der
    // Median über alle tiefen Bilder nimmt Aufsetzen und Abrollen mit und liegt 7 % zu niedrig (Füße würden beim Sollwert nach hinten wischen)
    if (STEP_CONTACT.has(clip) && speeds.length) {
      const top = speeds[speeds.length - 1], pl = speeds.filter((v) => v >= top * 0.8);
      out.speed = r6(pl[Math.floor(pl.length / 2)]);
    }
  }
  if (/^1[0-3]_/.test(clip)) {
    // Schwungfenster: Tempo der Waffenhand(e) gegen die Hüfte; Fenster = über 55 % der Spitze rund um die Spitze
    const hands = clip.startsWith('13') ? ['L', 'R'] : ['R'];
    const sp = [0];
    for (let f = 1; f < n; f++) {
      let m = 0;
      for (const s of hands) {
        const a = world[f - 1][`J_Bip_${s}_Hand`].clone().sub(world[f - 1]['J_Bip_C_Hips']);
        const b = world[f][`J_Bip_${s}_Hand`].clone().sub(world[f]['J_Bip_C_Hips']);
        m = Math.max(m, a.distanceTo(b) * fps);
      }
      sp.push(m);
    }
    let pk = 0;
    for (let f = 1; f < n; f++) if (sp[f] > sp[pk]) pk = f;
    let f0 = pk, f1 = pk;
    while (f0 > 0 && sp[f0 - 1] > sp[pk] * 0.55) f0--;
    while (f1 < n - 1 && sp[f1 + 1] > sp[pk] * 0.55) f1++;
    out.swing = [r6(f0 / (n - 1)), r6(f1 / (n - 1))];
    out.impact = r6(pk / (n - 1));
    out.peak = r6(sp[pk]);
  }
  return out;
}

const glbDir = join(root, 'public/assets/characters/mocap');
mkdirSync(glbDir, { recursive: true });
const io = new NodeIO();
const glbPath = join(glbDir, 'mocap496b.glb');
await io.write(glbPath, doc);
const size = statSync(glbPath).size;
console.log('GLB', glbPath, (size / 1024).toFixed(1), 'KB');

const ts = `// Erzeugt von scripts/mocap496b-pack.mjs aus den Blender-Übertragungen (tools/blender/mocap496b/retarget496b.py) – nicht von Hand ändern.
// Patch 4.9.6b: Marken der Mocap-Clips je Grundfigur. dur = Dauer (s); steps = Fußaufsätze (s, Fuß); speed = natürliches Lauftempo des Clips
// (m/s, Rückwärtsgleiten des Standfußes, Skelett-Maß); swing = Schwungfenster der Waffenhand (Anteil der Dauer), impact = schnellster Moment.
export interface MocapStep { t: number; foot: 'L' | 'R' }
export interface MocapMarks { steps?: MocapStep[]; speed?: number; swing?: [number, number]; impact?: number; peak?: number }
export interface MocapClipMarks { dur: number; fps: number; n: number; male: MocapMarks; female: MocapMarks }
export const MOCAP_MARKS: Record<string, MocapClipMarks> = ${JSON.stringify(marks)};
/** Größe des Animations-Bündels (Bytes, zur Messung) */
export const MOCAP_BUNDLE_BYTES = ${size};
`;
writeFileSync(join(root, 'src/data/mocap496bMarks.ts'), ts);
for (const [k, m] of Object.entries(marks)) console.log(k, m.dur, JSON.stringify(m.male));
