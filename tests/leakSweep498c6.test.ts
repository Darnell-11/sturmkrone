// 4.9.8c-6 Teil 5 – Leck-Sweep: zentraler Schatten-Schutz für alle Schattenwerfer, zentraler Safe-Dispose für Modelle auf Abruf,
// 20-Wechsel-Leaktest über den AssetStreamingPool (Galionsfigur/Effekt-Wechsel wie in der Werft).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BoxGeometry, BufferGeometry, InstancedMesh, Mesh, MeshDepthMaterial, MeshDistanceMaterial, MeshStandardMaterial, Object3D, ShaderMaterial, Texture } from 'three';
import { AssetStreamingPool } from '../src/core/assetStreamingPool';
import { installShadowMapScrub, markShared, releaseOwned, releaseStats, scrubShadowMap } from '../src/render/dispose';
import { installShaderPool } from '../src/render/shaderPool';

/** Attrappe des Renderers: Eigenschaften je Tiefen-Material wie in three.js (`properties.get(depthMaterial).uniforms`) */
function fakeRenderer() {
  const props = new WeakMap<object, { uniforms?: Record<string, { value: unknown }> }>();
  return { properties: { get: (m: object) => { let p = props.get(m); if (!p) { p = {}; props.set(m, p); } return p; } } };
}

/** Zählt freigegebene Ressourcen über das `dispose`-Ereignis von three.js */
function tracker() {
  const live = new Set<object>();
  const track = <T extends { addEventListener: (t: 'dispose', f: () => void) => void }>(o: T): T => {
    live.add(o);
    o.addEventListener('dispose', () => live.delete(o));
    return o;
  };
  return { live, track };
}

describe('4.9.8c-6 Leck-Sweep: zentraler Schatten-Schutz', () => {
  it('jeder Schattenwerfer leert nach dem Zeichnen den Karten-Uniform des Tiefen-Materials – auch Kopien und künftige Modelle', () => {
    installShadowMapScrub();
    const r = fakeRenderer(), depth = new MeshDepthMaterial();
    const tex = new Texture();
    r.properties.get(depth).uniforms = { map: { value: tex } };
    // ein neues Netz (auch eine per clone() entstandene Kopie) erbt den Haken vom Prototyp: kein Lader muss daran denken
    const src = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map: tex }));
    const copy = src.clone();
    for (const m of [src, copy]) {
      r.properties.get(depth).uniforms!.map.value = tex;
      m.onAfterShadow(r as never, m as never, null as never, null as never, m.geometry, depth, null as never);
      expect(r.properties.get(depth).uniforms!.map.value).toBeNull();
    }
    expect(Object3D.prototype.onAfterShadow).toBe(scrubShadowMap);
    // Würfel-Schatten der Lampen (Abstands-Material) genauso
    const dist = new MeshDistanceMaterial();
    r.properties.get(dist).uniforms = { map: { value: tex } };
    copy.onAfterShadow(r as never, copy as never, null as never, null as never, copy.geometry, dist, null as never);
    expect(r.properties.get(dist).uniforms!.map.value).toBeNull();
  });

  it('Instanz-Netze (eigener Haken im Shader-Pool) leeren ebenfalls, eigene Shader-Uniforms bleiben unberührt', () => {
    installShadowMapScrub();
    installShaderPool();
    const r = fakeRenderer(), depth = new MeshDepthMaterial(), tex = new Texture();
    r.properties.get(depth).uniforms = { map: { value: tex } };
    const im = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 4);
    im.onAfterShadow(r as never, im as never, null as never, null as never, im.geometry, depth, null as never);
    expect(r.properties.get(depth).uniforms!.map.value).toBeNull();
    // ein ShaderMaterial als Tiefen-Material: der Uniform IST die Einstellung des Materials – nie anfassen
    const own = new ShaderMaterial({ uniforms: { map: { value: tex } } });
    r.properties.get(own).uniforms = own.uniforms;
    im.onAfterShadow(r as never, im as never, null as never, null as never, im.geometry, own, null as never);
    expect(own.uniforms.map.value).toBe(tex);
  });

  it('der Renderer installiert den Schutz beim Anlegen, die Lader nutzen den zentralen Safe-Dispose', () => {
    const rnd = readFileSync('src/render/renderer.ts', 'utf8');
    expect(rnd).toMatch(/installShaderPool\(\);[\s\S]{0,200}installShadowMapScrub\(\);/);
    for (const f of ['src/entities/ship/shipProps.ts', 'src/world/tenderLive.ts', 'src/entities/ship/goldMasterModel.ts', 'src/entities/character/heroWeapons.ts', 'src/entities/character/gear/glbGear.ts']) {
      expect(readFileSync(f, 'utf8'), f).toMatch(/releaseOwned\(/);
    }
  });
});

describe('4.9.8c-6 Leck-Sweep: zentraler Safe-Dispose', () => {
  it('gibt alles Eigene frei – auch gegen Kopien geschützte Vorlagen –, Texturen fremder Materialien bleiben, kein doppeltes Freigeben', () => {
    const t = tracker();
    // Vorlagen der Props sind gegen `disposeObject` ihrer Kopien geschützt (markShared) und gehören trotzdem dem Satz
    const geo = markShared(t.track(new BoxGeometry())), tex = markShared(t.track(new Texture()));
    const foreignTex = t.track(new Texture());
    const mat = markShared(t.track(new MeshStandardMaterial({ map: foreignTex })));
    const set = { geos: [geo] as BufferGeometry[], mats: [mat], textures: [tex, null] };
    const before = { ...releaseStats };
    releaseOwned(set);
    expect(t.live.has(geo) || t.live.has(mat) || t.live.has(tex)).toBe(false);
    // die Textur am Material steht nicht in der Liste: sie bleibt (Materialien geben ihre Karten nicht mit frei)
    expect(t.live.has(foreignTex)).toBe(true);
    expect(set.geos.length + set.mats.length + set.textures.length).toBe(0);
    expect(releaseStats.geos - before.geos).toBe(1);
    expect(releaseStats.textures - before.textures).toBe(1);
    releaseOwned(set);
    expect(releaseStats.geos - before.geos).toBe(1);
    // Maps und Sets werden ebenso geleert (Rollen-Netze der Waffen-Kits)
    const roles = new Map([['steel', t.track(new BoxGeometry()) as BufferGeometry]]);
    releaseOwned({ geos: roles.values() });
    expect(t.live.size).toBe(1);
  });

  it('20-Wechsel-Leaktest: Galionsfigur, Gold-Fassung und Effekt-Träger 20-mal tauschen – nur der ausgerüstete Satz bleibt im Speicher', async () => {
    const t = tracker();
    const pool = new AssetStreamingPool(512 * 1024 * 1024);
    const FIGS = ['storm_lion', 'bone_kraken', 'iron_valkyrie', 'ghost_siren', 'leviathan_skull', 'obsidian_phoenix', 'crowned_reaper'];
    const FX = ['hellfire', 'ghostfire', 'storm_lightning', 'royal_embers', 'bloodmoon_abyss'];
    // ein Satz wie aus dem Pack-Schritt: Geometrie je Rolle, ein Material je Rolle, Albedo/Normal/ORM
    const loadSet = async () => ({
      geos: [t.track(new BoxGeometry()), t.track(new BoxGeometry())] as BufferGeometry[],
      mats: [t.track(new MeshStandardMaterial()), t.track(new MeshStandardMaterial())],
      textures: [t.track(new Texture()), t.track(new Texture()), t.track(new Texture())],
    });
    const scope = 'ship:cosmetic';
    let loads = 0;
    for (let i = 0; i < 20; i++) {
      // Single-Active-Cosmetic: erst den alten Bereich verlassen (sofortiges Safe-Dispose), dann den neuen Satz holen
      pool.leaveScope(scope);
      const fig = `${FIGS[i % FIGS.length]}${i % 2 ? '_gold' : ''}`, fx = FX[i % FX.length];
      for (const key of [`fig:${fig}`, `fx:${fx}`]) {
        await pool.get(key, async () => { loads++; return loadSet(); }, { scope, bytes: () => 1, dispose: releaseOwned });
      }
      // nach jedem Wechsel liegen genau zwei Sätze im Speicher (Figur + Effekt-Träger)
      expect(t.live.size, `Wechsel ${i + 1}`).toBe(2 * 7);
    }
    expect(loads).toBe(40);
    pool.leaveScope(scope);
    expect(t.live.size).toBe(0);
    expect(pool.stats.entries).toBe(0);
  });
});

describe('4.9.8c-6 Kosmetik-Budget: nur das eigene Schiff, fremde Schiffe in der Hoch-Fassung', () => {
  it('fremde Schiffe holen unter Kino Ultra ihre Kanonen, Wappen und Möbel als Hoch-Modell unter eigenem Schlüssel', async () => {
    const { fremdKey, propBase, propBytesOf, propFile, isFremd, BASE_PROP_IDS, CANNON_PROP } = await import('../src/entities/ship/shipProps');
    const t4 = CANNON_PROP[3];
    // eigenes Schiff und alle Stufen unter Ultra: Kennung unverändert
    expect(fremdKey(t4, true, 'ultra')).toBe(t4);
    expect(fremdKey(t4, false, 'high')).toBe(t4);
    expect(fremdKey(t4, false, 'mobile')).toBe(t4);
    // Grundausstattung teilen alle Schiffe
    for (const id of BASE_PROP_IDS) expect(fremdKey(id, false, 'ultra')).toBe(id);
    // fremdes Schiff unter Kino Ultra: Hoch-Fassung, eigener Schlüssel, nie doppelt angehängt
    const k = fremdKey(t4, false, 'ultra');
    expect(k).not.toBe(t4);
    expect(isFremd(k)).toBe(true);
    expect(propBase(k)).toBe(t4);
    expect(fremdKey(k, false, 'ultra')).toBe(k);
    expect(propFile(k, 'ultra')).toBe(propFile(t4, 'high'));
    expect(propFile(k, 'ultra')).toMatch(/cannon_t4_bronze_high\.glb$/);
    expect(propBytesOf(k, true)).toBe(propBytesOf(t4, false));
    expect(propBytesOf(k, true)).toBeLessThan(propBytesOf(t4, true) / 2);
  });

  it('Fremd- und Mitspieler-Fassungen zählen getrennt vom Kit des eigenen Schiffs; Kosmetik nur am eigenen und an Mitspieler-Schiffen (4.9.8c-6b)', () => {
    const props = readFileSync('src/entities/ship/shipProps.ts', 'utf8');
    expect(props).toMatch(/if \(isFremd\(id\)\) set\.fremdBytes \+= r\.bytes; else if \(isPeerProp\(id\)\) set\.peerBytes \+= r\.bytes; else set\.bytes \+= r\.bytes;/);
    expect(props).toMatch(/if \(isFremd\(id\)\) set\.fremdBytes -= r\.bytes; else if \(isPeerProp\(id\)\) set\.peerBytes -= r\.bytes; else set\.bytes -= r\.bytes;/);
    const gm = readFileSync('src/entities/ship/goldMasterModel.ts', 'utf8');
    expect(gm).toMatch(/assetPool\.resize\(gmFremdKey\(kit\.tier\), fb\)/);
    expect(gm).toMatch(/assetPool\.resize\(gmPeerKey\(kit\.tier\), pb\)/);
    const builder = readFileSync('src/entities/ship/shipBuilder.ts', 'utf8');
    expect(builder).toMatch(/fitCosmetics\(gfit, c\.id, own \|\| peer \? look : NO_COSMETICS/);
    expect(builder).toMatch(/gmCoreNeeds\(c\.id, evo\)\.map\(gfit\.key\)/);
    const ship = readFileSync('src/entities/ship/ship.ts', 'utf8');
    expect(ship.match(/shipCosmeticPlan\(this\.cls\.id, look, this\.hero, this\.own, this\.peerCos/g)?.length).toBe(2);
    expect(ship).toMatch(/this\.peerCos = peer && !this\.own;/);
    // nur das Mitspieler-Schiff der geteilten Welt (`mmo`) baut mit Kosmetik, alle KI-Schiffe ohne
    const naval = readFileSync('src/naval/naval.ts', 'utf8');
    expect(naval.match(/Ship\.buildSteps\([^\n]*, false, !!mmo\)/g)?.length).toBe(1);
    expect(naval).not.toMatch(/new Ship\([^\n]*, true\)\s*;/);
    const sea = readFileSync('src/world/seaWorld.ts', 'utf8');
    expect(sea).toMatch(/new Ship\(this\.scene, tier, \{ \.\.\.l \}, this\.playerFaction, 0, false, evo, undefined, true\)/);
    // Mitspieler-Schiffe tragen Kosmetik nur über die Zuteilung des Mitspieler-Budgets (`grantLook`), nie direkt aus dem Steckbrief
    const mmo = readFileSync('src/world/mmoLive.ts', 'utf8');
    expect(mmo).not.toMatch(/look\.fig\s*=/);
    expect(mmo).toMatch(/Object\.assign\(look, grantLook\(grant\)\)/);
  });
});
