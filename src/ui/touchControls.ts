import type { Input } from '../core/input/input';
import type { TouchButtonDef } from '../data/touchLayout';
import { sign } from './nautical/signs';
import { artSign } from './nautical/artSigns';

/** Sinnbild je Knopf (6.0): eigene kleine Zeichnungen für die Handgriffe, sonst ein Zeichen aus `nautical/signs`; ohne Eintrag bleibt der Text groß */
const own = (d: string) => `<svg class="nt-g" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${d}</svg>`;
const SWORD = own('<path d="M21.5 2.500 20.700 7 10.200 17.500l-3.700-3.700L17 3.300Z"/><path d="m4.300 12.600 7.100 7.100-1.500 1.500-2.400-2.400-3 3a1.700 1.700 0 0 1-2.400-2.400l3-3-2.300-2.300Z"/>');
const CROSS = own('<path d="M11 1.500h2v3.100a7.500 7.500 0 0 1 6.400 6.400h3.100v2h-3.100a7.500 7.500 0 0 1-6.400 6.400v3.100h-2v-3.100A7.500 7.500 0 0 1 4.600 13H1.500v-2h3.100A7.500 7.500 0 0 1 11 4.600Zm1 5a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11Z"/><circle cx="12" cy="12" r="2.100"/>');
const DASH = own('<path d="M3 4.500h4.500L14 12l-6.500 7.500H3L9.500 12Zm8.500 0H16L22.500 12 16 19.500h-4.500L18 12Z"/>');
const SHOT = own('<circle cx="12" cy="7" r="4.700"/><circle cx="6.600" cy="16.300" r="4.700"/><circle cx="17.400" cy="16.300" r="4.700"/><path d="M9.600 6.600a2.600 2.600 0 0 1 2-2.100M4.200 15.900a2.600 2.600 0 0 1 2-2.100M15 15.900a2.600 2.600 0 0 1 2-2.100" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.100" stroke-linecap="round"/>');
const JUMP = own('<path d="M12 2 20 10.500h-4.700V15H8.700v-4.500H4ZM8.700 16.800h6.600v2H8.700Zm0 3.400h6.600v1.800H8.700Z"/>');
const SIDE = (left: boolean) => own(`<g${left ? ' transform="matrix(-1 0 0 1 24 0)"' : ''}><path d="M1.500 9.500 13 7.300v7.400L1.500 14.600Z"/><circle cx="5.200" cy="17" r="2.600"/><path d="m15 6.500 7.500 5.500-7.500 5.500 1.700-5.500Z"/></g>`);
const ART: Record<string, string> = {
  fireLeft: SIDE(true), fireRight: SIDE(false), dodge: DASH, targetNext: CROSS, jump: JUMP, block: sign('shield'), repair: sign('hammer'), potion: sign('medizin'), aura: sign('strahlen'), awaken: artSign('entfesselung'),
  geist1: artSign('wille'), geist2: artSign('leben'), geist3: artSign('erwacht'), geist4: artSign('koenig'),
};
const artOf = (def: TouchButtonDef): string => def.action === 'attack' ? (def.label === 'Feuer' ? sign('cannon') : SWORD) : def.action === 'heavy' ? (/Muni/.test(def.label) ? SHOT : sign('hammer')) : ART[def.action] ?? '';
/** Trennstriche der alten zweizeiligen Aufschrift entfallen unter dem Sinnbild */
const flat = (label: string) => label.replace(/-\n/g, '').replace(/\n/g, ' ');

const STICK_RADIUS = 56;

/** Virtueller Joystick (linke Bildschirmhälfte), Kamera-Ziehen (rechts) und Aktions-Buttons. */
export class TouchControls {
  readonly root: HTMLElement;
  private buttonsEl: HTMLElement;
  private base: HTMLElement;
  private knob: HTMLElement;
  private stickId: number | null = null;
  private origin = { x: 0, y: 0 };
  private lookId: number | null = null;
  private lookLast = { x: 0, y: 0 };
  /** 4.6J: Beginn des Fingers auf der Lauf-Fläche (Zeit, weiteste Auslenkung) – ein kurzer Tipp ohne Ziehen wählt ein Ziel */
  private stickStart = { t: 0, max: 0 };
  /** 4.6J: Beginn des Fingers auf der Kamera-Fläche (Ort, Zeit, Weg) – ein kurzer Tipp ohne Wischen wählt ein Ziel */
  private lookStart = { x: 0, y: 0, t: 0, path: 0 };
  private layout: TouchButtonDef[] = [];
  /** Größe der Knöpfe und Abstände (Einstellung „HUD-Größe“) */
  private scale = 1;
  /** Höhenfaktor, mit dem die Knöpfe zuletzt aufgebaut wurden (siehe heightFit) */
  private fitShown = 1;

  constructor(parent: HTMLElement, private input: Input) {
    this.root = document.createElement('div');
    this.root.className = 'touch';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="touch-zone touch-move"></div>
      <div class="touch-zone touch-look"></div>
      <div class="touch-stick" hidden><i></i></div>
      <div class="touch-buttons"></div>`;
    parent.appendChild(this.root);
    this.base = this.root.querySelector('.touch-stick')!;
    this.knob = this.base.querySelector('i')!;
    this.buttonsEl = this.root.querySelector('.touch-buttons')!;

    const moveZone = this.root.querySelector<HTMLElement>('.touch-move')!;
    moveZone.addEventListener('pointerdown', (e) => {
      if (this.stickId !== null) return;
      moveZone.setPointerCapture(e.pointerId);
      this.stickId = e.pointerId;
      this.origin = { x: e.clientX, y: e.clientY };
      this.stickStart.t = performance.now(); this.stickStart.max = 0;
      this.base.hidden = false;
      this.base.style.left = e.clientX + 'px';
      this.base.style.top = e.clientY + 'px';
      this.knob.style.transform = '';
      this.input.setTouchStick(0, 0);
    });
    moveZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickId) return;
      let dx = e.clientX - this.origin.x;
      let dy = e.clientY - this.origin.y;
      const d = Math.hypot(dx, dy);
      if (d > this.stickStart.max) this.stickStart.max = d;
      if (d > STICK_RADIUS) { dx = (dx / d) * STICK_RADIUS; dy = (dy / d) * STICK_RADIUS; }
      this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.input.setTouchStick(dx / STICK_RADIUS, -dy / STICK_RADIUS);
    });
    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== this.stickId) return;
      this.stickId = null;
      this.base.hidden = true;
      this.input.setTouchStick(0, 0);
    };
    moveZone.addEventListener('pointerup', (e) => {
      // 4.6J: ein kurzer Tipp ohne Ziehen wählt auch auf der Lauf-Fläche ein Ziel (die linke Bildhälfte gehört sonst ganz dem Stick)
      if (e.pointerId === this.stickId && this.stickStart.max < 14 && performance.now() - this.stickStart.t < 300) this.input.tap(e.clientX, e.clientY);
      endStick(e);
    });
    moveZone.addEventListener('pointercancel', endStick);

    const lookZone = this.root.querySelector<HTMLElement>('.touch-look')!;
    lookZone.addEventListener('pointerdown', (e) => {
      if (this.lookId !== null) return;
      lookZone.setPointerCapture(e.pointerId);
      this.lookId = e.pointerId;
      this.lookLast = { x: e.clientX, y: e.clientY };
      const st = this.lookStart;
      st.x = e.clientX; st.y = e.clientY; st.t = performance.now(); st.path = 0;
    });
    lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookId) return;
      this.lookStart.path += Math.hypot(e.clientX - this.lookLast.x, e.clientY - this.lookLast.y);
      this.input.addLook(e.clientX - this.lookLast.x, e.clientY - this.lookLast.y);
      this.lookLast = { x: e.clientX, y: e.clientY };
    });
    const endLook = (e: PointerEvent) => { if (e.pointerId === this.lookId) this.lookId = null; };
    lookZone.addEventListener('pointerup', (e) => {
      // 4.6J: kurzer Tipp (unter 0,3 s, kaum bewegt) auf die Welt = Ziel antippen
      const st = this.lookStart;
      if (e.pointerId === this.lookId && st.path < 14 && performance.now() - st.t < 300) this.input.tap(e.clientX, e.clientY);
      endLook(e);
    });
    lookZone.addEventListener('pointercancel', endLook);
    // Drehen des Geräts oder neue Fenstergröße: Knöpfe passend neu aufbauen
    addEventListener('resize', () => { if (this.layout.length && this.heightFit() !== this.fitShown) this.setLayout(this.layout); });
  }

  /** Knöpfe und Abstände skalieren (0,8 … 1,4) und neu aufbauen */
  setScale(scale: number) {
    if (scale === this.scale) return;
    this.scale = scale;
    if (this.layout.length) this.setLayout(this.layout);
  }

  /**
   * Knöpfe schrumpfen auf niedrigen Bildschirmen (Handy quer, rund 390 px hoch): sonst reicht die Knopfgruppe bis unter die Minikarte
   * und die Auftragstafel. Ab 700 px Höhe voll groß, mindestens 80 % (der kleinste Knopf bleibt über 36 px: noch gut mit dem Daumen zu treffen).
   */
  private heightFit(): number {
    return Math.min(1, Math.max(0.8, (innerHeight - 110) / 590));
  }

  /** Knöpfe neu gesetzt, gezeigt oder verborgen: das HUD rückt seine Tafeln danach zurecht (höchstens einmal je Bild) */
  onSeat: () => void = () => {};
  private seatDue = false;
  private seat() {
    if (this.seatDue || typeof requestAnimationFrame === 'undefined') return;
    this.seatDue = true;
    requestAnimationFrame(() => { this.seatDue = false; this.onSeat(); });
  }

  setLayout(defs: TouchButtonDef[]) {
    this.seat();
    this.layout = defs;
    this.fitShown = this.heightFit();
    const k = this.scale * this.fitShown;
    this.buttonsEl.textContent = '';
    for (const def of defs) {
      const b = document.createElement('button');
      const art = artOf(def), big = def.size >= 56;
      b.className = `touch-btn c-${def.color}${art ? ' has-art' : ''}${big ? ' big' : ''}`;
      b.dataset.action = def.action;
      b.style.width = b.style.height = Math.round(def.size * k) + 'px';
      b.style.right = `calc(${Math.round(def.right * k)}px + env(safe-area-inset-right, 0px))`;
      b.style.bottom = `calc(${Math.round(def.bottom * k)}px + env(safe-area-inset-bottom, 0px))`;
      b.setAttribute('aria-label', flat(def.label));
      const span = document.createElement('span');
      if (art) {
        span.innerHTML = art;
        const cap = document.createElement('small'); cap.className = 'tb-cap'; cap.textContent = flat(def.label);
        (big ? span : b).appendChild(cap);
        if (!big) b.prepend(span);
        else b.appendChild(span);
      } else { span.textContent = def.label; b.appendChild(span); }
      let active = false;
      const release = () => {
        if (!active) return;
        active = false;
        b.classList.remove('on');
        this.input.setVirtual(def.action, false);
      };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        if (active) return;
        active = true;
        b.classList.add('on');
        this.input.setVirtual(def.action, true);
      });
      b.addEventListener('pointerup', release);
      b.addEventListener('pointercancel', release);
      b.addEventListener('lostpointercapture', release);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      this.buttonsEl.appendChild(b);
    }
  }

  /** Beschriftung, Farbe und Abklingzeit eines Buttons aktualisieren (Fähigkeiten) */
  setButton(action: string, label: string, frac: number, ready: boolean, color: string, dim = false, empty = false) {
    const b = this.buttonsEl.querySelector<HTMLElement>(`[data-action="${action}"]`);
    if (!b) return;
    // leere Plätze („Leer“) machten den Bildschirm am Handy voll, ohne etwas zu bringen
    if (b.hidden !== empty) { b.hidden = empty; this.seat(); }
    b.classList.toggle('dim', dim);
    const cap = b.querySelector<HTMLElement>('.tb-cap') ?? b.querySelector<HTMLElement>('span')!, text = cap.tagName === 'SMALL' ? flat(label) : label;
    if (cap.textContent !== text) cap.textContent = text;
    b.style.setProperty('--p', frac.toFixed(3));
    b.style.setProperty('--c', color);
    b.classList.toggle('cd', frac < 1);
    b.classList.toggle('rdy', ready);
  }

  /** 4.7B: Knopf ein- oder ausblenden (zweite Seite der Formen, Geistes-Faji vor dem Erwachen) */
  show(action: string, on: boolean) {
    const b = this.buttonsEl.querySelector<HTMLElement>(`[data-action="${action}"]`);
    if (b && b.hidden === on) { b.hidden = !on; this.seat(); }
  }

  /** Knopf einer Kampfkunst (4.6A): großes Symbol, Kurzname darunter, Abklingzeit als Kreisausschnitt (`frac` 1 = bereit) */
  setArt(action: string, icon: string, name: string, frac: number, ready: boolean, color: string) {
    const b = this.buttonsEl.querySelector<HTMLElement>(`[data-action="${action}"]`);
    if (!b) return;
    const span = b.querySelector('span')!;
    const key = `${icon}|${name}`;
    if (span.dataset.k !== key) {
      span.dataset.k = key;
      span.innerHTML = `<i class="art-ic">${artSign(icon)}</i>`;
      const n = b.querySelector<HTMLElement>('.tb-cap') ?? b.appendChild(Object.assign(document.createElement('small'), { className: 'tb-cap' }));
      n.textContent = name;
      b.setAttribute('aria-label', name);
    }
    const p = frac.toFixed(2);
    if (b.dataset.p !== p) { b.dataset.p = p; b.style.setProperty('--p', p); }
    if (b.style.getPropertyValue('--c') !== color) b.style.setProperty('--c', color);
    b.classList.toggle('cd', frac < 1);
    b.classList.toggle('rdy', ready);
  }

  /** Feuerknopf hervorheben, solange ein Gegner im Fächer liegt (wie in 1.0) */
  setHot(action: string, on: boolean) {
    const b = this.buttonsEl.querySelector<HTMLElement>(`[data-action="${action}"]`);
    if (b && b.classList.contains('aim') !== on) b.classList.toggle('aim', on);
  }

  setVisible(v: boolean) {
    if (this.root.hidden === !v) return;
    this.root.hidden = !v;
    if (!v) {
      this.stickId = this.lookId = null;
      this.base.hidden = true;
      this.input.setTouchStick(0, 0);
    }
  }
}
