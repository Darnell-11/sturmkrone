import { defineConfig } from 'vitest/config';
// Back-Skripte der Welt (kein Test): `npx vitest run --config tools/world/vitest.bake.config.ts --root .`
export default defineConfig({ test: { include: ['tools/world/*.bake.ts'], testTimeout: 120000 } });
