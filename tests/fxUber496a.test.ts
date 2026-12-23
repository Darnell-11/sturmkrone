import { describe, expect, it } from 'vitest';
import { mergeShaders } from '../src/render/uberShader';
import { FOG_PARTS, NOFOG_PARTS, NOFOG_PART, FOG_PART, fogFx, nofogFx } from '../src/render/fxShaderParts';
import { CONE_FRAG, CONE_VERT, EMBER_FRAG, EMBER_VERT, FLAME_FRAG, FLAME_VERT, SMOKE_FRAG, SMOKE_VERT } from '../src/render/flameShaders';

/** 4.9.6a – Pool C: gebündelte Uniform-Shader (ein Quelltext je Effekt-Familie, Teil über `uSkPart`) */
describe('Gebündelte Effekt-Shader (4.9.6a)', () => {
  const decls = (src: string) => {
    const m = new Map<string, string>();
    for (const line of src.split('\n')) {
      const d = /^(attribute|uniform|varying)\s+(\w+)\s+(\w+)/.exec(line.trim());
      if (d) {
        expect(m.has(d[3]), `${d[3]} doppelt deklariert`).toBe(false);
        m.set(d[3], d[2]);
      }
    }
    return m;
  };

  it('jede Familie hat genau einen main und einen Zweig je Teil', () => {
    for (const [sh, n] of [[nofogFx(), NOFOG_PARTS.length], [fogFx(), FOG_PARTS.length]] as const) {
      for (const src of [sh.vertexShader, sh.fragmentShader]) {
        expect(src.match(/\bvoid\s+main\s*\(/g)?.length).toBe(1);
        for (let i = 0; i < n; i++) expect(src).toContain(`if (uSkPart == ${i}) skPart${i}();`);
        expect(src).not.toMatch(/#\s*define/);
        decls(src);
      }
    }
  });

  it('Teil-Nummern decken alle Teile ab', () => {
    expect(Object.values(NOFOG_PART).sort((a, b) => a - b)).toEqual(NOFOG_PARTS.map((_, i) => i));
    expect(Object.values(FOG_PART).sort((a, b) => a - b)).toEqual(FOG_PARTS.map((_, i) => i));
  });

  it('Kopf-Bausteine (Nebel) stehen einmal im Kopf, Anweisungs-Bausteine bleiben in den Teilen', () => {
    const f = fogFx();
    expect(f.vertexShader.match(/#include <fog_pars_vertex>/g)?.length).toBe(1);
    expect(f.fragmentShader.match(/#include <fog_pars_fragment>/g)?.length).toBe(1);
    // 6.0: ein Teil darf den Nebel in zwei Zweigen rechnen (Lichttropfen der Teilchen kehren früher zurück) – kein Aufruf geht verloren, keiner kommt dazu
    const fogCalls = FOG_PARTS.map((q) => q.frag.match(/#include <fog_fragment>/g)?.length ?? 0);
    expect(Math.min(...fogCalls)).toBeGreaterThanOrEqual(1);
    expect(f.fragmentShader.match(/#include <fog_fragment>/g)?.length).toBe(fogCalls.reduce((x, y) => x + y, 0));
    // Kopf vor dem ersten Teil
    expect(f.fragmentShader.indexOf('fog_pars_fragment')).toBeLessThan(f.fragmentShader.indexOf('void skPart0'));
  });

  it('gleichnamige Hilfsfunktionen werden je Teil umbenannt, widersprüchliche Typen verweigert', () => {
    const a = { vert: 'varying float vA;\nfloat h(float x) { return x; }\nvoid main() { vA = h(1.0); gl_Position = vec4(0.0); }', frag: 'varying float vA;\nvoid main() { gl_FragColor = vec4(vA); }' };
    const b = { vert: 'varying float vA;\nfloat h(float x) { return 2.0 * x; }\nvoid main() { vA = h(2.0); gl_Position = vec4(0.0); }', frag: 'varying float vA;\nvoid main() { gl_FragColor = vec4(vA); }' };
    const m = mergeShaders([a, b]);
    expect(m.vertexShader).toContain('h_p0(');
    expect(m.vertexShader).toContain('h_p1(');
    expect(m.vertexShader.match(/varying float vA;/g)?.length).toBe(1);
    const c = { vert: 'varying vec2 vA;\nvoid main() { vA = vec2(0.0); gl_Position = vec4(0.0); }', frag: 'varying vec2 vA;\nvoid main() { gl_FragColor = vec4(vA, 0.0, 1.0); }' };
    expect(() => mergeShaders([a, c])).toThrow(/zwei Typen/);
    expect(() => mergeShaders([{ vert: '#define X 1\nvoid main() {}', frag: 'void main() {}' }])).toThrow(/#define/);
  });

  it('Feuer-Schichten (Flamme, Funken, Rauch, Kegel) lassen sich bündeln', () => {
    const m = mergeShaders([{ vert: SMOKE_VERT, frag: SMOKE_FRAG }, { vert: CONE_VERT, frag: CONE_FRAG }, { vert: FLAME_VERT, frag: FLAME_FRAG }, { vert: EMBER_VERT, frag: EMBER_FRAG }]);
    expect(m.parts).toBe(4);
    decls(m.vertexShader);
    decls(m.fragmentShader);
  });
});
