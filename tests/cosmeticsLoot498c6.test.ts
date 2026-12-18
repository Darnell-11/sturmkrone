// Patch 4.9.8c-6 – Endgame-Kosmetik: Beutequellen (höchstens ein Stück je Ereignis, nie doppelt, Gold nur zu besessener Figur), Meilensteine aus den
// Kaisersiegen, Spielstand rückwärtskompatibel (alte Stände ohne `ship.cosmetics`, fremde Kennungen, nicht Besessenes im Aussehen) und der
// Mitspieler-Steckbrief (`figureheadId`/`figureheadGold`/`shipEffectId`) über Protokoll, Paket und Shard hin und zurück.
import { describe, expect, it } from 'vitest';
import {
  COSMETIC_DROP, FIGUREHEADS, FIGUREHEAD_IDS, MILESTONE_COSMETICS, SHIP_EFFECTS, SHIP_EFFECT_IDS, cleanCosmetics, cosmeticKey, cosmeticPool,
  emptyCosmetics, grantCosmetic, grantName, milestoneCosmetics, owns, profileCosmetics, rollCosmetic, type CosmeticLook, type CosmeticSource,
} from '../src/data/shipCosmetics';
import { createSave, SAVE_VERSION } from '../src/core/save/types';
import { migrateSave } from '../src/core/save/migrations';
import {
  MMO_PROTOCOL, cleanIntent, cleanProfile, cleanServerMsg, decodePacket, encodePacket, newPlayerState, newProfile, type ServerMsg,
} from '../src/net/mmoProtocol';
import { MmoAuthority } from '../src/net/mmoAuthority';

const SOURCES = Object.keys(COSMETIC_DROP) as CosmeticSource[];

/** fester Zufall (LCG) für Monte-Carlo-Läufe */
function lcg(seed = 7) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

describe('4.9.8c-6 Beutequellen', () => {
  it('jedes Stück hat eine Quelle mit Beute-Text, jede Quelle außer Meilensteinen gibt etwas her', () => {
    for (const id of FIGUREHEAD_IDS) { expect(FIGUREHEADS[id].sources.length).toBeGreaterThan(0); expect(FIGUREHEADS[id].source.length).toBeGreaterThan(5); }
    for (const id of SHIP_EFFECT_IDS) { expect(SHIP_EFFECTS[id].sources.length).toBeGreaterThan(0); expect(SHIP_EFFECTS[id].source.length).toBeGreaterThan(5); }
    for (const src of SOURCES) {
      const p = cosmeticPool(src), c = COSMETIC_DROP[src];
      if (src === 'milestone') { expect(c).toEqual({ fig: 0, fx: 0, gold: 0 }); continue; }
      // eine Quelle mit Chance auf Figur/Effekt muss solche auch im Pool haben – sonst ist die Chance tot
      if (c.fig > 0) expect(p.figs.length, src).toBeGreaterThan(0);
      if (c.fx > 0) expect(p.fx.length, src).toBeGreaterThan(0);
      expect(c.fig + c.fx + c.gold, src).toBeGreaterThan(0);
    }
    // die Meilenstein-Stücke fallen nie aus Zufallsquellen
    for (const m of MILESTONE_COSMETICS) for (const src of SOURCES) {
      const p = cosmeticPool(src);
      if (src !== 'milestone') expect(m.grant.kind === 'fx' ? p.fx : p.figs).not.toContain(m.grant.id);
    }
  });

  it('höchstens ein Stück je Ereignis, nie doppelt, Gold nur zu besessener Figur – bis alles gesammelt ist', () => {
    for (const src of SOURCES) {
      if (src === 'milestone') continue; // nur über `milestoneCosmetics`
      const own = emptyCosmetics(), rnd = lcg(src.length * 31);
      for (let i = 0; i < 4000; i++) {
        const g = rollCosmetic(src, own, rnd(), rnd());
        if (!g) continue;
        expect(owns(own, g), `${src} ${g.kind} ${g.id}`).toBe(false);
        if (g.kind === 'gold') expect(own.figs).toContain(g.id);
        if (g.kind === 'fig') expect(cosmeticPool(src).figs).toContain(g.id);
        if (g.kind === 'fx') expect(cosmeticPool(src).fx).toContain(g.id);
        expect(grantCosmetic(own, g)).toBe(true);
        expect(grantCosmetic(own, g)).toBe(false);
        expect(grantName(g).length).toBeGreaterThan(8);
      }
      // alles aus der Quelle gesammelt (Gold nur, wenn die Quelle Gold gibt und Figuren besessen sind)
      expect(own.figs.sort()).toEqual([...cosmeticPool(src).figs].sort());
      expect(own.fx.sort()).toEqual([...cosmeticPool(src).fx].sort());
      expect(own.gold.sort()).toEqual(COSMETIC_DROP[src].gold > 0 ? [...own.figs].sort() : []);
      expect(rollCosmetic(src, own, 0, 0)).toBeNull();
    }
  });

  it('Kaiser: zuerst sicher die Königsglut, danach sicher eine Gold-Fassung; Weltboss gibt nur Gold zu Besessenem', () => {
    const own = emptyCosmetics();
    expect(rollCosmetic('kaiser', own, 0.99, 0.5)).toEqual({ kind: 'fx', id: 'royal_embers' });
    grantCosmetic(own, { kind: 'fx', id: 'royal_embers' });
    expect(rollCosmetic('kaiser', own, 0.99, 0.5)).toBeNull(); // keine Figur besessen → nichts zu vergolden
    expect(rollCosmetic('worldBoss', own, 0, 0)).toBeNull();
    grantCosmetic(own, { kind: 'fig', id: 'storm_lion' });
    expect(rollCosmetic('kaiser', own, 0.99, 0.99)).toEqual({ kind: 'gold', id: 'storm_lion' });
    expect(rollCosmetic('worldBoss', own, 0.1, 0)).toEqual({ kind: 'gold', id: 'storm_lion' });
    expect(rollCosmetic('worldBoss', own, 0.9, 0)).toBeNull();
  });

  it('Chancen je Quelle treffen ihre Zahlen (leere Sammlung, 20 000 Würfe)', () => {
    for (const src of ['leviathan', 'raidBoss', 'treasure', 'privateerBoss'] as CosmeticSource[]) {
      const rnd = lcg(99), n = 20000;
      let fig = 0;
      for (let i = 0; i < n; i++) if (rollCosmetic(src, emptyCosmetics(), rnd(), rnd())?.kind === 'fig') fig++;
      expect(Math.abs(fig / n - COSMETIC_DROP[src].fig), src).toBeLessThan(0.015);
    }
  });

  it('Meilensteine rückwirkend aus den Kaisersiegen, einmalig', () => {
    const own = emptyCosmetics();
    expect(milestoneCosmetics(0, own)).toEqual([]);
    expect(milestoneCosmetics(1, own)).toEqual([{ kind: 'fx', id: 'storm_lightning' }]);
    expect(milestoneCosmetics(5, own)).toEqual([{ kind: 'fx', id: 'storm_lightning' }, { kind: 'fig', id: 'crowned_reaper' }]);
    for (const g of milestoneCosmetics(5, own)) grantCosmetic(own, g);
    expect(milestoneCosmetics(5, own)).toEqual([]);
  });
});

describe('4.9.8c-6 Spielstand', () => {
  it('Besitz säubern: fremde Kennungen, Doppelte, Gold ohne Basis; Auswahl folgt dem Besitz', () => {
    const look: CosmeticLook = { fig: 'iron_valkyrie', figGold: true, fx: 'hellfire' };
    const c = cleanCosmetics({ figs: ['storm_lion', 'storm_lion', 'hacker', 7], gold: ['storm_lion', 'bone_kraken'], fx: ['hellfire', '<script>'] }, look);
    expect(c).toEqual({ figs: ['storm_lion'], gold: ['storm_lion'], fx: ['hellfire'] });
    expect(look).toEqual({ fx: 'hellfire' });
    const look2: CosmeticLook = { fig: 'storm_lion', figGold: true };
    cleanCosmetics(c, look2);
    expect(look2).toEqual({ fig: 'storm_lion', figGold: true });
    const look3: CosmeticLook = { fig: 'storm_lion', figGold: false };
    cleanCosmetics(c, look3);
    expect(look3).toEqual({ fig: 'storm_lion' });
    expect(cleanCosmetics(null)).toEqual(emptyCosmetics());
    expect(cleanCosmetics('kaputt')).toEqual(emptyCosmetics());
  });

  it('alter Stand ohne Kosmetik lädt verlustfrei, neuer Stand übersteht JSON hin und zurück', () => {
    const s = createSave('Alt', 'pirat', 'x');
    const old = JSON.parse(JSON.stringify(s)) as Record<string, any>;
    delete old.ship.cosmetics;
    old.ship.look = { ...old.ship.look, fig: 'storm_lion', fx: 'hellfire' }; // ausgerüstet, aber nie besessen
    const r = migrateSave(old, 'x');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.version).toBe(SAVE_VERSION);
    expect(r.data.ship.cosmetics).toEqual(emptyCosmetics());
    expect(r.data.ship.look.fig).toBeUndefined();
    expect(r.data.ship.look.fx).toBeUndefined();
    expect(r.data.ship.look.hull).toBe(s.ship.look.hull);

    const n = createSave('Neu', 'pirat', 'x');
    n.ship.cosmetics = { figs: ['ghost_siren', 'crowned_reaper'], gold: ['ghost_siren'], fx: ['ghostfire', 'storm_lightning'] };
    n.ship.look = { ...n.ship.look, fig: 'ghost_siren', figGold: true, fx: 'storm_lightning' };
    const r2 = migrateSave(JSON.parse(JSON.stringify(n)), 'x');
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.data.ship.cosmetics).toEqual(n.ship.cosmetics);
    expect(cosmeticKey(r2.data.ship.look)).toBe('ghost_siren|1|storm_lightning');
  });
});

describe('4.9.8c-6 Mitspieler-Steckbrief', () => {
  const prof = () => {
    const p = newProfile('p:a');
    p.name = 'Ada'; p.shipTier = 4;
    p.figureheadId = 'leviathan_skull'; p.figureheadGold = true; p.shipEffectId = 'bloodmoon_abyss';
    return p;
  };

  it('cleanProfile: Felder bleiben, Unsinn wird leer, alte Clients ohne Felder bleiben gültig', () => {
    const p = cleanProfile(JSON.parse(JSON.stringify(prof())))!;
    expect([p.figureheadId, p.figureheadGold, p.shipEffectId]).toEqual(['leviathan_skull', true, 'bloodmoon_abyss']);
    expect(profileCosmetics(p)).toEqual({ fig: 'leviathan_skull', figGold: true, fx: 'bloodmoon_abyss' });
    const bad = cleanProfile({ ...prof(), figureheadId: 'X'.repeat(80), figureheadGold: 'ja', shipEffectId: '<img onerror=1>' })!;
    expect([bad.figureheadId, bad.figureheadGold, bad.shipEffectId]).toEqual(['', false, '']);
    // Form gültig, Kennung unbekannt: das Protokoll lässt sie durch, der Empfänger verwirft sie
    const unk = cleanProfile({ ...prof(), figureheadId: 'golden_duck', shipEffectId: 'rainbow' })!;
    expect(profileCosmetics(unk)).toEqual({});
    // Gold ohne Figur gibt es nicht
    expect(cleanProfile({ ...prof(), figureheadId: '', figureheadGold: true })!.figureheadGold).toBe(false);
    const legacy = JSON.parse(JSON.stringify(prof()));
    delete legacy.figureheadId; delete legacy.figureheadGold; delete legacy.shipEffectId;
    const l = cleanProfile(legacy)!;
    expect([l.figureheadId, l.figureheadGold, l.shipEffectId]).toEqual(['', false, '']);
    expect(cosmeticKey(profileCosmetics(l))).toBe('|0|');
  });

  it('hello → Shard → profiles beim anderen Kapitän, als Paket kodiert und gesäubert', () => {
    const inbox = new Map<string, ServerMsg[]>();
    const auth = new MmoAuthority({ stance: () => 'neutral' as never }, { safeAt: () => '' }, (to, msg) => { const l = inbox.get(to) ?? []; l.push(structuredClone(msg)); inbox.set(to, l); });
    const b = newProfile('p:b'); b.name = 'Bea';
    const st = newPlayerState(); st.mhp = 100; st.hp = 100;
    auth.join(b, st, 0);
    const hello = cleanIntent(decodePacket(encodePacket({ k: 'hello', v: MMO_PROTOCOL, profile: prof(), state: st })));
    expect(hello?.k).toBe('hello');
    if (hello?.k !== 'hello') return;
    auth.handle('p:a', hello, 0.1);
    for (let t = 0.1; t < 0.4; t += 0.06) { for (const p of auth.list) if (!p.bot) p.seen = t; auth.tick(t); }
    const got = (inbox.get('p:b') ?? []).map((m) => cleanServerMsg(decodePacket(encodePacket(m)))).find((m) => m?.k === 'profiles') as Extract<ServerMsg, { k: 'profiles' }> | undefined;
    const a = got?.list.find((p) => p.id === 'p:a');
    expect(a, 'Steckbrief von Ada kommt bei Bea an').toBeTruthy();
    expect(profileCosmetics(a!)).toEqual({ fig: 'leviathan_skull', figGold: true, fx: 'bloodmoon_abyss' });
    // Wechsel: ein neuer Steckbrief mit anderem Effekt ändert den Schlüssel (das Mitspieler-Schiff wird neu gebaut)
    const changed = { ...prof(), shipEffectId: 'ghostfire' };
    const upd = cleanIntent(decodePacket(encodePacket({ k: 'profile', profile: changed })));
    expect(upd?.k).toBe('profile');
    if (upd?.k !== 'profile') return;
    auth.handle('p:a', upd, 1);
    for (let t = 1; t < 1.3; t += 0.06) { for (const p of auth.list) if (!p.bot) p.seen = t; auth.tick(t); }
    const last = [...(inbox.get('p:b') ?? [])].reverse().find((m) => m.k === 'profiles') as Extract<ServerMsg, { k: 'profiles' }> | undefined;
    const a2 = last?.list.find((p) => p.id === 'p:a');
    expect(cosmeticKey(profileCosmetics(a2!))).toBe('leviathan_skull|1|ghostfire');
    expect(cosmeticKey(profileCosmetics(a2!))).not.toBe(cosmeticKey(profileCosmetics(a!)));
  });
});
