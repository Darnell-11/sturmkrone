// 6.0: Reiter „Spielstand“ der Einstellungen – wo gespeichert wird, das unveränderliche Notfall-Backup vom ersten Start der 6.0 und die letzten drei
// Sicherungen je Platz. Nur Anzeige und Rückfragen; die Regeln stehen in src/db/saveSystem.ts.
import type { Menus } from './menus';
import type { RollInfo, RollReason, UrBackup } from '../db/safeBackup';
import type { SaveStatus } from '../db/saveSystem';
import { fmtInt } from '../core/format';
import { downloadText, esc, formatDate, formatPlayTime, pickFile } from './dom';

const REASON: Record<RollReason, string> = {
  start: 'zu Beginn', zeit: 'während des Spielens', import: 'vor einem Import', zurueck: 'vor einer Wiederherstellung',
  geloescht: 'vor dem Löschen', fenster: 'aus einem anderen Fenster', abgleich: 'ältere Fassung',
};

const DB_TEXT: Record<NonNullable<SaveStatus['db']>, string> = {
  fehlt: 'hier nicht verfügbar', gesperrt: 'vom Browser gesperrt (privates Fenster?)', wartet: 'wird vorbereitet …', zeit: 'antwortet gerade nicht',
  voll: 'kein Platz mehr auf dem Gerät', fehler: 'gerade gestört',
};

/** Erkannte Spielversion einer Notfall-Sicherung, ehrlich aus den Ständen gelesen */
export function urVersionText(b: UrBackup): string {
  const list = [...new Set(b.entries.filter((e) => e.slot !== null && e.gameVersion).map((e) => e.gameVersion!))];
  return list.length ? list.sort().join(', ') : 'unbekannt';
}

/** Charaktere einer Notfall-Sicherung (je Platz der Hauptstand, sonst dessen Sicherung) */
export function urCharacters(b: UrBackup): string {
  const seen = new Set<number>(), out: string[] = [];
  for (const e of b.entries) {
    if (e.slot === null || !e.name || seen.has(e.slot)) continue;
    seen.add(e.slot);
    out.push(`${e.name} (Platz ${e.slot}${e.level ? `, Stufe ${e.level}` : ''})`);
  }
  return out.join(' · ') || 'keine lesbaren Charaktere';
}

/** Knöpfe nie schmaler als ihr längstes Wort: auf dem Handy rutscht der zweite dann in die nächste Zeile */
const FIT = 'style="min-width:min-content"';

export function safeDataHtml(st: SaveStatus, urs: readonly UrBackup[], rolls: readonly RollInfo[], loaded: boolean): string {
  const local = st.local === 'ok' ? 'aktiv' : st.local === 'voll' ? 'voll – die Datenbank trägt den Stand' : 'nicht dauerhaft (privates Fenster)';
  const db = st.db === null ? (st.dbAt ? `aktiv, zuletzt ${formatDate(st.dbAt)}` : 'aktiv') : DB_TEXT[st.db];
  const warn = st.db !== null && st.local === 'fluechtig'
    ? '<p class="note warn">Dieses Fenster behält nichts dauerhaft. Exportiere deinen Spielstand, bevor du es schließt.</p>' : '';
  const ur = urs.length
    ? urs.map((b, i) => `<div class="facts">
          <div>Gesichert am<b>${formatDate(b.at)}</b></div>
          <div>Spielversion<b>${esc(urVersionText(b))}</b></div>
          <div>Charaktere<b>${esc(urCharacters(b))}</b></div>
          <div>Prüfsumme<b title="${esc(b.sum)}">${esc(b.sum.slice(0, 12))} …</b></div>
        </div>
        <div class="row"><button class="secondary" ${FIT} data-a="urback" data-id="${i}">Notfall-Backup wiederherstellen</button><button class="secondary" ${FIT} data-a="urexport" data-id="${i}">Notfall-Backup exportieren</button></div>`).join('')
      + (st.urDb ? '' : '<p class="note">Diese Sicherung liegt zurzeit nur im Browser-Speicher. Exportiere sie, dann bist du auf der sicheren Seite.</p>')
      + (st.urDb && st.urLocal === 'voll' ? '<p class="note">Im Browser-Speicher war kein Platz für eine zweite Kopie – die Sicherung liegt vollständig in der Datenbank.</p>' : '')
    : `<p class="note">${loaded ? 'Beim ersten Start dieser Version gab es noch keinen Spielstand, der gesichert werden musste.' : 'Sicherungen werden gelesen …'}</p>`;
  const list = rolls.length
    ? `<ul class="binds">${rolls.map((r) => `<li><span>Platz ${r.slot}: ${esc(r.name)}, Stufe ${fmtInt(r.level)}<br><small class="soft">${formatDate(r.at)} · ${esc(REASON[r.reason] ?? '')} · ${formatPlayTime(r.playTime)}</small></span>
        <button class="mini" data-a="rollback" data-id="${esc(r.id)}">Zurückholen</button></li>`).join('')}</ul>`
    : `<p class="note">${!loaded ? 'Sicherungen werden gelesen …' : st.db === null ? 'Noch keine – die erste entsteht, sobald du eine Weile gespielt hast.' : 'Ohne Datenbank legt dieser Browser keine weiteren Sicherungen an.'}</p>`;
  return `<div class="safe-data">
      <div class="set-group"><h3>Speicherorte</h3><div class="facts">
        <div>Browser-Speicher<b>${local}</b></div>
        <div>Datenbank<b>${esc(db)}</b></div>
      </div>${warn}
      <p class="note">Dein Fortschritt wird ständig an beiden Orten gesichert. Beim Start gilt der neuere unversehrte Stand.</p></div>
      <div class="set-group"><h3>Notfall-Backup</h3>
        <p class="note">Dein kompletter Spielstand, wie er vor dem ersten Start dieser Version war. Er wird nie verändert oder gelöscht.</p>${ur}</div>
      <div class="set-group"><h3>Letzte Sicherungen</h3>${list}</div>
      <div class="set-group"><h3>Datei</h3>
        <div class="row"><button class="secondary" ${FIT} data-a="dexport">Spielstand exportieren (.json)</button><button class="secondary" ${FIT} data-a="dimport">Spielstand importieren</button></div></div>
    </div>`;
}

type Acts = Record<string, (id: string) => unknown>;

export class SafeDataScreen {
  private urs: UrBackup[] = [];
  private rolls: RollInfo[] = [];
  private loaded = false;
  private key = '';

  constructor(private menus: Menus) {}

  private get g() { return this.menus.game; }

  html(): string { return safeDataHtml(this.g.saveSystem.status(), this.urs, this.rolls, this.loaded); }

  /** Sicherungen aus der Datenbank lesen; `true` = die Anzeige ist überholt */
  async load(): Promise<boolean> {
    const sys = this.g.saveSystem;
    this.urs = await sys.urBackups();
    this.rolls = await sys.rollBackups();
    const st = sys.status(), key = [this.urs.map((b) => b.sum), this.rolls.map((r) => r.id), st.db, st.local, st.urDb].join('|');
    const changed = !this.loaded || key !== this.key;
    this.loaded = true;
    this.key = key;
    return changed;
  }

  handlers(again: () => void): Acts {
    const g = this.g;
    return {
      urback: (i) => { const b = this.urs[+i]; if (b) this.askRestoreUr(b, again); },
      urexport: (i) => {
        const b = this.urs[+i];
        if (!b) return;
        downloadText(`sturmkrone-notfall-backup-${new Date(b.at).toISOString().slice(0, 10)}.json`, JSON.stringify(b, null, 2));
        g.hud.toast('Notfall-Backup exportiert.');
      },
      rollback: (id) => { const r = this.rolls.find((x) => x.id === id); if (r) this.askRestoreRoll(r, again); },
      dexport: () => this.exportCurrent(again),
      dimport: async () => { const text = await pickFile('.json,application/json'); if (text !== null) this.menus.importText(text, again); },
    };
  }

  /** Laufender Charakter, sonst der zuletzt gespielte */
  private exportCurrent(again: () => void) {
    const g = this.g;
    if (g.hasSave) g.persistNow();
    const slot = g.slotPlaying ?? g.saves.list().filter((x) => x.data).sort((a, b) => b.data!.meta.updated - a.data!.meta.updated)[0]?.slot;
    const d = slot === undefined ? null : g.saves.load(slot).data;
    if (d) g.exportSave(d);
    else this.menus.message('Nichts zu exportieren', 'Es gibt noch keinen Spielstand.', again);
  }

  askRestoreUr(b: UrBackup, back: () => void) {
    this.menus.confirm(
      `Notfall-Backup vom ${formatDate(b.at)} (Version ${urVersionText(b)}) wiederherstellen? Diese Plätze und deine Einstellungen kehren auf den Stand von damals zurück: ${urCharacters(b)}. Was jetzt dort liegt, wird vorher gesichert. Das Spiel lädt danach neu.`,
      'Wiederherstellen',
      () => this.restore(async () => (await this.g.saveSystem.restoreUr(b)).length > 0, back),
      back,
    );
  }

  private askRestoreRoll(r: RollInfo, back: () => void) {
    this.menus.confirm(
      `Platz ${r.slot} auf die Sicherung vom ${formatDate(r.at)} zurücksetzen (${r.name}, Stufe ${r.level})? Der jetzige Stand wird vorher gesichert. Das Spiel lädt danach neu.`,
      'Zurückholen',
      () => this.restore(async () => (await this.g.saveSystem.restoreRoll(r.id)) !== null, back),
      back,
    );
  }

  private async restore(run: () => Promise<boolean>, back: () => void) {
    // der laufende Stand zählt bis zu diesem Augenblick – er liegt danach in den Sicherungen
    if (this.g.hasSave) this.g.persist();
    let ok = false;
    try { ok = await run(); } catch (e) { console.warn('Wiederherstellen fehlgeschlagen', e); }
    if (ok) location.reload();
    else this.menus.message('Nicht wiederhergestellt', 'Diese Sicherung ließ sich nicht lesen. An deinem Spielstand wurde nichts verändert.', back);
  }
}
