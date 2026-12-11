// Patch 4.9.7a – Sturmkrone-Emblem des AAA-Designsystems: feine Linienzeichnung in gealtertem Messing (nur Konturen, `currentColor`), für den
// Boot-Ladebildschirm (steht fest in index.html, `node scripts/build-logo.mjs` schreibt es dorthin), den Welt-Ladebildschirm und das Hauptmenü.
// Das farbige Wappen (`logoSvg.ts`) bleibt das App-Symbol.

export function aaaEmblemSvg(id = 'em'): string {
  // Ticks auf dem Kompassring: 32 Teilstriche, jeder achte länger
  let ticks = '';
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2, long = i % 8 === 0, r0 = long ? 50.5 : 52.6, r1 = 55;
    const x0 = 60 + Math.sin(a) * r0, y0 = 60 - Math.cos(a) * r0, x1 = 60 + Math.sin(a) * r1, y1 = 60 - Math.cos(a) * r1;
    ticks += `M${x0.toFixed(2)} ${y0.toFixed(2)}L${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" class="aaa-emblem" viewBox="0 0 120 120" role="img" aria-label="Sturmkrone"><defs><linearGradient id="${id}-g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="120"><stop offset="0" stop-color="#E2C48A"/><stop offset=".55" stop-color="#C29B57"/><stop offset="1" stop-color="#8C6D38"/></linearGradient></defs><g fill="none" stroke="url(#${id}-g)" stroke-linecap="round" stroke-linejoin="round"><circle cx="60" cy="60" r="57.5" stroke-width=".7" opacity=".55"/><circle cx="60" cy="60" r="55" stroke-width="1"/><path d="${ticks}" stroke-width=".8" opacity=".8"/><circle cx="60" cy="60" r="47" stroke-width=".6" opacity=".6"/><path d="M60 1.5V8M118.5 60H112M60 118.5V112M1.5 60H8" stroke-width="1.1"/><path d="M36 74V50l8.5 13L52 42l8 18 8-18 7.5 21L84 50v24Z" stroke-width="1.5"/><path d="M36 74h48M38 79h44" stroke-width="1.1"/><circle cx="36" cy="48" r="1.9" stroke-width="1"/><circle cx="52" cy="40" r="1.9" stroke-width="1"/><circle cx="60" cy="36.5" r="2.2" stroke-width="1"/><circle cx="68" cy="40" r="1.9" stroke-width="1"/><circle cx="84" cy="48" r="1.9" stroke-width="1"/><path d="M61.5 47 56 60h4.5l-2.4 9.5 7.8-13.4h-4.6l2.6-9.1Z" stroke-width="1.1"/><path d="M30 88c6-3.4 11 3.4 17 0s11-3.4 17 0 11 3.4 17 0 9-3 10-1.6" stroke-width="1" opacity=".85"/><path d="M36 94c5-2.6 9 2.6 14 0s9-2.6 14 0 9 2.6 14 0" stroke-width=".8" opacity=".55"/></g></svg>`;
}
