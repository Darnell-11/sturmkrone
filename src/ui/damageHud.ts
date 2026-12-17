/**
 * 4.9.8c-3: kompakte Kapitänstafel der Schadenskontrolle (Zone `tl` unter der Schiffstafel): offene Lecks, Bilge mit Trend, Planken in Kiste und Hand.
 * Erscheint ab einem Leck oder mehr als 5 % Bilge (`DamageControlLive.hudView`), höchstens viermal je Sekunde neu beschriftet, nichts Neues je Bild.
 */
import type { DamageHudView } from '../world/damageControlLive';

const HZ = 4;

export class DamageHud {
  readonly el: HTMLElement;
  private readonly leaks: HTMLElement;
  private readonly planks: HTMLElement;
  private readonly hand: HTMLElement;
  private readonly state: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly pct: HTMLElement;
  private readonly trend: HTMLElement;
  private t = 1;
  private key = '';
  private readonly view: DamageHudView = { open: 0, bilge: 0, inflow: 0, planks: 0, hand: 0, bucket: 0, critical: false, frozen: false };

  constructor(parent: HTMLElement) {
    const el = document.createElement('section');
    el.className = 'hud-dmg';
    el.setAttribute('aria-label', 'Schadenskontrolle');
    el.hidden = true;
    el.innerHTML = `<header class="dmg-head"><b>Lecks</b><span class="dmg-state"></span></header>
      <div class="dmg-row"><span class="dmg-leaks"><i aria-hidden="true"></i><b class="num">0</b><em>offen</em></span><span class="dmg-pl"><b class="num">24</b><em>Planken</em></span><span class="dmg-hand" hidden></span></div>
      <div class="gline dmg-bilge"><span>Bilge</span><div class="gauge fbar bilge"><span class="trk"><i class="fill"></i></span></div><b class="num">0 %</b><i class="dmg-trend" aria-hidden="true"></i></div>`;
    parent.appendChild(el);
    this.el = el;
    const q = (s: string) => el.querySelector(s) as HTMLElement;
    this.leaks = q('.dmg-leaks b');
    this.planks = q('.dmg-pl b');
    this.hand = q('.dmg-hand');
    this.state = q('.dmg-state');
    this.bar = q('.dmg-bilge .fill');
    this.pct = q('.dmg-bilge > b');
    this.trend = q('.dmg-trend');
  }

  /** Arbeitsobjekt für `DamageControlLive.hudView` */
  get scratch(): DamageHudView { return this.view; }

  /** `v` null = ausblenden; `show` false (Menü, Prolog, verborgenes HUD) ebenso */
  update(v: DamageHudView | null, show: boolean, frameDt: number) {
    const on = !!v && show;
    if (!on) { if (!this.el.hidden) { this.el.hidden = true; this.key = ''; } return; }
    this.t += frameDt;
    if (!this.el.hidden && this.t < 1 / HZ) return;
    this.t = 0;
    this.el.hidden = false;
    const bilge = Math.round(v!.bilge), trend = v!.frozen ? 0 : v!.inflow > 0.05 ? 1 : 0;
    const key = `${v!.open}|${bilge}|${Math.round(v!.planks)}|${v!.hand}|${v!.bucket}|${v!.critical ? 1 : 0}|${v!.frozen ? 1 : 0}|${trend}`;
    this.bar.style.transform = `scaleX(${Math.min(1, v!.bilge / 100).toFixed(3)})`;
    if (key === this.key) return;
    this.key = key;
    this.leaks.textContent = String(v!.open);
    this.planks.textContent = String(Math.round(v!.planks));
    this.hand.hidden = v!.hand <= 0 && !v!.bucket;
    this.hand.textContent = v!.bucket === 2 ? 'Eimer voll' : v!.bucket === 1 ? 'Eimer' : `Hand ${v!.hand}`;
    this.pct.textContent = `${bilge} %`;
    this.trend.dataset.dir = trend ? 'up' : '';
    this.state.textContent = v!.frozen ? 'Hafen · sicher' : v!.critical ? 'Kritisch!' : v!.open ? 'Wasser dringt ein' : '';
    this.el.dataset.level = v!.frozen ? 'safe' : v!.critical ? 'crit' : v!.bilge >= 60 ? 'warn' : '';
  }
}
