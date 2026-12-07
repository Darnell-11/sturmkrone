/**
 * 4.9.6a – Gebündelte Uniform-Shader (Pool C): mehrere eigenständige Shader einer Familie (Flamme, Funken, Rauch, Lichtkegel …) werden zu
 * EINEM Quelltext zusammengeführt. Jeder Teil behält seinen `main` als eigene Funktion; welcher Teil läuft, entscheidet die Uniform
 * `uSkPart` je Material. Alle Materialien der Familie teilen sich damit ein Programm (gleicher Quelltext, gleiche Schalter), die Werte
 * stehen weiter je Material in eigenen Uniforms.
 *
 * Regeln für die Teile (prüft `mergeShaders` und wirft sonst):
 *  - kein `#define`; `#include <…_pars_…>` und `<common>` wandern einmal in den Kopf, alle übrigen `#include` bleiben an ihrer Stelle
 *    im Teil (`fog_vertex`, `colorspace_fragment` …),
 *  - gleichnamige `attribute`/`uniform`/`varying` müssen denselben Typ haben (sie werden geteilt),
 *  - Hilfsfunktionen dürfen gleich heißen: sie werden je Teil umbenannt (`name_p0`, `name_p1` …).
 * Rein (ohne three.js), damit ein Test die Zusammenführung prüfen kann.
 */
export interface ShaderPart { vert: string; frag: string }
export interface MergedShader { vertexShader: string; fragmentShader: string; parts: number }

const DECL_RE = /^\s*(attribute|uniform|varying)\s+(\w+)\s+(\w+)\s*(\[[^\]]*\])?\s*;\s*(\/\/.*)?$/;
const FUNC_RE = /^\s*(?:float|vec2|vec3|vec4|int|bool|mat2|mat3|mat4|void)\s+(\w+)\s*\(/;

interface Split { decls: Map<string, { kind: string; type: string; line: string }>; heads: string[]; body: string }

/** Deklarationen herauslösen, Hilfsfunktionen umbenennen, `main` → `skPart<i>` */
function splitPart(src: string, i: number, stage: string): Split {
  if (/#\s*define/.test(src)) throw new Error(`uberShader: Teil ${i} (${stage}) enthält #define`);
  const decls = new Map<string, { kind: string; type: string; line: string }>();
  const heads: string[] = [];
  const keep: string[] = [];
  for (const line of src.split('\n')) {
    // Kopf-Bausteine von three.js (Deklarationen) einmal nach oben; Anweisungs-Bausteine bleiben im Teil
    const inc = /^\s*#include\s*<(\w+)>/.exec(line);
    if (inc && (inc[1] === 'common' || inc[1].includes('_pars_'))) { heads.push(`#include <${inc[1]}>`); continue; }
    const m = DECL_RE.exec(line);
    if (m) { decls.set(m[3], { kind: m[1], type: m[2] + (m[4] ?? ''), line: `${m[1]} ${m[2]} ${m[3]}${m[4] ?? ''};` }); continue; }
    keep.push(line);
  }
  let body = keep.join('\n');
  const names = new Set<string>();
  for (const line of keep) {
    const f = FUNC_RE.exec(line);
    if (f && f[1] !== 'main') names.add(f[1]);
  }
  for (const n of names) body = body.replace(new RegExp(`\\b${n}\\s*\\(`, 'g'), `${n}_p${i}(`);
  body = body.replace(/\bvoid\s+main\s*\(\s*\)/, `void skPart${i}()`);
  if (!body.includes(`void skPart${i}()`)) throw new Error(`uberShader: Teil ${i} (${stage}) ohne main`);
  return { decls, heads, body };
}

function mergeStage(srcs: string[], stage: string): string {
  const all = new Map<string, { kind: string; type: string; line: string }>();
  const heads: string[] = [];
  const bodies: string[] = [];
  srcs.forEach((s, i) => {
    const sp = splitPart(s, i, stage);
    for (const [n, d] of sp.decls) {
      const prev = all.get(n);
      if (prev && (prev.type !== d.type || prev.kind !== d.kind)) throw new Error(`uberShader: ${n} hat zwei Typen (${prev.kind} ${prev.type} / ${d.kind} ${d.type})`);
      all.set(n, d);
    }
    for (const h of sp.heads) if (!heads.includes(h)) heads.push(h);
    bodies.push(sp.body);
  });
  // `common` zuerst (Hilfsfunktionen der three.js-Bausteine), danach die übrigen Kopf-Bausteine
  heads.sort((a, b) => Number(b.includes('<common>')) - Number(a.includes('<common>')));
  const head = ['uniform int uSkPart;', ...heads, ...[...all.values()].map((d) => d.line)].join('\n');
  const disp = srcs.map((_, i) => `${i ? 'else ' : ''}if (uSkPart == ${i}) skPart${i}();`).join('\n  ');
  return `${head}\n${bodies.join('\n')}\nvoid main() {\n  ${disp}\n}\n`;
}

export function mergeShaders(parts: ShaderPart[]): MergedShader {
  return {
    vertexShader: mergeStage(parts.map((p) => p.vert), 'vert'),
    fragmentShader: mergeStage(parts.map((p) => p.frag), 'frag'),
    parts: parts.length,
  };
}
