// 6.0: Offline-Speicher – das Hauptbündel passt ins Vorab-Paket, Abruf-Dateien liegen mit genug Plätzen im passenden Speicher
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const vite = readFileSync('vite.config.ts', 'utf-8');
const slots = (cache: string) => Number(new RegExp(`cacheName: '${cache}', expiration: \\{ maxEntries: (\\d+)`).exec(vite)?.[1] ?? 0);
const count = (dir: string): number => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(`${dir}/${e.name}`) : 1), 0) : 0);

describe('6.0 Offline-Speicher', () => {
  it('die Grenze des Vorab-Pakets lässt Luft über dem Hauptbündel', () => {
    const mb = Number(/maximumFileSizeToCacheInBytes: (\d+) \* 1024 \* 1024/.exec(vite)?.[1]);
    expect(mb).toBeGreaterThanOrEqual(8);
    const built = 'dist/assets';
    if (existsSync(built)) for (const f of readdirSync(built).filter((n) => /^index-.*\.js$/.test(n))) expect(statSync(`${built}/${f}`).size).toBeLessThan(mb * 1024 * 1024);
  });
  it('jeder Abruf-Speicher fasst alle seine Dateien', () => {
    const jobs: [string, string[]][] = [
      ['sturmkrone-vfx', ['public/assets/vfx']], ['sturmkrone-gear600', ['public/assets/gear600']], ['sturmkrone-troops', ['public/models/troops']],
      ['sturmkrone-islands', ['public/assets/world/islands_600', 'public/assets/world/fauna600', 'public/assets/world/events600']],
      ['sturmkrone-harbor', ['public/assets/world/harbor_496d']], ['sturmkrone-ships', ['public/assets/ships']], ['sturmkrone-ui', ['public/ui/scenes', 'public/ui/goods', 'public/ui/items']],
    ];
    const knapp = jobs.map(([c, d]) => [c, slots(c), d.reduce((n, x) => n + count(x), 0)] as const).filter(([, s, n]) => s < n);
    expect(knapp).toEqual([]);
  });
  it('Netz und Beschreibung der Massentruppen liegen im selben Speicher', () => {
    expect(vite).toMatch(/globIgnores: \[[^\]]*'\*\*\/models\/troops\/\*\*'/);
    expect(vite).toContain("url.pathname.includes('/models/troops/')");
  });
});
