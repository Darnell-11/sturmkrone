// 6.0 – Merkbild des Kapitäns für das Hauptmenü: „Weiter“ zeigt sofort das zuletzt entwickelte Gesicht, bis das frische Porträt fertig ist (das dauert
// nach dem Start 5 bis 15 s). Kleines WebP neben den Spielständen, nie in ihnen; ist der Speicher voll, gesperrt oder leer, bleibt es beim Scherenschnitt.
import { browserStore, type KeyValueStore } from '../core/storage';

export const FACE_MEMO_KEY = 'sturmkrone_gesichter';
/** Kantenlänge und Obergrenzen: ein Bild ≈ 6–10 KB, alles zusammen unter 48 KB */
export const FACE_MEMO = { px: 192, one: 15_000, keep: 3 };
interface Memo { who: string; key: string; url: string }

export class FaceMemo {
  private list: Memo[] | null = null;
  constructor(private readonly store: () => KeyValueStore | null) {}

  private all(): Memo[] {
    if (this.list) return this.list;
    let l: Memo[] = [];
    try {
      const raw: unknown = JSON.parse(this.store()?.getItem(FACE_MEMO_KEY) ?? '[]');
      if (Array.isArray(raw)) l = raw.filter((m): m is Memo => !!m && typeof m.who === 'string' && typeof m.key === 'string' && typeof m.url === 'string' && m.url.length <= FACE_MEMO.one && /^data:image\/(webp|png|jpeg);base64,[\w+/=]+$/.test(m.url)).slice(0, FACE_MEMO.keep);
    } catch { /* unlesbar: wie leer */ }
    return (this.list = l);
  }

  /** Gemerktes Gesicht eines Kapitäns (Platz und Name) oder '' */
  get(who: string): string { return this.all().find((m) => m.who === who)?.url ?? ''; }

  /** Gleiches Aussehen schon gemerkt? Dann ist nichts zu tun. */
  has(who: string, key: string): boolean { return this.all().some((m) => m.who === who && m.key === key); }

  /** Neues Bild merken; das jüngste steht vorn, das vierte fällt weg. `false` = nicht gespeichert (zu groß, voll, gesperrt), im Spiel folgenlos */
  put(who: string, key: string, url: string): boolean {
    if (url.length > FACE_MEMO.one || !url.startsWith('data:image/')) return false;
    const next = [{ who, key, url }, ...this.all().filter((m) => m.who !== who)].slice(0, FACE_MEMO.keep);
    try { const s = this.store(); if (!s) return false; s.setItem(FACE_MEMO_KEY, JSON.stringify(next)); this.list = next; return true; } catch { return false; }
  }
}

/** Kapitän eines Spielstands: ein neuer Charakter auf demselben Platz erbt nie das Gesicht seines Vorgängers */
export const memoWho = (slot: number, name: string): string => `${slot}|${name}`;

/** Fertiges Porträt (die Zeichenfläche des Entwicklers) klein rechnen */
export function shrinkFace(src: HTMLCanvasElement): string {
  try {
    const c = document.createElement('canvas'); c.width = c.height = FACE_MEMO.px;
    c.getContext('2d')!.drawImage(src, 0, 0, FACE_MEMO.px, FACE_MEMO.px);
    for (const q of [0.84, 0.6]) { const u = c.toDataURL('image/webp', q); if (u.length <= FACE_MEMO.one) return u; }
  } catch { /* gesperrte Leinwand */ }
  return '';
}

let shared: KeyValueStore | null | undefined;
export const faceMemo = new FaceMemo(() => { if (shared === undefined) { const b = browserStore(); shared = b.persistent ? b.store : null; } return shared; });
