import type { AnimationClip, Object3D, SkinnedMesh } from 'three';
import { preload } from '../../core/preload';
import { Vector3 } from 'three';
import { ANIM_FILES } from '../../data/animations';
import type { VroidBase } from './vroid';
import { START_MODELS, loadGearModels } from './gear/glbGear';
import { heroBases, heroPrefetch, type HeroBase } from './heroKit';
import { loadMocap } from './mocap';
import { HERO_SETS } from '../../data/heroWear';
import { defaultLook, type CharacterLook } from '../../data/characterParts';
import type { Gender } from '../../data/characterParts';

const BASE = `${import.meta.env.BASE_URL}assets/characters/kaykit/`;

/**
 * Patch 4.9.5: Skelette, Animationen und Ausrüstungsmodelle aller Figuren.
 * Vor dem Hauptmenü gibt es nur die Hero-Skelette (aus den Daten, 0 Bytes Download) – jede Figur hat damit Knochen, Sockets und einen Mischer.
 * Nach dem Hauptmenü lädt `load()` die KayKit-Animationen, die Ausrüstungsmodelle und im Hintergrund Körper und Starter-Kleidung; wartende
 * Figuren werden danach angezogen (`Character.heroArrived`).
 */
export class CharacterAssets {
  /** Bis 4.9.4: VRoid-Grundfiguren – seit 4.9.5 nie mehr geladen (bleibt für ältere Prüfwerkzeuge null) */
  vroid: { male: VroidBase; female: VroidBase } | null = null;
  /** Hero-Grundfiguren (sofort da) */
  readonly hero: Record<Gender, HeroBase> = heroBases();
  /** KayKit-Skelett (Quelle der Animationen), erst nach `load()` */
  rig: Object3D | null = null;
  readonly boneIndex: Record<string, number> = {};
  readonly clips = new Map<string, AnimationClip>();
  /** Animationen und Ausrüstungsmodelle geladen */
  loaded = false;
  private pending: Promise<void> | null = null;
  /** Wird nach dem Laden gerufen (Figuren anziehen, Waffen neu anlegen) */
  onLoaded: (() => void) | null = null;

  /** Sofort, ohne Download (vor dem Hauptmenü) */
  static shell(): CharacterAssets { return new CharacterAssets(); }

  /** Nach dem Hauptmenü: Animationen und Ausrüstungsmodelle (einmal; weitere Aufrufe warten auf denselben Lauf) */
  load(onProgress?: (done: number, total: number) => void): Promise<void> {
    this.pending ??= this.run(onProgress);
    return this.pending;
  }

  private async run(onProgress?: (done: number, total: number) => void) {
    const files = ['Mannequin_Medium', ...ANIM_FILES];
    let done = 0;
    const results = await Promise.all(files.map(async (f) => {
      const g = await preload.loadGltf(`${BASE}${f}.glb`);
      onProgress?.(++done, files.length);
      return g;
    }));
    const rig = results[0].scene;
    let skinned: SkinnedMesh | null = null;
    rig.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh && !skinned) skinned = o as SkinnedMesh; });
    if (!skinned) throw new Error('Skelett-Vorlage ohne Skin');
    (skinned as SkinnedMesh).skeleton.bones.forEach((b, i) => { this.boneIndex[b.name] = i; });
    for (const r of results.slice(1)) {
      for (const c of r.animations) {
        // Positionsspuren außer der Hüfte entfernen (Figuren mit anderen Maßen sollen nicht verzerren)
        c.tracks = c.tracks.filter((t) => (!t.name.endsWith('.position') || t.name.startsWith('hips.')) && !t.name.endsWith('.scale'));
        if (!this.clips.has(c.name)) this.clips.set(c.name, c);
      }
    }
    this.rig = rig;
    const slot = new Vector3(0, 0.096, -0.058);
    for (const hb of Object.values(this.hero)) hb.attachSource(rig, this.clips, slot);
    // 4.9.6b: Mocap-Bündel der Spielfigur (Animationen ohne Netz, < 1 MB) parallel zu den Ausrüstungsmodellen – nur nach dem Hauptmenü
    const mocap = loadMocap(this.hero);
    // Ausrüstungsmodelle aus Blender (Waffen, Helme …; fehlende Dateien werden übersprungen)
    await loadGearModels(START_MODELS);
    await mocap;
    // Körper beider Seiten und die drei Starter-Sets (Editor, Stadt) – die übrigen Teile lädt jede Figur bei Bedarf
    await heroPrefetch(starterLooks());
    this.loaded = true;
    this.onLoaded?.();
  }
}

/** Aussehen, deren Teile nach dem Menü vorab geladen werden: beide Grundfiguren in Unterwäsche und in den drei Starter-Sets */
function starterLooks(): CharacterLook[] {
  const out: CharacterLook[] = [];
  for (const gender of ['male', 'female'] as const) {
    const base: CharacterLook = { ...defaultLook('pirat'), gender, top: 'keiner', legs: 'keiner', feet: 'keiner', hands: 'keiner', hat: 'keiner', hair: defaultLook('pirat', gender).hair, beard: 'keiner' };
    out.push(base);
    for (const s of HERO_SETS) out.push({ ...base, top: s.top, legs: s.legs, feet: s.feet });
  }
  return out;
}
