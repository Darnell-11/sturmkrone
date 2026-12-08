// Patch 4.9.6b – Mocap-Bündel laden (nach dem Hauptmenü) und an die Hero-Grundfiguren hängen.
// Die Clips sind in Blender auf das J_Bip-Skelett gebacken (scripts/mocap496b-pack.mjs): 24 Drehspuren + Hüft-Höhe je Grundfigur, Namen
// `male/<id>` und `female/<id>`. Hier bekommen sie den Figuren-Namen `mc:<id>`; Teil-Clips (nur Beine) entstehen auf Abruf.
import { AnimationClip } from 'three';
import { preload } from '../../core/preload';
import { MOCAP_FILE, mcName, type MocapId } from '../../data/mocap496b';
import type { HeroBase } from './heroKit';

let pending: Promise<boolean> | null = null;
/** Bytes und Ladezeit des Bündels (Messung) */
export const mocapStats = { loaded: false, ms: 0, clips: 0 };

/** Bündel laden und an beide Grundfiguren hängen (einmal; weitere Aufrufe warten auf denselben Lauf). false = fehlgeschlagen (KayKit bleibt) */
export function loadMocap(bases: Record<'male' | 'female', HeroBase>): Promise<boolean> {
  pending ??= (async () => {
    const t0 = performance.now();
    try {
      const g = await preload.loadGltf(`${import.meta.env.BASE_URL}${MOCAP_FILE}`);
      const by = { male: new Map<string, AnimationClip>(), female: new Map<string, AnimationClip>() };
      for (const c of g.animations) {
        const [sex, id] = c.name.split('/') as ['male' | 'female', MocapId];
        if (!by[sex] || !id) continue;
        // nur Drehspuren und die Hüft-Position (Sicherheit: Skalen- und Morph-Spuren gibt es im Bündel nicht)
        c.tracks = c.tracks.filter((t) => t.name.endsWith('.quaternion') || t.name === 'J_Bip_C_Hips.position');
        // Sprung, Dash und Vault: die Höhe liefert die Engine – die Hüfte des Darstellers darf nur wenig steigen (Hocke und Landung bleiben)
        const flat = HIP_FLAT[id];
        if (flat) flattenHipRise(c, flat[0], flat[1]);
        c.name = mcName(id);
        by[sex].set(c.name, c);
      }
      bases.male.mocap = by.male;
      bases.female.mocap = by.female;
      mocapStats.loaded = true;
      mocapStats.clips = by.male.size + by.female.size;
      mocapStats.ms = Math.round(performance.now() - t0);
      return true;
    } catch (e) {
      console.warn('Mocap-Bündel nicht geladen – KayKit bleibt', e);
      return false;
    }
  })();
  return pending;
}

/** Grenzen der Hüft-Höhe gegen das erste Bild (m nach oben, m nach unten) für Clips, deren Flughöhe die Engine liefert */
const HIP_FLAT: Partial<Record<MocapId, [number, number]>> = { '05_jump_air': [0.04, 0.22], '06_dash': [0.04, 0.3], '07_vault': [0.06, 0.25] };

/** Hüft-Höhe eines Clips gegen das erste Bild begrenzen (die Spur gehört dem Bündel, Änderung einmal beim Laden) */
export function flattenHipRise(c: AnimationClip, up: number, down: number) {
  const t = c.tracks.find((k) => k.name === 'J_Bip_C_Hips.position');
  if (!t) return;
  const v = t.values, y0 = v[1];
  for (let i = 1; i < v.length; i += 3) { const d = v[i] - y0; v[i] = y0 + (d > up ? up : d < -down ? -down : d); }
}

/** Bein-Knochen (inklusive Hüfte): Teil-Clip für das Laufen unter einem Angriff */
const LEG = /^J_Bip_(C_Hips|[LR]_(UpperLeg|LowerLeg|Foot|ToeBase))\./;
const legCache = new WeakMap<AnimationClip, AnimationClip>();

/** Nur-Beine-Fassung eines Clips (geteilt je Clip) */
export function legsOnly(clip: AnimationClip): AnimationClip {
  let c = legCache.get(clip);
  if (!c) {
    c = new AnimationClip(`${clip.name}#beine`, clip.duration, clip.tracks.filter((t) => LEG.test(t.name)));
    legCache.set(clip, c);
  }
  return c;
}
