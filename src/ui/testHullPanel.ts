/**
 * 4.9.8c-1: Bedienfeld des Prüfrumpfs (nur mit `?testrumpf`, lädt erst bei Bedarf): Fregatte als Spielerschiff setzen, Bilge-Stand 0 … 100 %,
 * Anzeige von Zone und Krängung. Liegt direkt am `body` (nicht im HUD-Raster, keine Spieler-Oberfläche).
 */
export interface TestHullHost {
  /** Spielerschiff mit Bilge-Stand und gezeichneter Lage */
  ship(): { bilgeLevel: number; cls: { n: string; decks: number }; model: { testHull?: unknown; group: { rotation: { x: number; z: number } } } };
  /** Spielerschiff vorübergehend auf die Fregatte setzen (Spielstand bleibt unverändert) */
  toFregatte(): void;
  /** Zone der Spielfigur an Deck (−1 = nicht an Bord) */
  zone(): number;
  /** Nur im laufenden Spiel zeigen (in Menüs, Krypta und Editor läge das Feld über deren Knöpfen) */
  active(): boolean;
}

const ZONES = ['Hauptdeck', 'Achterdeck', 'Kajüte', 'Unterdeck'];

export function mountTestHullPanel(host: TestHullHost): () => void {
  const box = document.createElement('div');
  box.className = 'sk-testhull';
  box.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:9999;pointer-events:auto;font:12px/1.35 system-ui,sans-serif;color:#EDE3C8;'
    + 'background:rgba(10,10,14,.82);border:1px solid rgba(201,162,74,.55);padding:8px 10px;border-radius:4px;min-width:200px';
  const title = document.createElement('div');
  title.textContent = 'Prüfrumpf';
  title.style.cssText = 'font-weight:600;letter-spacing:.06em;margin-bottom:4px;color:#E3C27A';
  const info = document.createElement('div');
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:4px;margin:6px 0 4px';
  const mk = (label: string, fn: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'flex:1;font:inherit;color:inherit;background:#1A1A22;border:1px solid rgba(201,162,74,.5);padding:3px 0;cursor:pointer';
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    return b;
  };
  const range = document.createElement('input');
  range.type = 'range'; range.min = '0'; range.max = '100'; range.step = '1'; range.value = '0';
  range.style.cssText = 'width:100%';
  range.addEventListener('input', () => { host.ship().bilgeLevel = Number(range.value); });
  for (const v of [0, 45, 85]) row.append(mk(`${v} %`, () => { host.ship().bilgeLevel = v; range.value = String(v); }));
  const fre = mk('Fregatte setzen', () => host.toFregatte());
  fre.style.width = '100%';
  box.append(title, info, fre, row, range);
  // Tasten im Feld nicht ans Spiel weitergeben
  for (const ev of ['keydown', 'keyup', 'pointerdown', 'wheel'] as const) box.addEventListener(ev, (e) => e.stopPropagation());
  document.body.appendChild(box);
  const tick = () => {
    const on = host.active();
    box.style.display = on ? '' : 'none';
    if (!on) return;
    const s = host.ship();
    const z = host.zone();
    const roll = s.model.group.rotation.z;
    info.textContent = `${s.cls.n}${s.model.testHull ? '' : ' (ohne Unterdeck)'} · Bilge ${Math.round(s.bilgeLevel)} % · ${z < 0 ? 'nicht an Bord' : ZONES[z] ?? '–'} · Rollen ${roll.toFixed(2)} rad`;
    if (document.activeElement !== range) range.value = String(Math.round(s.bilgeLevel));
  };
  tick();
  const id = window.setInterval(tick, 250);
  return () => { window.clearInterval(id); box.remove(); };
}
