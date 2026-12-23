import type { ProgressState } from '../core/save/types';
import { QUEST_BY_ID, type QuestDef } from '../data/quests';
import { ACTS, chapterLabel, chapterNo, type ActNo } from '../data/storyActs';
import { stepText, type QuestSystem } from '../story/questSystem';
import { fmtInt } from '../core/format';
import { esc } from './dom';
import { bar, btn, chip, coin, glyph, kicker, purse, seal, sheet, tabs } from './nautical/parts';
import { fadeSwitched, tabsBefore } from './tabFade';
import { castMedal } from './nautical/cast';

/** 4.7E: ein Live-Kriegs-Einsatz im Auftragsbuch (Worte und Zahlen baut das Spiel aus dem Auftrag) */
export interface WarQuestLogEntry {
  id: string;
  title: string;
  /** Art in Worten („Insel-Verteidigung“) */
  kind: string;
  text: string;
  /** Ziel bzw. Ausgang in Worten */
  line: string;
  /** Richtung und Entfernung (nur laufende) */
  where: string;
  status: 'aktiv' | 'erfolg' | 'gescheitert';
  tracked: boolean;
  color: string;
  /** eigener Beitrag und nötiger Beitrag für den Lohn, Zahl der Teilnehmer */
  contrib: number;
  need: number;
  members: number;
  reward: string;
}

/** 4.7E: Kopf der Hauptkampagne (Team, Titel, Bilanz, offener Horizont) */
export interface CampaignLogView {
  team: string;
  color: string;
  title: string;
  stats: string;
  horizon: boolean;
  horizonTitle: string;
  horizonText: string;
}

export interface QuestLogOptions {
  qs: QuestSystem;
  progress: ProgressState;
  /** Name der Person, die einen Auftrag vergibt */
  giverName: (id: string) => string;
  /** Auftrag verfolgen (Anzeige am Bildschirmrand und Pfeil) */
  onTrack: (id: string) => void;
  onClose: () => void;
  /** 4.7E: Reiter beim Öffnen */
  tab?: Tab;
  /** 4.7E: Live-Kriegs-Einsätze des Teams (laufende und gerade beendete) */
  war?: () => WarQuestLogEntry[];
  /** 4.7E: einen Live-Einsatz verfolgen (Kompass, Funkspruch-Zeile) */
  onTrackWar?: (id: string) => void;
  /** 4.7E: Hauptkampagne des Teams (null: noch kein Team gewählt) */
  campaign?: CampaignLogView | null;
}

type Tab = 'laufend' | 'erledigt' | 'krieg';

/**
 * Auftragsbuch (Taste L): die drei Akte der Geschichte, der Feldzug des Teams, Nebenaufträge und (4.7E) Live-Kriegs-Einsätze. 6.0: ein aufgeschlagenes
 * Logbuch – links die Kapitel, rechts das Pergament mit Bildnis des Auftraggebers, Weg in Etappen, Lohn und Siegel.
 */
export class QuestLog {
  private root: HTMLElement;
  private tab: Tab = 'laufend';
  private sel: string | null = null;
  private keyFn = (e: KeyboardEvent) => this.onKey(e);

  constructor(parent: HTMLElement, private o: QuestLogOptions) {
    this.root = document.createElement('div');
    this.root.className = 'qlog';
    parent.appendChild(this.root);
    this.root.addEventListener('click', (e) => this.onClick(e));
    addEventListener('keydown', this.keyFn, true);
    this.tab = o.tab ?? 'laufend';
    this.sel = this.tab === 'krieg' ? this.firstWar() : this.tracked() ?? this.o.progress.quests[0]?.id ?? null;
    this.render();
  }

  private tracked(): string | null {
    const t = this.o.qs.tracked();
    return t?.q.id ?? null;
  }

  private wars(): WarQuestLogEntry[] { return this.o.war?.() ?? []; }
  private firstWar(): string | null {
    const w = this.wars();
    return (w.find((x) => x.tracked) ?? w.find((x) => x.status === 'aktiv') ?? w[0])?.id ?? null;
  }

  private onKey(e: KeyboardEvent) {
    if (e.code === 'Escape' || e.code === 'KeyL') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) this.o.onClose(); }
  }

  private onClick(e: Event) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
    if (!el) return;
    const v = el.dataset.id ?? '';
    switch (el.dataset.a) {
      case 'close': this.o.onClose(); return;
      case 'tab':
        this.tab = v as Tab;
        this.sel = this.tab === 'krieg' ? this.firstWar() : (this.tab === 'laufend' ? this.o.progress.quests.map((p) => p.id) : this.o.progress.done)[0] ?? null;
        break;
      case 'sel': this.sel = v; break;
      case 'track': this.o.onTrack(v); break;
      case 'trackwar': this.o.onTrackWar?.(v); break;
      default: return;
    }
    this.render();
  }

  private row(q: QuestDef, tracked: boolean) {
    const step = this.o.qs.step(q.id);
    const prog = this.o.progress.quests.find((p) => p.id === q.id);
    const n = q.steps.length, at = prog ? prog.step : n;
    return `<button class="ql-row${this.sel === q.id ? ' sel' : ''}${prog ? '' : ' done'}" data-a="sel" data-id="${q.id}" aria-pressed="${this.sel === q.id}">
      <span class="ql-no">${prog ? (q.act ? chapterNo(q.id) : q.campaign ? ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][q.campaign - 1] ?? q.campaign : glyph(q.main ? 'crown' : 'letter')) : glyph('check')}</span>
      <span class="tx"><b>${esc(q.title)}</b><small>${step && prog ? esc(stepText(step, prog.count)) : 'Erledigt'}</small>${prog && n > 1 ? `<i class="ql-dots">${Array.from({ length: n }, (_, i) => `<u class="${i < at ? 'on' : ''}"></u>`).join('')}</i>` : ''}</span>${tracked ? `<em>${glyph('map')}</em>` : ''}</button>`;
  }

  /** Lohn als Münzreihe (Zahlen aus den Auftragsdaten) */
  private reward(rw: QuestDef['reward']): string {
    return `<div class="ql-reward">${coin('gold', fmtInt(rw.gold), 'Gold')}${coin('star', fmtInt(rw.xp), 'Erfahrung')}${rw.fame ? coin('flag', fmtInt(rw.fame), 'Ruhm') : ''}${rw.sp ? coin('book', rw.sp, rw.sp > 1 ? 'Talentpunkte' : 'Talentpunkt') : ''}${rw.letters ? coin('letter', rw.letters, rw.letters > 1 ? 'Kaperbriefe' : 'Kaperbrief') : ''}</div>`;
  }

  private detail(q: QuestDef | undefined, tracked: boolean) {
    if (!q) return this.blank('Leere Seite', 'Sprich mit den Leuten in den Dörfern und Häfen. Wer ein Zeichen über dem Kopf trägt, hat Arbeit für dich.');
    const done = this.o.progress.done.includes(q.id);
    const prog = this.o.progress.quests.find((p) => p.id === q.id);
    const cur = prog?.step ?? q.steps.length;
    // 6.0: Kapitel, die ein alter Stand beim Einordnen übersprungen hat, zeigen ihre Geschichte ohne Lohn
    const skipped = done && !!this.o.progress.story?.skipped.includes(q.id);
    const kind = q.act ? chapterLabel(q.id) : q.campaign ? `Feldzug · Kapitel ${q.campaign} von 7` : q.main ? 'Hauptgeschichte' : 'Nebenauftrag';
    return sheet(`<header class="ql-head">${castMedal(q.giver, 'xl')}<div>${kicker(kind)}<h3 class="nt-title">${esc(q.title)}</h3><p class="nt-sub">Auftrag von ${esc(this.o.giverName(q.giver))}</p></div></header>
      <p class="ql-intro">„${esc(this.o.qs.introOf(q))}“</p>
      <ol class="ql-steps">${q.steps.map((s, i) => {
        const state = done || i < cur ? 'ok' : i === cur ? 'now' : 'todo';
        return `<li class="${state}"><i>${state === 'ok' ? glyph('check') : state === 'now' ? glyph('arrow') : ''}</i><span>${esc(i === cur && prog ? stepText(s, prog.count) : s.text)}</span></li>`;
      }).join('')}</ol>
      ${done && !skipped ? `<p class="ql-intro ql-outro">${esc(q.outro)}</p>` : ''}
      <footer class="ql-foot"><div><h4>Lohn</h4>${skipped ? '<p>Diesen Weg bist du schon früher gegangen, darum ist er ohne Lohn eingetragen.</p>' : this.reward(q.reward)}</div>${done ? seal('check', { wax: '#4d7a34', size: 'lg' }) : prog ? btn(tracked ? 'Wird verfolgt' : 'Verfolgen', 'track', { id: q.id, tone: tracked ? 'gilt' : 'dark', icon: tracked ? 'check' : 'map', pressed: tracked }) : ''}</footer>`);
  }

  private blank(title: string, text: string): string { return sheet(`<div class="ql-blank">${glyph('book')}<h3 class="nt-title">${esc(title)}</h3><p>${esc(text)}</p></div>`); }

  /** Kopf der Hauptkampagne (Team und Bilanz) */
  private campaignHead(): string {
    const c = this.o.campaign;
    if (!c) return '';
    return `<div class="ql-campaign" style="--c:${esc(c.color)}">${seal('flag', { wax: c.color, size: 'sm' })}<div><small>Feldzug · Team ${esc(c.team)}</small><b>${esc(c.title)}</b><span>${esc(c.stats)}</span></div></div>`;
  }

  /** Offener Horizont: nach Kapitel VII ein bleibender Eintrag (kein Ende – Fortsetzung folgt) */
  private horizonRow(): string {
    const c = this.o.campaign;
    if (!c?.horizon) return '';
    return `<div class="ql-horizon"><b>${esc(c.horizonTitle)}</b><span>${esc(c.horizonText)}</span></div>`;
  }

  private warRow(w: WarQuestLogEntry) {
    return `<button class="ql-row war ${w.status}${this.sel === w.id ? ' sel' : ''}" data-a="sel" data-id="${esc(w.id)}" aria-pressed="${this.sel === w.id}" style="--c:${esc(w.color)}">
      <span class="ql-no">${glyph(w.status === 'aktiv' ? 'swords' : w.status === 'erfolg' ? 'check' : 'cross')}</span><span class="tx"><b>${esc(w.title)}</b><small>${esc(w.status === 'aktiv' ? `${w.line} · ${w.where}` : `${w.status === 'erfolg' ? 'Erfolg' : 'Gescheitert'}: ${w.line}`)}</small></span>${w.tracked ? `<em>${glyph('map')}</em>` : ''}</button>`;
  }

  private warDetail(w: WarQuestLogEntry | undefined) {
    if (!w) {
      return this.o.campaign
        ? this.blank('Ruhige See', 'Sobald dein Team angegriffen wird, eine Invasion startet, ein großer Konvoi ausläuft oder ein Hafen blockiert wird, kommt eine Depesche – und der Einsatz steht hier.')
        : this.blank('Noch kein Treueschwur', 'Kriegs-Einsätze gibt es, sobald du vor dem Rat der Gesandten in Ankerglück einem Team die Treue geschworen hast.');
    }
    const st = w.status === 'aktiv' ? chip('Läuft', { tone: 'warn', dot: true }) : w.status === 'erfolg' ? chip('Erfolgreich', { tone: 'ok', dot: true }) : chip('Gescheitert', { tone: 'bad', dot: true });
    const enough = w.contrib >= w.need;
    return sheet(`<header class="ql-head">${seal('swords', { wax: w.color, size: 'lg' })}<div>${kicker(`Kriegs-Einsatz · ${w.kind}`)}<h3 class="nt-title">${esc(w.title)}</h3><p class="nt-sub">${st}</p></div></header>
      <p class="ql-intro">${esc(w.text)}</p>
      <ol class="ql-steps"><li class="${w.status === 'aktiv' ? 'now' : w.status === 'erfolg' ? 'ok' : 'todo'}"><i>${glyph(w.status === 'aktiv' ? 'arrow' : w.status === 'erfolg' ? 'check' : 'cross')}</i><span>${esc(w.line)}${w.where ? ` · ${esc(w.where)}` : ''}</span></li></ol>
      <div class="ql-share"><h4>Dein Beitrag</h4>${bar(w.need > 0 ? w.contrib / w.need : 1, { tone: enough ? 'ok' : 'gilt', text: `${w.contrib} von ${w.need}`, label: 'Beitrag' })}<p>${enough ? 'Der Lohn ist dir sicher.' : `Lohn ab ${w.need}.`} ${w.members} ${w.members === 1 ? 'Kapitän' : 'Kapitäne'} im Einsatz.</p></div>
      <footer class="ql-foot"><div><h4>Lohn</h4><p>${esc(w.reward)}</p></div>${w.status === 'aktiv' ? btn(w.tracked ? 'Wird verfolgt' : 'Verfolgen', 'trackwar', { id: w.id, tone: w.tracked ? 'gilt' : 'dark', icon: w.tracked ? 'check' : 'map', pressed: w.tracked }) : ''}</footer>`);
  }

  render() {
    const p = this.o.progress;
    const tr = this.tracked();
    const wars = this.wars();
    const activeWars = wars.filter((w) => w.status === 'aktiv').length;
    let list = '', detail = '';
    if (this.tab === 'krieg') {
      list = wars.length ? `<h4>Einsätze deines Teams</h4>${wars.map((w) => this.warRow(w)).join('')}` : `<p class="ql-none">${this.o.campaign ? 'Gerade kein Einsatz.' : 'Noch kein Team gewählt.'}</p>`;
      detail = this.warDetail(wars.find((w) => w.id === this.sel));
    } else {
      const ids = this.tab === 'laufend' ? p.quests.map((x) => x.id) : p.done;
      const qs = ids.map((id) => QUEST_BY_ID[id]).filter(Boolean) as QuestDef[];
      const campaign = qs.filter((q) => q.campaign), start = qs.filter((q) => q.main && !q.campaign && !q.act), side = qs.filter((q) => !q.main);
      const acts = ([3, 2, 1] as ActNo[]).map((a) => ({ a, g: qs.filter((q) => q.act === a).sort((x, y) => chapterNo(x.id) - chapterNo(y.id)) }));
      const group = (title: string, g: QuestDef[]) => g.length ? `<h4>${title}</h4>${g.map((q) => this.row(q, q.id === tr)).join('')}` : '';
      list = qs.length || this.o.campaign?.horizon
        ? this.horizonRow() + acts.map(({ a, g }) => group(`Akt ${ACTS[a].roman} · ${ACTS[a].title}`, g)).join('') + group('Feldzug deines Teams', campaign) + group('Nebenaufträge', side) + group('Vorspiel', start)
        : `<p class="ql-none">${this.tab === 'laufend' ? 'Gerade kein Auftrag.' : 'Noch nichts erledigt.'}</p>`;
      const sel = this.sel && ids.includes(this.sel) ? QUEST_BY_ID[this.sel] : undefined;
      detail = !sel && this.tab === 'erledigt' && !ids.length ? this.blank('Noch kein Eintrag', 'Jeder vollbrachte Auftrag wird hier mit Geschichte und Lohn verwahrt.') : this.detail(sel, !!sel && sel.id === tr);
    }
    const y = this.root.querySelector('.ql-list')?.scrollTop ?? 0;
    const chosen = tabsBefore(this.root);
    this.root.innerHTML = `<div class="ql-panel card aaa-surface orn nt-win">
      <header class="editor-head aaa-head nt-win-head"><div class="txt-col">${kicker('Logbuch des Kapitäns')}<h2 class="nt-title">Aufträge</h2></div>${purse(coin('letter', p.quests.length, 'laufend') + coin('check', p.done.length, 'erledigt'))}<button class="nt-close" data-a="close" data-id="" aria-label="Schließen">${glyph('cross')}</button></header>
      ${tabs([{ id: 'laufend', label: 'Laufend', badge: p.quests.length || undefined }, { id: 'krieg', label: 'Krieg', badge: activeWars || undefined }, { id: 'erledigt', label: 'Erledigt' }], this.tab, 'tab')}
      <div class="ql-body nt-win-body"><nav class="ql-list">${this.tab === 'krieg' ? '' : this.campaignHead()}${list}</nav><div class="ql-detail">${detail}</div></div></div>`;
    const l = this.root.querySelector('.ql-list');
    if (l) l.scrollTop = y;
    fadeSwitched(this.root, chosen);
  }

  dispose() {
    removeEventListener('keydown', this.keyFn, true);
    this.root.remove();
  }
}
