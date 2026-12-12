/**
 * Patch 4.9.8a – Insel-Klangbild: spielt die Umgebung aus echten Aufnahmen (public/audio/498a, ElevenLabs) über die Audio-Bank ab.
 *
 *  - Meer: Brandung (`z.surf`) auf See, an Deck und auf Stegen mittig und voll; an Land wandert sie als Raumquelle an den nächsten Punkt der
 *    Wasserlinie (geglättet, kein Panorama-Sprung) und blendet landeinwärts aus: 0 – 18 m voll, bis 65 m leiser und dumpfer (Tiefpass
 *    18 kHz → 1,2 kHz), dahinter still (`coastGain`/`coastCutoff` in data/islandAudio.ts).
 *  - Wetter: Sturmwind, leichter und schwerer Regen als Schleifen; an Deck das Knarren des Schiffs.
 *  - Inseln mit Klangbild (`ISLAND_AUDIO`): Punktquellen (Brunnen, Amboss, Kaminfeuer, Schankraum, Glocke, Möwen und Holzknarren an den
 *    Stegen), Innenräume mit eigenem Bett (Kathedrale), Tag-/Nacht-Betten im Inselinneren.
 *  - Innenräume: der Außenklang fällt über `bank.setRoom` auf 800 Hz und −14 dB (≈ 0,4 s).
 * Nichts davon läuft vor „Welt betreten“; `stop()` (Rückkehr ins Hauptmenü) blendet alles aus und hält keine Stimme und keinen Zähler.
 * Keine Speicheranforderung je Bild außer beim Starten einer Stimme.
 */
import { bank, type BankVoice, type PlayOpts } from './AudioSampleBank';
import { MOCAP_SFX } from '../data/mocap496b';
import { COAST_FADE, ISLAND_AUDIO, coastCutoff, coastGain, coastNearest, roomAt, type CoastHit, type IslandEmitter, type IslandSoundManifest } from '../data/islandAudio';

/** Umgebungs-Stärken des Spiels (je 0 … 1; wie `Ambience` in audio.ts) */
export interface AmbLevels { waves: number; wind: number; rain: number; gulls: number; creak: number; harbor?: number; sailwind: number; bow: number; deep?: number }

/** Ort der Spielfigur (setzt das Spiel je Bild über `audio.setPlace`) */
export interface SoundPlace {
  /** Spielfigur bzw. Schiff (Welt) und Bodenhöhe der Figur */
  x: number; y: number; z: number;
  /** zu Fuß auf einer Insel (nicht an Deck, nicht im Wasser) */
  onLand: boolean;
  /** Insel unter bzw. neben der Figur: Kennung, Mitte (Welt) und Radius; null auf offener See */
  island: { id: string; x: number; z: number; r: number } | null;
  /** unter einer Decke (Taverne, Kathedrale, Schmiede, Höhle – `town.room`) */
  inRoom: boolean;
  /** Uhrzeit 0 … 24 */
  hour: number;
}

/** leerer Ort (Hauptmenü, Ladebildschirm) */
export const NO_PLACE: SoundPlace = Object.freeze({ x: 0, y: 0, z: 0, onLand: false, island: null, inRoom: false, hour: 12 }) as SoundPlace;

/** Zahlen des Klangbilds */
export const SOUNDSCAPE = Object.freeze({
  /** Küstensuche höchstens alle 0,1 s; Glättung des Küstenpunkts (1/s) und Zeitschritt-Deckel (s) */
  coastEvery: 0.1, coastRate: 4, dtMax: 0.1,
  /** Übergang See ↔ Land (1/s) */
  landRate: 2.5,
  /** Pegel-Zeitkonstanten der Schleifen (s) */
  tau: 0.35, tauFast: 0.05,
  /** Schleifen-Punktquellen starten innerhalb r + `startPad` und enden außerhalb r + `stopPad` */
  startPad: 4, stopPad: 8,
  /** Tiefpass einer Raum-Quelle, solange man draußen steht (Hz) */
  wallHz: 700,
  /** Möwen auf offener See: Abstand (s) und Entfernung (m) */
  seaGullEvery: [5, 12] as readonly [number, number], seaGullDist: [25, 70] as readonly [number, number],
  /** Wiederholversuch für Schleifen, deren Puffer noch lädt (s); stille Bett-Schleifen enden nach `idleStop` s */
  retry: 0.4, idleStop: 4,
});

type Loop = { v: BankVoice | null; want: boolean; idle: number };

const loop = (): Loop => ({ v: null, want: false, idle: 0 });
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export class IslandSoundscape {
  /** Bett-Schleifen ohne Ort (mittig) */
  private beds: Record<'surf' | 'wind' | 'rainSoft' | 'rainHeavy' | 'creak' | 'harbor' | 'day' | 'night' | 'room', Loop> = {
    surf: loop(), wind: loop(), rainSoft: loop(), rainHeavy: loop(), creak: loop(), harbor: loop(), day: loop(), night: loop(), room: loop(),
  };
  /** in diesem Bild dürfen Schleifen starten (gedrosselt, solange ein Puffer noch lädt) */
  private canStart = true;
  private dt = 0;
  /** Brandung an der Küste (Raumquelle mit eigenem Tiefpass) */
  private coastVoice: BankVoice | null = null;
  /** laufende Punktquellen-Schleifen je Kennung */
  private emitLoops = new Map<string, BankVoice>();
  /** Zeit bis zum nächsten Einzelklang je Punktquelle */
  private emitT = new Map<string, number>();
  private roomBedId = '';
  private retryT = 0;
  private coastT = 0;
  private landK = 0;
  private sx = 0; private sz = 0; private sd = 999; private snap = true;
  private seaGullT = 3;
  private readonly hit: CoastHit = { inland: false, d: 999, x: 0, z: 0 };
  private readonly o: PlayOpts = {};
  private readonly pos = { x: 0, y: 0, z: 0 };
  /** Zähler für Prüfungen: gestartete Einzelklänge der Punktquellen, Küsten-Suchen */
  readonly stats = { oneShots: 0, coastQueries: 0, starts: 0 };
  /** zuletzt berechnete Küsten-Werte (Prüfungen und Hörprobe) */
  readonly probe = { inland: false, dist: 999, gain: 0, cutoff: 18000, seaGain: 0, landK: 0, room: '' };

  /** laufende Stimmen des Klangbilds (Prüfungen: 0 nach `stop`) */
  get active(): number {
    let n = this.emitLoops.size + (this.coastVoice ? 1 : 0);
    for (const k in this.beds) if (this.beds[k as keyof IslandSoundscape['beds']].v) n++;
    return n;
  }

  /** Zahl der wartenden Einzelklang-Zähler (Prüfungen: 0 nach `stop`) */
  get timers(): number { return this.emitT.size; }

  /** je Bild: Stärken des Spiels, Ort der Figur; `paused` = keine neuen Einzelklänge; `fast` = harte Übergänge (Prolog-Stille) */
  update(dt0: number, a: AmbLevels, place: SoundPlace, paused: boolean, fast: boolean) {
    const dt = Math.min(SOUNDSCAPE.dtMax, Math.max(0, dt0));
    this.dt = dt;
    this.retryT -= dt;
    this.canStart = this.retryT <= 0;
    if (this.canStart) this.retryT = SOUNDSCAPE.retry;
    const tau = fast ? SOUNDSCAPE.tauFast : SOUNDSCAPE.tau;
    const isl = place.island;
    const man: IslandSoundManifest | null = isl ? ISLAND_AUDIO[isl.id] ?? null : null;
    const lx = isl ? place.x - isl.x : 0, lz = isl ? place.z - isl.z : 0;
    // Küste: an Land Abstand zur Wasserlinie und ihr nächster Punkt (Inseln ohne Klangbild: Kreis um die Mitte)
    this.coastT -= dt;
    if (place.onLand && isl && this.coastT <= 0) {
      this.coastT = SOUNDSCAPE.coastEvery;
      this.stats.coastQueries++;
      if (man) coastNearest(man.coast(), lx, lz, this.hit);
      else {
        const r = Math.hypot(lx, lz) || 1;
        this.hit.inland = r < isl.r; this.hit.d = Math.abs(isl.r - r); this.hit.x = (lx / r) * isl.r; this.hit.z = (lz / r) * isl.r;
      }
    }
    const inland = place.onLand && !!isl && this.hit.inland;
    // See ↔ Land weich überblenden (auf Stegen, im Wasser, an Deck: volle See)
    const kl = 1 - Math.exp(-dt * SOUNDSCAPE.landRate);
    this.landK += ((inland ? 1 : 0) - this.landK) * (fast ? 1 : kl);
    // nächster Küstenpunkt geglättet (dt gedeckelt): die Brandung gleitet, statt zu springen
    if (inland) {
      const k = this.snap ? 1 : 1 - Math.exp(-dt * SOUNDSCAPE.coastRate);
      this.sx += (this.hit.x - this.sx) * k; this.sz += (this.hit.z - this.sz) * k; this.sd += (this.hit.d - this.sd) * k;
      this.snap = false;
    } else this.snap = true;
    const seaGain = a.waves * (1 - this.landK);
    const cg = coastGain(this.sd), cut = coastCutoff(this.sd);
    const coastLevel = a.waves * this.landK * cg;
    this.probe.inland = inland; this.probe.dist = this.sd; this.probe.gain = cg; this.probe.cutoff = cut; this.probe.seaGain = seaGain; this.probe.landK = this.landK;
    // Betten
    this.bed('surf', 'z.surf', seaGain, tau);
    // Sturmwind ab mittlerem Wind, auf Fahrt der Wind in den Segeln, am Weltrand das Tosen der Sturmsee
    const wind = Math.max(smooth(0.3, 1, a.wind), a.sailwind * 0.7, a.deep ?? 0);
    this.bed('wind', 'w.wind_storm', wind * 0.9, tau);
    const heavy = smooth(0.45, 0.85, a.rain);
    this.bed('rainSoft', 'w.rain_soft', a.rain * (1 - heavy), tau * 2);
    this.bed('rainHeavy', 'w.rain_heavy', a.rain * heavy, tau * 2);
    this.bed('creak', 's.creak', a.creak * 0.85, tau);
    this.bed('harbor', MOCAP_SFX.ambience, a.harbor ?? 0, fast ? tau : 0.8);
    const day = place.hour >= 6 && place.hour < 20;
    const inK = man ? this.landK * smooth(COAST_FADE.full, man.inlandFrom, this.sd) : 0;
    this.bed('day', man?.day.sound ?? 'z.day', inK * (day ? 1 : 0) * (1 - 0.7 * a.rain) * (man?.day.gain ?? 0), tau * 3);
    this.bed('night', man?.night.sound ?? 'z.night', inK * (day ? 0 : 1) * (1 - a.rain) * (man?.night.gain ?? 0), tau * 3);
    // Innenraum: Außenklang dumpf (Bank), eigenes Raumbett (Kathedrale)
    const room = place.inRoom && man ? roomAt(man, lx, lz) : null;
    this.probe.room = room?.id ?? '';
    bank.setRoom(place.inRoom ? 1 : 0);
    const bedId = room?.bed ?? '';
    if (bedId !== this.roomBedId) { this.fadeBed('room'); this.roomBedId = bedId; }
    this.bed('room', bedId, bedId ? room!.gain : 0, 0.13, true);
    // Brandung an der Küste: Raumquelle am geglätteten Küstenpunkt (Wasserhöhe), Pegel und Tiefpass nach Abstand
    if (coastLevel > 0.002 || this.coastVoice) this.coast(coastLevel, cut, isl, place, tau);
    // Punktquellen der Insel
    if (man && isl && place.onLand) this.emitters(dt, man, isl, place, lx, lz, room?.id ?? '', day, paused);
    else this.dropEmitters();
    // Möwen auf See (ohne Klangbild der Insel)
    if (!man || !place.onLand) {
      this.seaGullT -= dt;
      if (this.seaGullT <= 0) {
        const [g0, g1] = SOUNDSCAPE.seaGullEvery;
        this.seaGullT = g0 + Math.random() * (g1 - g0);
        if (!paused && day && Math.random() < a.gulls) {
          const ang = Math.random() * Math.PI * 2, [d0, d1] = SOUNDSCAPE.seaGullDist, d = d0 + Math.random() * (d1 - d0);
          this.oneShot('z.gull', place.x + Math.cos(ang) * d, place.y + 12, place.z + Math.sin(ang) * d, 0.5 + 0.4 * Math.random(), 0);
        }
      }
    }
  }

  /** Bett-Schleife auf Pegel `g` führen (startet bei Bedarf, ruht bei 0) */
  private bed(k: keyof IslandSoundscape['beds'], id: string, g: number, tau: number, room = false) {
    const b = this.beds[k];
    b.want = g > 0.003 && !!id;
    b.idle = b.want ? 0 : b.idle + this.dt;
    if (b.want && !b.v && this.canStart) {
      b.v = bank.start(id, { vol: 0, organic: false, room, filter: false });
      if (b.v) this.stats.starts++;
    }
    if (!b.v) return;
    b.v.setGain(b.want ? g : 0, tau);
    // länger still: Schleife freigeben (kein Puffer läuft stumm mit)
    if (b.idle > SOUNDSCAPE.idleStop) { b.v.fadeStop(0.2); b.v = null; }
  }

  private fadeBed(k: keyof IslandSoundscape['beds']) {
    const b = this.beds[k];
    if (b.v) b.v.fadeStop(0.4);
    b.v = null; b.want = false; b.idle = 0;
  }

  private coast(level: number, cut: number, isl: SoundPlace['island'], place: SoundPlace, tau: number) {
    if (!this.coastVoice && level > 0.002 && this.canStart && isl) {
      this.coastVoice = bank.start('z.surf', { vol: 0, organic: false, filter: true, pos: this.at(isl.x + this.sx, 0.4, isl.z + this.sz), prio: 2 });
      if (this.coastVoice) this.stats.starts++;
    }
    const v = this.coastVoice;
    if (!v) return;
    if (isl) v.setPos(isl.x + this.sx, 0.4, isl.z + this.sz, 0.12);
    v.setCutoff(cut, 0.12);
    v.setGain(level, tau);
    // ganz still und an Land weit drinnen bzw. zurück auf See: die Küsten-Stimme freigeben (die See-Brandung übernimmt)
    if (level <= 0.002 && (this.sd > COAST_FADE.zero + 10 || this.landK < 0.01 || !place.onLand)) { v.fadeStop(0.3); this.coastVoice = null; }
  }

  private emitters(dt: number, man: IslandSoundManifest, isl: NonNullable<SoundPlace['island']>, place: SoundPlace, lx: number, lz: number, roomId: string, day: boolean, paused: boolean) {
    for (const e of man.emitters) {
      const d = Math.hypot(lx - e.x, lz - e.z);
      const timeOk = !e.time || e.time === 'immer' || (e.time === 'tag') === day;
      const inside = !!e.room && e.room === roomId;
      const fall = clamp01(1 - d / e.r);
      let g = e.gain * fall * fall * (e.room && !inside ? e.outside ?? 0.3 : 1);
      if (!timeOk) g = 0;
      if (!e.every) {
        // Schleife: innerhalb der Hörweite (plus Rand) laufen lassen, sonst ausblenden und freigeben
        let v = this.emitLoops.get(e.id) ?? null;
        if (!v && timeOk && d < e.r + SOUNDSCAPE.startPad && this.canStart) {
          v = bank.start(e.sound, { vol: 0, organic: false, pos: this.at(isl.x + e.x, place.y + e.dy, isl.z + e.z), prio: e.prio ?? 1, filter: !!e.room, room: !!e.room });
          if (v) { this.emitLoops.set(e.id, v); this.stats.starts++; }
        }
        if (!v) continue;
        if (d > e.r + SOUNDSCAPE.stopPad || !timeOk) { v.fadeStop(0.4); this.emitLoops.delete(e.id); continue; }
        v.setPos(isl.x + e.x, place.y + e.dy, isl.z + e.z, 0.2);
        if (e.room) v.setCutoff(inside ? 18000 : SOUNDSCAPE.wallHz, 0.13);
        v.setGain(g, 0.25);
        continue;
      }
      // Einzelklänge in zufälligem Abstand, nur in Hörweite und nicht in der Pause
      let t = this.emitT.get(e.id);
      if (t === undefined) t = e.every[0] * Math.random();
      t -= dt;
      if (t <= 0) {
        t = e.every[0] + Math.random() * (e.every[1] - e.every[0]);
        if (!paused && g > 0.01) {
          const sp = e.spread ?? 0, ang = Math.random() * Math.PI * 2, rr = Math.random() * sp;
          this.oneShot(e.sound, isl.x + e.x + Math.cos(ang) * rr, place.y + e.dy, isl.z + e.z + Math.sin(ang) * rr, g, e.prio ?? 0);
        }
      }
      this.emitT.set(e.id, t);
    }
  }

  private oneShot(id: string, x: number, y: number, z: number, vol: number, prio: number) {
    const o = this.o;
    o.vol = vol; o.pos = this.at(x, y, z); o.prio = prio; o.organic = true; o.at = null; o.room = false; o.filter = false;
    if (bank.play(id, o)) this.stats.oneShots++;
  }

  private at(x: number, y: number, z: number) { const p = this.pos; p.x = x; p.y = y; p.z = z; return p; }

  private dropEmitters() {
    for (const v of this.emitLoops.values()) v.fadeStop(0.4);
    this.emitLoops.clear();
    this.emitT.clear();
  }

  /** alles klickfrei beenden (Rückkehr ins Hauptmenü, Weltwechsel): keine Stimme, kein Zähler bleibt */
  stop() {
    for (const k in this.beds) this.fadeBed(k as keyof IslandSoundscape['beds']);
    this.coastVoice?.fadeStop(0.3);
    this.coastVoice = null;
    this.dropEmitters();
    this.roomBedId = '';
    this.landK = 0; this.sd = 999; this.snap = true; this.coastT = 0; this.retryT = 0;
    this.hit.inland = false; this.hit.d = 999;
    bank.setRoom(0);
  }
}

/** Hilfe für Prüfungen: Punktquellen eines Klangbilds als Liste (Kennung, Klang, Ort) */
export function emittersOf(id: string): readonly IslandEmitter[] { return ISLAND_AUDIO[id]?.emitters ?? []; }
