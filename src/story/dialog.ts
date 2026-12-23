import { TALKS } from '../data/dialogs';
import type { ExpressionId } from '../data/characterRig';
import type { QuestDef, ShopKind } from '../data/quests';
import { MEMORY_GREETINGS, type SceneChoice, type SceneDo, type SceneNode, type StoryScene } from '../data/storyScenes';
import { condOk, fillText, type StoryFacts, type StoryGift, type StoryKey } from './storyState';

/** Wer spricht (Bewohner der Stadt und der Dörfer, 6.0 auch Hafenmeister und Offiziere) */
export interface DialogNpc { id: string; name: string; title: string; greet: string[]; shop?: ShopKind }

/** 6.0: Szene der Geschichte, die dieses Gespräch führt */
export interface SceneCtx {
  q: QuestDef;
  scene: StoryScene;
  /** Platzhalter {name}, {offizier} … */
  vars: Readonly<Record<string, string>>;
  /** Antwort mit Merker gewählt */
  pick(key: StoryKey, value: string): void;
  /** Wirkung einer Antwort (Zeit bis zum Abend) */
  act(what: SceneDo): void;
  /** Geschenk der Geschichte übergeben (Liefertext für die Hinweiszeile oder null) */
  gift(what: StoryGift): string | null;
  /** Schlussknoten erreicht: Schritt abschließen. Liefert den Hinweis (Lohn, nächstes Ziel) */
  finish(): string;
}

/** Was das Gespräch vom Spiel braucht (und worüber es zurückmeldet) */
export interface DialogCtx {
  npc: DialogNpc;
  /** Aufträge, die die Person gerade anbietet */
  offers(): QuestDef[];
  /** Laufende Aufträge dieser Person mit dem aktuellen Schritt */
  running(): { q: QuestDef; step: string }[];
  introOf(q: QuestDef): string;
  rewardText(q: QuestDef): string;
  accept(id: string): void;
  /** Soeben abgeschlossene Aufträge (Abgabe beim Ansprechen) */
  done: QuestDef[];
  /** 6.0: Stand der Geschichte (Begrüßungen und Themen mit Bedingung) */
  facts?: StoryFacts;
  /** 6.0: Szene der Hauptgeschichte (spielt vor der Hauptauswahl) */
  scene?: SceneCtx | null;
}

export type ChoiceKind = 'quest' | 'accept' | 'shop' | 'bye' | 'normal';

/** 6.0: Regie einer Zeile (Sprecher, Miene, Gesten); gleiche Reihenfolge wie `DialogView.lines` */
export interface LineCue {
  /** die Spielfigur spricht (Gegenschuss) */
  self?: boolean;
  mood?: ExpressionId;
  /** Neigung zu Gesten 0 … 1 */
  g?: number;
}

/** Was der Bildschirm zeigt: Sprecher, Zeilen (nacheinander) und die Antworten danach */
export interface DialogView {
  speaker: string;
  title: string;
  lines: string[];
  cues: LineCue[];
  choices: { id: string; label: string; kind: ChoiceKind; mood?: ExpressionId }[];
  /** Hinweis in der Zeile unter dem Text (Belohnung, Auftrag angenommen) */
  note?: string;
  /** Szene der Geschichte (die Kamera zeigt während der Antworten die Spielfigur) */
  story?: boolean;
}

export type DialogStep = { view: DialogView } | { end: true } | { shop: true; /** Baldos Rekrutierungstisch (Dienstakten) */ table?: boolean };

const SHOP_LABEL: Record<ShopKind, string> = {
  smith: 'Waffen & Rüstung ansehen', market: 'Proviant kaufen', shrine: 'Zum Faji-Schrein', shipyard: 'Zur Werft',
  tavern: 'Zur Theke (Rasten, Würfeln)', harbor: 'Seekarte & Logbuch',
};

/** Höchstens so viele Sätze und Zeichen je Tafel */
export const PANEL_SENTENCES = 3;
export const PANEL_CHARS = 200;

const count = (t: string, c: string) => { let n = 0; for (const x of t) if (x === c) n++; return n; };
const ENDS = /[.!?…]["“”']?$/;

/** Einen Text in Sätze teilen (Auslassungspunkte mitten im Satz und Zitate bleiben zusammen) */
export function sentences(text: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (const w of text.split(/\s+/).filter(Boolean)) {
    cur = cur ? `${cur} ${w}` : w;
    // Zitat noch offen („… ohne Schluss“)? Dann gehört der nächste Satz dazu – es sei denn, das Zitat ist länger als eine Tafel
    if (ENDS.test(w) && !(w.endsWith('…') && w.length === 1) && (count(cur, '„') <= count(cur, '“') || cur.length > PANEL_CHARS * 0.6)) { out.push(cur); cur = ''; }
  }
  if (cur) out.push(cur);
  return out;
}

/** 6.0: lange Texte in Tafeln zerlegen: höchstens drei Sätze und rund zweihundert Zeichen, nie mitten im Satz */
export function panels(text: string): string[] {
  const out: string[] = [];
  let cur = '', n = 0;
  for (const s of sentences(text)) {
    if (cur && (n >= PANEL_SENTENCES || cur.length + s.length + 1 > PANEL_CHARS)) { out.push(cur); cur = ''; n = 0; }
    cur = cur ? `${cur} ${s}` : s;
    n++;
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Verzweigtes Gespräch. Ablauf: Szene der Hauptgeschichte (falls eine ansteht), dann Hauptauswahl → Auftrag (Angebot → annehmen), Thema (Knoten mit
 * Antworten), Laden, Abschied. Rein logisch (ohne Darstellung), damit es sich testen lässt.
 */
export class DialogSession {
  private first = true;
  private node: SceneNode | null = null;

  constructor(private ctx: DialogCtx) {}

  private view(lines: string[], choices: DialogView['choices'], note?: string, cues: LineCue[] = []): DialogView {
    return { speaker: this.ctx.npc.name, title: this.ctx.npc.title, lines, cues: lines.map((_, i) => cues[i] ?? {}), choices, note };
  }

  /** Begrüßung: die letzte passende Erinnerung an die Geschichte, sonst eine der festen Zeilen */
  private greeting(): string {
    const c = this.ctx, f = c.facts;
    const fit = f ? (MEMORY_GREETINGS[c.npc.id] ?? []).filter((g) => condOk(g.when, f)) : [];
    return fit.length ? fit[fit.length - 1].t : c.npc.greet[Math.floor(Math.random() * c.npc.greet.length)] ?? 'Ja?';
  }

  /** Hauptauswahl: Begrüßung (oder Dank für erledigte Aufträge) und alles, was man tun kann */
  menu(note?: string): DialogView {
    const c = this.ctx;
    const t = TALKS[c.npc.id];
    let lines: string[];
    if (this.first && c.done.length) {
      lines = c.done.flatMap((q) => panels(q.outro));
      note = c.done.map((q) => `Auftrag erfüllt: ${q.title} – ${c.rewardText(q)}`).join(' · ');
    } else if (this.first) lines = [this.greeting()];
    else lines = ['Sonst noch etwas?'];
    this.first = false;
    const choices: DialogView['choices'] = [];
    for (const q of c.offers()) choices.push({ id: `q:${q.id}`, label: `${q.main ? 'Hauptauftrag' : 'Auftrag'}: ${q.title}`, kind: 'quest' });
    for (const r of c.running()) choices.push({ id: `r:${r.q.id}`, label: `Wie läuft es mit „${r.q.title}“?`, kind: 'normal' });
    for (const topic of t?.topics ?? []) if (!topic.when || !c.facts || condOk(topic.when, c.facts)) choices.push({ id: `t:${topic.to}`, label: topic.t, kind: 'normal' });
    if (c.npc.shop) choices.push({ id: 'shop', label: SHOP_LABEL[c.npc.shop], kind: 'shop' });
    if (c.npc.shop === 'tavern') choices.push({ id: 'table', label: 'An den Tisch mit den Dienstakten', kind: 'shop' });
    choices.push({ id: 'bye', label: 'Auf Wiedersehen.', kind: 'bye' });
    return this.view(lines, choices, note);
  }

  start(): DialogView { return this.ctx.scene ? this.sceneView(this.ctx.scene.scene.start) : this.menu(); }

  // ---------- Szenen der Hauptgeschichte ----------

  /** Einen Knoten der Szene zeigen; `said`: Antwort der Spielfigur, die ihn ausgelöst hat (wird zuerst gesprochen) */
  private sceneView(id: string, said?: SceneChoice): DialogView {
    const sc = this.ctx.scene!, facts = this.ctx.facts ?? { done: () => false, pick: () => undefined };
    const lines: string[] = [], cues: LineCue[] = [], notes: string[] = [];
    if (said) { lines.push(fillText(said.t, sc.vars)); cues.push({ self: true, mood: said.mood ?? 'gespraech', g: 0.5 }); }
    let node = sc.scene.nodes[id];
    // Knoten ohne Antwort laufen in einem Stück weiter
    for (let guard = 0; node && guard < 12; guard++) {
      if (node.gift) { const g = sc.gift(node.gift); if (g) notes.push(g); }
      for (const l of node.lines) {
        if (!condOk(l.when, facts)) continue;
        lines.push(fillText(l.t, sc.vars));
        cues.push({ mood: l.mood, g: l.g });
      }
      if (!node.next) break;
      node = sc.scene.nodes[node.next];
    }
    this.node = node ?? null;
    let choices: DialogView['choices'];
    if (!node || node.end) {
      notes.push(sc.finish());
      this.ctx.scene = null;
      this.first = false;
      this.node = null;
      choices = [{ id: 'bye', label: 'Ich mache mich auf den Weg.', kind: 'bye' }, { id: 'menu', label: 'Noch etwas anderes.', kind: 'normal' }];
    } else {
      choices = (node.choices ?? []).map((c, i) => ({ c, i })).filter(({ c }) => condOk(c.when, facts))
        .map(({ c, i }) => ({ id: `s:${i}`, label: fillText(c.t, sc.vars), kind: 'normal' as const, mood: c.mood }));
    }
    return { ...this.view(lines, choices, notes.filter(Boolean).join(' · ') || undefined, cues), story: true };
  }

  choose(id: string): DialogStep {
    const c = this.ctx;
    if (id === 'bye') return { end: true };
    if (id === 'shop') return { shop: true };
    if (id === 'table') return { shop: true, table: true };
    if (id === 'menu') return { view: this.menu() };
    const [kind, arg] = [id.slice(0, 1), id.slice(2)];
    if (kind === 's') {
      const pick = this.node?.choices?.[Number(arg)];
      if (!pick || !c.scene) return { view: this.menu() };
      if (pick.set) c.scene.pick(pick.set[0], pick.set[1]);
      if (pick.do) c.scene.act(pick.do);
      return { view: this.sceneView(pick.to, pick) };
    }
    if (kind === 'q') {
      const q = c.offers().find((x) => x.id === arg);
      if (!q) return { view: this.menu() };
      return { view: this.view(panels(c.introOf(q)), [
        { id: `a:${q.id}`, label: 'Ich übernehme das.', kind: 'accept' },
        { id: 'menu', label: 'Vielleicht später.', kind: 'normal' },
      ], `Belohnung: ${c.rewardText(q)}`) };
    }
    if (kind === 'a') {
      const q = c.offers().find((x) => x.id === arg);
      if (q) c.accept(q.id);
      return { view: this.menu(q ? 'Auftrag angenommen – das Ziel siehst du rechts am Bildschirmrand (L: Auftragsbuch).' : undefined) };
    }
    if (kind === 'r') {
      const r = c.running().find((x) => x.q.id === arg);
      return { view: this.view([r ? `Noch nicht fertig? Denk dran: ${r.step}.` : 'Gut gemacht bisher.'], [{ id: 'menu', label: 'Ich bleibe dran.', kind: 'normal' }]) };
    }
    if (kind === 't') {
      const talk = TALKS[c.npc.id], node = talk?.nodes[arg];
      if (!node) return { view: this.menu() };
      const next = (node.choices ?? []).map((ch) => ({ id: ch.to === 'menu' || ch.to === 'bye' ? ch.to : `t:${ch.to}`, label: ch.t, kind: ch.to === 'bye' ? 'bye' as const : 'normal' as const }));
      if (!next.length) next.push({ id: 'menu', label: 'Weiter.', kind: 'normal' });
      return { view: this.view(node.text, next, undefined, node.text.map(() => ({ mood: node.mood }))) };
    }
    return { view: this.menu() };
  }
}
