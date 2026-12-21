import { ACTION_IDS, DEFAULT_KEYS, padActionDown, type ActionId } from '../../data/actions';
import { shiftVerdict } from './shiftGate';

export type InputDevice = 'keyboard' | 'touch' | 'gamepad';

const DEADZONE = 0.2;
const MENU_STICK = 0.6;

export interface Vec2 { x: number; y: number }

function deadzone(x: number, y: number): Vec2 {
  const len = Math.hypot(x, y);
  if (len < DEADZONE) return { x: 0, y: 0 };
  const s = Math.min(1, (len - DEADZONE) / (1 - DEADZONE)) / len;
  return { x: x * s, y: y * s };
}

/**
 * Sammelt Tastatur, Maus, Touch und Gamepad und übersetzt alles in Aktionen.
 * Ablauf pro Logikschritt: poll() (jeder Frame) → beginStep() → Abfragen mit down()/pressed()/move().
 */
/** 5.0a-2: Funktionstasten, die im Spiel nie den Browser erreichen (F11 Vollbild und F12 Entwicklerwerkzeuge bleiben frei) */
const FKEY_RE = /^F(?:[1-9]|10)$/;
/** Stations-Tasten der Crew (F1 – F5): Umschalt + Taste = −1 Matrose */
export const CREW_STATION_ACTIONS: ReadonlySet<ActionId> = new Set<ActionId>(['crewFire', 'crewRepair', 'crewBail', 'crewSails', 'crewBoard']);

export class Input {
  lastDevice: InputDevice = 'keyboard';
  padConnected = false;
  /** Nur im Spiel true – dann werden Browser-Standardaktionen (Scrollen mit Leertaste) unterdrückt. */
  gameplayActive = false;
  /** 4.93B-1-Overhaul: die Klassen-Vorschau läuft mit der Spielkamera – rechte Maustaste ziehen dreht sie dort wie im Spiel */
  arenaLook = false;
  /** Fängt die nächste Taste ab (für die Tastenbelegung im Menü). */
  captureNext: ((code: string) => void) | null = null;
  /** Kamera vertikal umkehren (Einstellung) */
  invertY = false;

  private keyMap = new Map<string, ActionId[]>();
  private bindings: Record<ActionId, string[]> = { ...DEFAULT_KEYS };
  private held = new Set<string>();
  private virtualHeld = new Map<ActionId, number>();
  private padHeld = new Set<ActionId>();
  private pressCount = new Map<ActionId, number>();
  private pressedNow = new Set<ActionId>();
  /** 5.0a-2: Stations-Tasten F1 – F5, die mit Umschalt gedrückt wurden (−1 Matrose), gesammelt und je Logikschritt übergeben */
  private shiftAcc = new Set<ActionId>();
  private shiftNow = new Set<ActionId>();
  private touchStick: Vec2 = { x: 0, y: 0 };
  private padStick: Vec2 = { x: 0, y: 0 };
  private padLook: Vec2 = { x: 0, y: 0 };
  private lookAcc: Vec2 = { x: 0, y: 0 };
  private lookStep: Vec2 = { x: 0, y: 0 };
  private zoomAcc = 0;
  private zoomStep = 0;
  private padPrev: boolean[] = [];
  /**
   * 4.6J: Umschalt ohne Laufrichtung löst „Ausweichen“ erst beim Loslassen aus – so wird Umschalt + Tab (voriges Ziel) kein Dash. Mit gehaltener
   * Laufrichtung (oder sobald eine dazukommt) bleibt der Dash sofort.
   */
  private shiftDefer = '';
  /** Aktionen, die das wartende Umschalt auslöst (Ausweichen bzw. seit 4.9.6c Teil 2 die Gangart – auf See der Schub) */
  private shiftDeferActs: ActionId[] = [];
  /**
   * 4.9.6c Teil 2: Drücken und Loslassen der Gangart-Taste als Paare [Zeit ms (+ gedrückt, − losgelassen), Kombinations-Zähler] – gesammelt
   * bis zum nächsten Logikschritt, damit auch ein Tippen innerhalb eines Bilds zählt; der Zähler der Umschalt-Kombinationen zeigt, ob Umschalt
   * nur Vorsatz war (Umschalt + 1 … 5, Umschalt + Tab)
   */
  private gaitAcc: number[] = [];
  private gaitStep: number[] = [];
  private gaitHeld = false;
  private comboSeq = 0;
  /** 4.9: Umschalt-Kombinationen, die gerade nicht gelten (Geistes-Faji am Steuer, solange man zu Fuß ist): die Taste wirkt dann wie ohne Umschalt */
  readonly comboOff = new Set<string>();
  /** 4.9: Umschalt-Kombinationen gelten nur so lange nach dem Drücken von Umschalt (ms; 0 = immer) – auf See ist Umschalt auch der Schub */
  comboWindowMs = 0;
  private shiftDownAt = 0;
  /** 4.7B: Umschalt beim Umbelegen gedrückt (wartet auf die zweite Taste einer Kombination) */
  private captureShift = '';
  /** 4.7C: Zeitpunkt des wartenden Umschalt (ms) und ob überhaupt Umschalt-Kombinationen belegt sind */
  private shiftAt = 0;
  private hasShiftCombos = false;
  /** 4.6J: Mausklick bzw. Antippen auf die Spielwelt (Bildschirm-Pixel) – gesammelt bis zum nächsten Logikschritt */
  private clickAcc = { x: 0, y: 0, n: 0, touch: false };
  private clickStep = { x: 0, y: 0, on: false, touch: false };
  private stickDir = 0;
  private deviceListeners: ((d: InputDevice) => void)[] = [];
  private padButtonListeners: ((button: number) => void)[] = [];
  private layoutMap: Map<string, string> | null = null;

  constructor(canvas: HTMLElement) {
    if (matchMedia('(pointer: coarse)').matches) this.lastDevice = 'touch';
    this.rebuildKeyMap();
    addEventListener('keydown', this.onKeyDown);
    addEventListener('keyup', this.onKeyUp);
    addEventListener('blur', () => this.releaseAll());
    canvas.addEventListener('pointerdown', this.onPointerDown);
    addEventListener('pointerup', this.onPointerUp);
    addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { this.zoomAcc += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    addEventListener('gamepadconnected', () => { this.padConnected = true; });
    addEventListener('gamepaddisconnected', () => { this.padConnected = false; });
    // Tastaturlayout (z. B. QWERTZ) für die Anzeige der Tastennamen
    const kb = (navigator as any).keyboard;
    if (kb?.getLayoutMap) kb.getLayoutMap().then((m: Map<string, string>) => { this.layoutMap = m; }).catch(() => {});
  }

  // ---------- Belegung ----------

  setKeyBindings(overrides: Partial<Record<ActionId, string[]>>) {
    this.bindings = { ...DEFAULT_KEYS };
    for (const a of ACTION_IDS) if (Array.isArray(overrides[a])) this.bindings[a] = overrides[a]!.slice();
    // Eigene Belegung schlägt neue Standardtasten: hat jemand eine Taste selbst vergeben (z. B. Leertaste für „Ausweichen“ vor 4.6A), verliert
    // eine Aktion ohne eigene Belegung (z. B. das neue „Springen“) diese Taste, statt sie doppelt auszulösen
    const own = new Set<string>();
    for (const a of ACTION_IDS) if (Array.isArray(overrides[a])) for (const c of overrides[a]!) own.add(c);
    if (own.size) for (const a of ACTION_IDS) if (!Array.isArray(overrides[a])) this.bindings[a] = this.bindings[a].filter((c) => !own.has(c));
    // Esc pausiert immer
    for (const a of ACTION_IDS) this.bindings[a] = this.bindings[a].filter((c) => c !== 'Escape');
    this.bindings.pause = ['Escape', ...this.bindings.pause];
    this.rebuildKeyMap();
  }

  getKeyBindings(): Record<ActionId, string[]> { return this.bindings; }

  private rebuildKeyMap() {
    this.keyMap.clear();
    this.hasShiftCombos = false;
    for (const a of ACTION_IDS) {
      for (const code of this.bindings[a]) {
        const list = this.keyMap.get(code) ?? [];
        list.push(a);
        this.keyMap.set(code, list);
        if (code.startsWith('Shift+')) this.hasShiftCombos = true;
      }
    }
  }

  keyLabel(code: string): string {
    // 4.7B: Umschalt-Kombinationen („Shift+Digit1“ → „⇧1“)
    if (code.startsWith('Shift+')) return `⇧${this.keyLabel(code.slice(6))}`;
    const fixed: Record<string, string> = {
      Space: 'Leertaste', ShiftLeft: 'Umschalt', ShiftRight: 'Umschalt rechts', ControlLeft: 'Strg', ControlRight: 'Strg rechts',
      AltLeft: 'Alt', AltRight: 'Alt Gr', Enter: 'Eingabe', Escape: 'Esc', Tab: 'Tab', Backspace: 'Rück',
      ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
      Mouse0: 'Linke Maustaste', Mouse1: 'Mittlere Maustaste', Mouse2: 'Rechte Maustaste',
    };
    if (fixed[code]) return fixed[code];
    const lm = this.layoutMap?.get(code);
    if (lm) return lm.toUpperCase();
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
    return code;
  }

  // ---------- Ereignisse ----------

  onDeviceChange(l: (d: InputDevice) => void) { this.deviceListeners.push(l); }
  /** Rohe Gamepad-Tasten (für die Menüsteuerung). Der linke Stick meldet sich als Steuerkreuz (12–15). */
  onPadButton(l: (button: number) => void) { this.padButtonListeners.push(l); }

  private setDevice(d: InputDevice) {
    if (d === this.lastDevice) return;
    this.lastDevice = d;
    for (const l of this.deviceListeners) l(d);
  }

  private press(a: ActionId) { this.pressCount.set(a, (this.pressCount.get(a) ?? 0) + 1); }

  private codeDown(code: string) {
    const acts = this.keyMap.get(code);
    if (!this.held.has(code) && acts) {
      // Umschalt (Ausweichen) wartet kurz (4.7C, `shiftGate.ts`): im Stand bis zum Loslassen (Umschalt + Tab), im Laufen höchstens
      // `SHIFT_COMBO_MS` – kommt in der Zeit Umschalt + 1 … 5 (Form 6 – 10), verfällt der Dash. Ohne Umschalt-Kombinationen wie bisher sofort.
      const shift = code === 'ShiftLeft' || code === 'ShiftRight';
      const deferrable = (a: ActionId) => a === 'dodge' || a === 'gait';
      const defer = shift && acts.some(deferrable) && (this.hasShiftCombos || !this.moving());
      for (const a of acts) if (!(defer && deferrable(a))) this.press(a);
      if (defer) { this.shiftDefer = code; this.shiftAt = performance.now(); this.shiftDeferActs = acts.filter(deferrable); }
      // Laufrichtung kommt zu einem wartenden Umschalt dazu: ausweichen, sobald die Wartezeit um ist (beginStep)
      else if (this.shiftDefer && !this.hasShiftCombos && acts.some((a) => a === 'up' || a === 'down' || a === 'left' || a === 'right')) this.flushShift(true);
    }
    if (!this.gaitHeld && acts?.includes('gait')) { this.gaitHeld = true; this.gaitAcc.push(performance.now(), this.comboSeq); }
    this.held.add(code);
  }

  /** 4.9.6c Teil 2: eine Taste wurde losgelassen – war es die letzte gehaltene der Gangart, zählt das Loslassen */
  private gaitRelease() {
    if (!this.gaitHeld) return;
    for (const c of this.bindings.gait) if (this.held.has(c)) return;
    this.gaitHeld = false;
    this.gaitAcc.push(-performance.now(), this.comboSeq);
  }

  /** Drücken (+ms) und Loslassen (−ms) der Gangart-Taste in diesem Logikschritt, je mit dem Kombinations-Zähler: [t, n, t, n, …] (wiederverwendet) */
  gaitEdges(): readonly number[] { return this.gaitStep; }
  /** Zähler der ausgelösten Umschalt-Kombinationen (ändert er sich während Umschalt gehalten wird, war Umschalt nur Vorsatz) */
  get shiftComboSeq(): number { return this.comboSeq; }

  /** Wartendes Umschalt-Ausweichen auslösen (`fire`) oder verwerfen */
  private flushShift(fire: boolean) {
    if (!this.shiftDefer) return;
    if (fire) for (const a of this.shiftDeferActs) this.press(a);
    this.shiftDefer = '';
  }

  private moving(): boolean {
    for (const a of ['up', 'down', 'left', 'right'] as const) for (const c of this.bindings[a]) if (this.held.has(c)) return true;
    return Math.hypot(this.touchStick.x, this.touchStick.y) > 0.1 || Math.hypot(this.padStick.x, this.padStick.y) > 0.1;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    // Nur eine echte Tastatur schaltet die Bedienung um – nicht die Zurück-Taste der Android-App, die Esc nachahmt
    if (e.isTrusted) this.setDevice('keyboard');
    if (this.captureNext) {
      // Umschalt allein abwarten: gehalten und dann eine Taste = Umschalt-Kombination (4.7B, Formen 6 – 10)
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { e.preventDefault(); this.captureShift = e.code; return; }
      e.preventDefault();
      const cb = this.captureNext;
      this.captureNext = null;
      this.captureShift = '';
      cb(e.shiftKey ? `Shift+${e.code}` : e.code);
      return;
    }
    // 5.0a-2: F1 – F10 gehören im Spiel nur dem Spiel – auch Wiederholungen (F5 lud sonst die Seite neu, weil die Wiederholung vor dem Sperren ausstieg)
    if (this.gameplayActive && FKEY_RE.test(e.code)) { e.preventDefault(); e.stopPropagation(); }
    if (e.repeat) return;
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !this.held.has(e.code)) this.shiftDownAt = performance.now();
    if (this.gameplayActive && this.keyMap.has(e.code)) e.preventDefault();
    // 5.0a-2: Umschalt + Stations-Taste = −1 Matrose; das wartende Umschalt-Ausweichen verfällt (sonst sprang die Figur beim Loslassen)
    if (e.shiftKey && !this.held.has(e.code)) {
      const acts = this.keyMap.get(e.code);
      if (acts?.some((a) => CREW_STATION_ACTIONS.has(a))) {
        this.flushShift(false);
        this.comboSeq++;
        for (const a of acts) if (CREW_STATION_ACTIONS.has(a)) this.shiftAcc.add(a);
      }
    }
    // 4.7B: Umschalt + Taste mit eigener Belegung (Formen 6 – 10 auf Umschalt + 1 – 5): die Kombination gewinnt, das wartende Ausweichen verfällt
    if (e.shiftKey && !this.held.has(e.code)) {
      const combo = this.keyMap.get(`Shift+${e.code}`);
      const comboLive = !!combo && !combo.every((a) => this.comboOff.has(a)) && (this.comboWindowMs <= 0 || performance.now() - this.shiftDownAt <= this.comboWindowMs);
      if (combo && comboLive) {
        if (this.gameplayActive) e.preventDefault();
        this.flushShift(false);
        this.comboSeq++;
        for (const a of combo) this.press(a);
        this.held.add(e.code);
        return;
      }
    }
    // 4.6J: Umschalt + Tab (bzw. die Taste von „Nächstes Ziel“) = voriges Ziel; das wartende Umschalt-Ausweichen verfällt
    if (e.shiftKey && !this.held.has(e.code) && this.keyMap.get(e.code)?.includes('targetNext')) {
      this.flushShift(false);
      this.comboSeq++;
      this.press('targetPrev');
      this.held.add(e.code);
      return;
    }
    this.codeDown(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.held.delete(e.code);
    this.gaitRelease();
    // Umschalt allein beim Umbelegen losgelassen: Umschalt selbst ist die Taste
    if (this.captureNext && e.code === this.captureShift) {
      const cb = this.captureNext;
      this.captureNext = null;
      this.captureShift = '';
      cb(e.code);
      return;
    }
    if (e.code === this.shiftDefer) this.flushShift(true);
  };

  private onPointerDown = (e: PointerEvent) => {
    // Ein Fingertipp auf die Spielwelt macht das Gerät zum Touch-Gerät (Laptops und Tablets mit feinem Zeiger melden beim Start nicht „coarse“;
    // sonst blieben die Touch-Knöpfe im Auto-Modus für immer weg). Die Steuerung selbst übernehmen die Touch-Zonen.
    if (e.pointerType === 'touch') { this.setDevice('touch'); return; }
    if (e.pointerType !== 'mouse') return;
    this.setDevice('keyboard');
    const code = 'Mouse' + e.button;
    if (this.captureNext) {
      const cb = this.captureNext;
      this.captureNext = null;
      cb(code);
      return;
    }
    // 4.6J: Linksklick auf die Spielwelt merken (Ziel anklicken); die Welt entscheidet im nächsten Schritt, ob ein Ziel getroffen wurde
    if (e.button === 0) this.noteClick(e.clientX, e.clientY, false);
    this.codeDown(code);
  };

  private noteClick(x: number, y: number, touch: boolean) {
    const c = this.clickAcc;
    c.x = x; c.y = y; c.n++; c.touch = touch;
  }

  /** 4.6J: Antippen der Spielwelt (Touch-Steuerung: kurzer Tipp ohne Wischen auf die Kamera-Fläche) */
  tap(x: number, y: number) {
    this.setDevice('touch');
    this.noteClick(x, y, true);
  }

  /** Klick bzw. Tipp dieses Logikschritts (Bildschirm-Pixel) oder null; das Objekt wird wiederverwendet */
  click(): { readonly x: number; readonly y: number; readonly touch: boolean } | null { return this.clickStep.on ? this.clickStep : null; }

  /** Der Klick dieses Schritts hat ein friedliches Ziel gewählt: den Angriff, den derselbe Klick auslöste, verwerfen */
  consumeAttack() { this.pressedNow.delete('attack'); }

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') { this.held.delete('Mouse' + e.button); this.gaitRelease(); }
  };

  private onPointerMove = (e: PointerEvent) => {
    // Rechte Maustaste gedrückt halten und ziehen = Kamera drehen
    if (e.pointerType === 'mouse' && (e.buttons & 2) && (this.gameplayActive || this.arenaLook)) this.addLook(e.movementX, e.movementY);
  };

  releaseAll() {
    this.held.clear();
    this.gaitRelease();
    this.shiftDefer = '';
    this.virtualHeld.clear();
    this.touchStick = { x: 0, y: 0 };
  }

  /**
   * 4.91: einen Tastendruck von außen einspeisen (Knöpfe der Klassen-Vorschau): zählt im nächsten Logikschritt wie ein echter Druck, ohne
   * das Eingabegerät (und damit die Tastenanzeige) zu wechseln.
   */
  inject(a: ActionId) { this.press(a); }

  // ---------- Touch (von der Touch-Steuerung aufgerufen) ----------

  setVirtual(a: ActionId, down: boolean) {
    this.setDevice('touch');
    const n = this.virtualHeld.get(a) ?? 0;
    if (down) {
      if (n === 0) this.press(a);
      this.virtualHeld.set(a, n + 1);
    } else if (n <= 1) this.virtualHeld.delete(a);
    else this.virtualHeld.set(a, n - 1);
  }

  /** x rechts positiv, y nach oben (vorwärts) positiv, Länge ≤ 1 */
  setTouchStick(x: number, y: number) {
    if (x || y) this.setDevice('touch');
    this.touchStick = { x, y };
  }

  addLook(dx: number, dy: number) {
    this.lookAcc.x += dx;
    this.lookAcc.y += dy;
  }

  // ---------- Gamepad ----------

  /** Jeden Frame aufrufen (auch im Menü). */
  poll() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad: Gamepad | null = null;
    for (const p of pads) if (p && p.connected) { pad = p; break; }
    if (!pad) {
      this.padConnected = false;
      this.padHeld.clear();
      this.padStick = { x: 0, y: 0 };
      this.padLook = { x: 0, y: 0 };
      this.padPrev = [];
      return;
    }
    this.padConnected = true;
    const buttons = pad.buttons.map((b) => b.pressed || b.value > 0.5);
    let active = false;

    for (let i = 0; i < buttons.length; i++) {
      if (buttons[i] && !this.padPrev[i]) {
        active = true;
        for (const l of this.padButtonListeners) l(i);
      }
    }
    // Kombinationen (Flottenbefehle): Haltetaste + Kreuz; solange die Haltetaste gehalten wird, zählen die Kreuz-Tasten nicht einzeln (`padActionDown`)
    for (const a of ACTION_IDS) {
      const now = padActionDown(a, buttons);
      const before = padActionDown(a, this.padPrev);
      if (now && !before) this.press(a);
      if (now) this.padHeld.add(a); else this.padHeld.delete(a);
    }
    this.padPrev = buttons;

    const l = deadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    const r = deadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
    this.padStick = { x: l.x, y: -l.y };
    this.padLook = r;
    if (l.x || l.y || r.x || r.y) active = true;

    // Linker Stick als Steuerkreuz fürs Menü
    const raw = { x: pad.axes[0] ?? 0, y: pad.axes[1] ?? 0 };
    let dir = 0;
    if (raw.y < -MENU_STICK) dir = 12; else if (raw.y > MENU_STICK) dir = 13;
    else if (raw.x < -MENU_STICK) dir = 14; else if (raw.x > MENU_STICK) dir = 15;
    if (dir && dir !== this.stickDir) for (const cb of this.padButtonListeners) cb(dir);
    this.stickDir = dir;

    if (active) this.setDevice('gamepad');
  }

  // ---------- Abfragen im Logikschritt ----------

  beginStep() {
    // 4.7C: wartendes Umschalt – im Laufen nach der kurzen Wartezeit ausweichen (es sei denn, eine Kombination kam dazwischen)
    if (this.shiftDefer && shiftVerdict({ heldMs: performance.now() - this.shiftAt, moving: this.moving(), released: false, combo: false, hasCombos: this.hasShiftCombos }) === 'dash') this.flushShift(true);
    this.pressedNow.clear();
    for (const [a, n] of this.pressCount) if (n > 0) this.pressedNow.add(a);
    this.pressCount.clear();
    const sh = this.shiftNow;
    this.shiftNow = this.shiftAcc;
    this.shiftAcc = sh;
    sh.clear();
    // Gangart-Flanken übergeben (zwei Listen im Wechsel, nichts Neues je Schritt)
    const gs = this.gaitStep;
    this.gaitStep = this.gaitAcc;
    this.gaitAcc = gs;
    gs.length = 0;
    const ca = this.clickAcc, cs = this.clickStep;
    cs.on = ca.n > 0; cs.x = ca.x; cs.y = ca.y; cs.touch = ca.touch;
    ca.n = 0;
    this.lookStep = this.lookAcc;
    this.lookAcc = { x: 0, y: 0 };
    this.zoomStep = this.zoomAcc;
    this.zoomAcc = 0;
  }

  /** Alle gesammelten Tastendrücke verwerfen (z. B. beim Verlassen des Menüs). */
  flush() {
    this.pressCount.clear();
    this.pressedNow.clear();
    this.shiftAcc.clear();
    this.shiftNow.clear();
    this.gaitAcc.length = 0;
    this.gaitStep.length = 0;
    this.clickAcc.n = 0;
    this.clickStep.on = false;
    this.shiftDefer = '';
    this.lookAcc = { x: 0, y: 0 };
    this.zoomAcc = 0;
  }

  down(a: ActionId): boolean {
    if ((this.virtualHeld.get(a) ?? 0) > 0 || this.padHeld.has(a)) return true;
    for (const code of this.bindings[a]) if (this.held.has(code)) return true;
    return false;
  }

  pressed(a: ActionId): boolean { return this.pressedNow.has(a); }

  /** 5.0a-2: wurde die Stations-Taste in diesem Schritt mit Umschalt gedrückt (−1 Matrose)? */
  pressedShift(a: ActionId): boolean { return this.shiftNow.has(a); }

  /** Bewegungsrichtung: x rechts, y vorwärts, Länge ≤ 1 */
  move(): Vec2 {
    let x = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0) + this.touchStick.x + this.padStick.x;
    let y = (this.down('up') ? 1 : 0) - (this.down('down') ? 1 : 0) + this.touchStick.y + this.padStick.y;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }

  /** Kamera: Pixel-Verschiebung seit dem letzten Schritt (Maus/Touch) */
  lookDelta(): Vec2 { return { x: this.lookStep.x, y: this.invertY ? -this.lookStep.y : this.lookStep.y }; }
  /** Kamera: Stick-Auslenkung (Gamepad), −1 … 1 */
  lookAxis(): Vec2 { return { x: this.padLook.x, y: this.invertY ? -this.padLook.y : this.padLook.y }; }
  zoomDelta(): number { return this.zoomStep; }
}
