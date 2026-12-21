/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

// Auf GitHub Pages liegt das Spiel unter /<repo-name>/ – der Workflow setzt BASE_PATH.
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon_sturmkrone.png', 'apple_touch_sturmkrone.png', 'sturmkrone_boot.webp', 'sturmkrone_crown.webp', 'sturmkrone_lockup.webp'],
      manifest: {
        name: 'Sturmkrone',
        short_name: 'Sturmkrone',
        description: 'Anime-Piratenabenteuer auf hoher See – zu Fuß und mit dem eigenen Schiff.',
        lang: 'de',
        theme_color: '#0B0E12',
        background_color: '#0B0E12',
        display: 'fullscreen',
        orientation: 'any',
        start_url: base,
        scope: base,
        icons: [
          // 4.9.7b: Leviathan-Krone aus dem Key Art (qa-Skript make_icons.py); die alten Wappen-Symbole bleiben unangetastet liegen
          { src: 'favicon_sturmkrone.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa_sturmkrone_192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa_sturmkrone_512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable_sturmkrone_512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Draco-Decoder (wasm) gehört zum Offline-Paket; der KTX2-Transcoder wird nur bei Bedarf geladen
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,json,glb,wasm}'],
        // 4.93-Audio: das Audio-Manifest gehört nicht ins Vorab-Paket – die Audio-Bank lädt es (und jede Klangdatei) erst nach dem Hauptmenü
        // 4.93B-1: das Säbel-Kit (Hüftscheide, Schnittbögen) lädt nur bei Klassenwahl oder Sichtkontakt – nie im Vorab-Paket vor dem Hauptmenü
        // 4.9.5: Figuren (Hero-Körper und -Kleidung, KayKit-Animationen) und Ausrüstungsmodelle lädt das Spiel erst nach dem Hauptmenü – nie im
        // Vorab-Paket (sonst lüde der Service Worker gut 60 MB parallel zum Start); sie landen beim ersten Laden im Laufzeit-Cache `sturmkrone-figures`
        // 4.9.6d: Hafen-Modelle und -Texturen von Ankerglück (rund 20 MB) laden nach dem Hauptmenü (`world/harbor496d.ts`), nie im Vorab-Paket
        // 4.9.8b-MemOpt: die Kopien von Draco und Basis, die three.js über `new URL(…, import.meta.url)` ins Bündel zieht, braucht das Vorab-Paket
        // nicht (Draco läuft über libs/draco, Basis nur bei einer KTX2-Datei)
        // 4.9.8c-2: Gold-Master-Schiffe (`assets/ships/`, 3,6 / 10,7 MB je Klasse) laden auf Abruf über den Pool `ship:<klasse>`
        globIgnores: ['**/assets/draco_*', '**/assets/basis_transcoder-*', '**/audio/**', '**/models/gear/**', '**/models/vfx/vfx_sabre_flurry_arcs.glb', '**/assets/characters/**', '**/assets/world/harbor_496d/**', '**/assets/ships/**', '**/assets/vfx/**'],
        // 5.0a: das Hauptbündel trägt jetzt die Crew (5,3 MB) – Grenze 6 MiB, damit es offline vorgeladen bleibt
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        // Klangdateien (Musik, Effekte, Stimmen: rund 30 MB Ogg) gehören nicht ins Offline-Paket, werden aber beim ersten Hören zwischengespeichert;
        // ohne Datei spielt die prozedurale Synthese. Das Manifest wird bei jedem Start im Hintergrund aufgefrischt.
        runtimeCaching: [{
          urlPattern: ({ url }: { url: URL }) => url.pathname.includes('/audio/') && url.pathname.endsWith('.ogg'),
          handler: 'CacheFirst',
          options: { cacheName: 'sturmkrone-audio', expiration: { maxEntries: 320 }, cacheableResponse: { statuses: [200] } },
        }, {
          urlPattern: ({ url }: { url: URL }) => url.pathname.endsWith('/audio/audio-manifest.json'),
          handler: 'StaleWhileRevalidate',
          options: { cacheName: 'sturmkrone-audio-manifest', cacheableResponse: { statuses: [200] } },
        }, {
          // 4.93B-1: Klassen-Kits auf Abruf – beim ersten Laden zwischengespeichert (danach auch offline da)
          urlPattern: ({ url }: { url: URL }) => /\/models\/(gear\/w_saebel_scheide|vfx\/vfx_sabre_flurry_arcs)\.glb$/.test(url.pathname),
          handler: 'CacheFirst',
          options: { cacheName: 'sturmkrone-kits', expiration: { maxEntries: 32 }, cacheableResponse: { statuses: [200] } },
        }, {
          // 4.9.5: Figuren und Ausrüstung nach dem Hauptmenü – beim ersten Laden zwischengespeichert (danach auch offline da)
          urlPattern: ({ url }: { url: URL }) => /\/(assets\/characters\/(hero495|kaykit|mocap)\/|models\/gear\/)/.test(url.pathname),
          handler: 'CacheFirst',
          options: { cacheName: 'sturmkrone-figures', expiration: { maxEntries: 400 }, cacheableResponse: { statuses: [200] } },
        }, {
          // 4.9.6d: Hafen-Umbau (Modelle und Oberflächen) nach dem Hauptmenü – beim ersten Laden zwischengespeichert
          urlPattern: ({ url }: { url: URL }) => url.pathname.includes('/assets/world/harbor_496d/'),
          handler: 'CacheFirst',
          options: { cacheName: 'sturmkrone-harbor', expiration: { maxEntries: 64 }, cacheableResponse: { statuses: [200] } },
        }, {
          // 4.9.8c-2: Gold-Master-Schiffe laden erst auf Abruf (eigenes Schiff der Klasse oder eins in der Nähe) – nie im Vorab-Paket,
          // beim ersten Laden zwischengespeichert
          urlPattern: ({ url }: { url: URL }) => url.pathname.includes('/assets/ships/'),
          handler: 'CacheFirst',
          options: { cacheName: 'sturmkrone-ships', expiration: { maxEntries: 16 }, cacheableResponse: { statuses: [200] } },
        }, {
          // 4.9.8c-11: Flipbook-Atlanten (fünf WebP, < 1 MB) laden erst beim ersten Schiffs-Effekt
          urlPattern: ({ url }: { url: URL }) => url.pathname.includes('/assets/vfx/'),
          handler: 'CacheFirst',
          options: { cacheName: 'sturmkrone-vfx', expiration: { maxEntries: 8 }, cacheableResponse: { statuses: [200] } },
        }],
      },
    }),
  ],
  test: {
    include: ['tests/**/*.test.ts'],
    // die Welt-Prüfungen (Routen um alle Inseln, Blueprints, Kriegssimulation) rechnen viel: auf dem GitHub-Rechner bis zu viermal langsamer als lokal
    testTimeout: 30000,
  },
});
