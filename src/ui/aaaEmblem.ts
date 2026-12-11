// Patch 4.9.7a – Sturmkrone-Emblem des AAA-Designsystems: feine Linienzeichnung in gealtertem Messing (nur Konturen, `currentColor`), für den
// Welt-Ladebildschirm und das Hauptmenü. Das farbige Wappen (`logoSvg.ts`) bleibt das App-Symbol.
// 4.9.7a-Boot: das große Kompassrosen-Wappen des Boot-Ladebildschirms (`aaaCrestSvg`, 4.9.7a-Polish) ist durch das offizielle Key Art ersetzt.

/** Krone, Blitz und Wellen im 120er-Raster (Mitte 60, 60) – gemeinsam für Emblem und Wappen */
const CROWN = '<path d="M36 74V50l8.5 13L52 42l8 18 8-18 7.5 21L84 50v24Z" stroke-width="1.5"/><path d="M36 74h48M38 79h44" stroke-width="1.1"/><circle cx="36" cy="48" r="1.9" stroke-width="1"/><circle cx="52" cy="40" r="1.9" stroke-width="1"/><circle cx="60" cy="36.5" r="2.2" stroke-width="1"/><circle cx="68" cy="40" r="1.9" stroke-width="1"/><circle cx="84" cy="48" r="1.9" stroke-width="1"/><path d="M61.5 47 56 60h4.5l-2.4 9.5 7.8-13.4h-4.6l2.6-9.1Z" stroke-width="1.1"/><path d="M30 88c6-3.4 11 3.4 17 0s11-3.4 17 0 11 3.4 17 0 9-3 10-1.6" stroke-width="1" opacity=".85"/><path d="M36 94c5-2.6 9 2.6 14 0s9-2.6 14 0 9 2.6 14 0" stroke-width=".8" opacity=".55"/>';

const f2 = (v: number) => v.toFixed(2);

/** Teilstriche auf einem Ring um (c, c): n Striche, jeder `every`-te lang */
function ticks(c: number, n: number, every: number, rLong: number, rShort: number, rOut: number): string {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, r0 = i % every === 0 ? rLong : rShort, s = Math.sin(a), k = Math.cos(a);
    d += `M${f2(c + s * r0)} ${f2(c - k * r0)}L${f2(c + s * rOut)} ${f2(c - k * rOut)}`;
  }
  return d;
}

export function aaaEmblemSvg(id = 'em'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" class="aaa-emblem" viewBox="0 0 120 120" role="img" aria-label="Sturmkrone"><defs><linearGradient id="${id}-g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="120"><stop offset="0" stop-color="#E2C48A"/><stop offset=".55" stop-color="#C29B57"/><stop offset="1" stop-color="#8C6D38"/></linearGradient></defs><g fill="none" stroke="url(#${id}-g)" stroke-linecap="round" stroke-linejoin="round"><circle cx="60" cy="60" r="57.5" stroke-width=".7" opacity=".55"/><circle cx="60" cy="60" r="55" stroke-width="1"/><path d="${ticks(60, 32, 8, 50.5, 52.6, 55)}" stroke-width=".8" opacity=".8"/><circle cx="60" cy="60" r="47" stroke-width=".6" opacity=".6"/><path d="M60 1.5V8M118.5 60H112M60 118.5V112M1.5 60H8" stroke-width="1.1"/>${CROWN}</g></svg>`;
}
