// Update 6.0 · Gezeichnete Sinnbilder für Gegenstände, Waren, Künste und Talente (24 × 24, einfarbig über `currentColor`).
// Die Daten tragen ihre Zeichen weiter als kurzes Schriftzeichen (`icon`), die Oberfläche zeigt sie nie als Emoji, sondern über `sign(icon)`.
import { GLYPHS } from './parts';

const D = {
  stahl: '<path d="M6.6 5h10.8l1.8 5.2H4.8Zm-3 6.4h7.6l1.4 6.8H2Zm9.8 0h7.4l1.4 6.8h-10Z"/><path d="M7.9 6.3h8.2l.5 1.3H7.4Z" fill="#fff" fill-opacity=".35"/>',
  holz: '<path d="M6.8 3.6h11.6a3.4 3.4 0 0 1 0 6.8H6.8Zm-.6 8.2h12.6a3.8 3.8 0 0 1 0 7.8H6.2Z"/><circle cx="6.4" cy="7" r="3.5"/><circle cx="6" cy="15.7" r="4"/><circle cx="6.4" cy="7" r="1.8" fill="#000" fill-opacity=".45"/><circle cx="6" cy="15.7" r="2.2" fill="#000" fill-opacity=".45"/>',
  schwefel: '<path d="M10.5 2h3v2l3.6 5.5c2.7 4 4.4 6.4 4.4 8.8 0 2.6-2.4 3.7-9.5 3.7s-9.5-1.1-9.5-3.7c0-2.4 1.7-4.8 4.4-8.8L10.5 4Z"/><path d="M7 15.5c2-1.5 3.5 1 5 0s3.3-1.3 5 0l1.3 2.6c0 1.2-2.7 1.7-6.3 1.7s-6.3-.5-6.3-1.7Z" fill="#000" fill-opacity=".35"/>',
  obsidian: '<path d="M11 1.8 18.5 8l2 9.5-7 4.7-8.4-3.4L3 9.5Z"/><path d="m11 1.8.8 9.2 8.7 6.5M11.8 11 3 9.5m8.8 1.5-6.7 7.8" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="1.1"/>',
  kohle: '<path d="m3 15.5 3-5.3 5.3.4 2.3 4.4-2.6 5.3H5Zm10-8.6L16.8 4l4.5 2.5.5 5-4.7 2.7-3.2-2.8Zm.8 9.5 3-2 4.5 1.3.4 3.7-3.9 2.4-4.1-1.2Z"/><path d="m6 10.2 2.2 4.3 5.4.5M8.2 14.5 5 20.3" fill="none" stroke="#000" stroke-opacity=".4"/>',
  pfeffer: '<path d="M14.5 6.5c3.8 1 5.6 4 4.8 7.8C18.2 19.5 11 22.6 3 21.4c6-1.4 7-4.4 7-8.4 0-3.3 1.4-6 4.5-6.5Z"/><path d="M14 6.6c-.4-2 .6-3.8 2.8-4.6l.8 1.6c-1.3.6-1.8 1.6-1.4 3Z"/>',
  garn: '<circle cx="11.5" cy="11.5" r="8.8"/><path d="M4 9.5c5-1.8 10-1 14.8 2.4M3.6 14c4.6-2 9.6-1.4 14.2 1.8M8 3.6c4.3 2.3 7.6 5.7 9.7 10.2M12 3c3.2 1.8 6 4.4 8 7.8" fill="none" stroke="#000" stroke-opacity=".42" stroke-width="1.2"/><path d="M16 19c2 2 4 2.4 6 1.4l.6 1.5c-3 1.5-5.8.8-8-1.6Z"/>',
  tuch: '<path d="M4 3.5h11a2.5 2.5 0 0 1 2.5 2.5v9H6.8A2.8 2.8 0 0 1 4 12.2Z"/><path d="M4 16.4h13.5V7.8H20v9.6a3.1 3.1 0 0 1-3.1 3.1H7A3 3 0 0 1 4 17.5Z"/><path d="M7 7h7.5M7 10h7.5" stroke="#000" stroke-opacity=".38" stroke-width="1.2" fill="none"/>',
  tee: '<path d="M3 10h14.5v1.4h1.2a3 3 0 0 1 0 6h-2A6.6 6.6 0 0 1 10.8 20h-1A6.8 6.8 0 0 1 3 13.2Zm14.5 3.2v2.4h1a1.2 1.2 0 0 0 0-2.4Z"/><path d="M7 2.5c1.6 1.8-1.4 3 .2 5M11 2.5c1.6 1.8-1.4 3 .2 5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  wein: '<path d="M6 2h12c.6 6-1.6 10-4.9 10.7v6.1l3.9 1.4V22H7v-1.8l3.9-1.4v-6.1C7.6 12 5.4 8 6 2Z"/><path d="M7.6 6.4h8.8c-.4 2.7-1.9 4.6-4.4 4.6S8 9.100 7.6 6.400Z" fill="#000" fill-opacity=".4"/>',
  seide: '<path d="M12 10.5C9 4.500 4.500 4 3 5.500c-1.500 1.600 1 6.500 7 7.200L6 21l3.500-1 1 2L12 15l1.500 7 1-2L18 21l-4-8.300c6-.7 8.500-5.600 7-7.200-1.500-1.500-6-1-9 5Z"/><circle cx="12" cy="11.700" r="1.700" fill="#000" fill-opacity=".45"/>',
  kiste: '<path d="M2.500 6.500 12 2.500l9.500 4v11L12 21.500l-9.500-4Z"/><path d="M2.500 6.500 12 10.700l9.500-4.200M12 10.700v10.800M7 4.600l9.700 4.200v3.600" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="1.200"/>',
  fass: '<path d="M7 2.500h10c2 2.700 3 6 3 9.500s-1 6.800-3 9.500H7C5 18.800 4 15.500 4 12s1-6.800 3-9.500Z"/><path d="M5 7h14M5 17h14M12 2.500v19" stroke="#000" stroke-opacity=".4" stroke-width="1.300" fill="none"/>',
  medizin: '<path d="M9 2h6v3l-1 1v2.200c2.800.8 4.500 2.900 4.500 5.800v5.500A2.500 2.500 0 0 1 16 22H8a2.500 2.500 0 0 1-2.500-2.500V14c0-2.900 1.700-5 4.500-5.800V6L9 5Z"/><path d="M11 11.500h2v2.600h2.600v2H13v2.600h-2v-2.600H8.400v-2H11Z" fill="#000" fill-opacity=".5"/>',
  fleisch: '<path d="M13 3.200c4.600-1.900 8.500 1.300 8.300 6-.3 5.200-4.800 8.300-9.600 7.200L9 19.100l.4 1.600-1.800 1.800-1.500-1.300-.6-.1-.2-.6L4 19l1.800-1.800 1.600.4 2.700-2.700C8.700 10 9.300 5 13 3.200Z"/><circle cx="16.300" cy="8.300" r="2" fill="#000" fill-opacity=".4"/>',
  schuessel: '<path d="M2 11.500h20c0 4.300-2.300 7.200-5.500 8.500V22h-9v-2C4.300 18.700 2 15.800 2 11.500Z"/><path d="M6.500 10c0-3 2.500-3.500 2.500-5.500S7.500 2.500 7.500 1.500M12 10c0-3 2.500-3.500 2.500-5.500S13 2.500 13 1.500" fill="none" stroke="currentColor" stroke-width="1.600" stroke-linecap="round"/>',
  dreispitz: '<path d="M1.500 13.500C4 12 6 9 7.500 5.500 9 4 15 4 16.500 5.500 18 9 20 12 22.500 13.500 21 17.500 16.500 19 12 19S3 17.500 1.500 13.500Z"/><path d="M4 14c4.500 2.200 11.500 2.200 16 0" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="1.400"/><path d="M17 6c2-1 3.800-3 4-4.500 1 2.500-.500 5.500-3 6.500Z"/>',
  helm: '<path d="M12 2c5.200 0 8.500 4 8.500 9.500V21h-6v-7l-2.500-2-2.500 2v7h-6v-9.500C3.500 6 6.800 2 12 2Z"/><path d="M12 2v9" stroke="#000" stroke-opacity=".4" stroke-width="1.400"/>',
  schulter: '<path d="M2 15.500C2 8 6.500 3 13 3c5 0 9 3.500 9 8l-2 7H4.500Z"/><path d="M5 14.500C5.500 10 8.500 7 13 7c3.300 0 6 1.600 7 4.200M7 17.500c.5-3 2.700-5 6-5 2.500 0 4.500.900 5.800 2.500" fill="none" stroke="#000" stroke-opacity=".42" stroke-width="1.300"/>',
  brust: '<path d="M5 3.500 9 2l3 3 3-3 4 1.500 2.500 6.500-3.500 2v10H6V12L2.500 10Z"/><path d="M12 5v16M7 12.500h10M8 17h8" fill="none" stroke="#000" stroke-opacity=".42" stroke-width="1.200"/>',
  hemd: '<path d="m8 2.500 4 2.500 4-2.500 6 4-2.500 5L17 10.500V21.500H7V10.500l-2.500 1L2 6.500Z"/>',
  kette: '<path d="M7.500 3a4.500 4.500 0 0 1 4.500 4.500 4.500 4.500 0 0 1 4.500 4.500 4.500 4.500 0 1 1-5 7.200A4.500 4.500 0 1 1 7.200 12 4.500 4.500 0 0 1 7.500 3Zm0 2.200a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600Zm-.1 9a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600Zm9.100 0a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600Z" fill-rule="evenodd"/>',
  umhang: '<path d="M7.500 2.500h9L21 21c-3 1-5-1-6.500 0s-3.500 1-5 0-3.500 1-6.500 0Z"/><path d="M9.500 5C10 11 9.500 16 8.500 20.500M14.500 5c-.500 6 0 11 1 15.500" fill="none" stroke="#000" stroke-opacity=".4" stroke-width="1.200"/>',
  handschuh: '<path d="M6.500 11V5.500c0-1.600 2.200-1.600 2.200 0V4c0-1.600 2.300-1.600 2.300 0v-.800c0-1.600 2.300-1.600 2.300 0V4.500c0-1.500 2.200-1.500 2.200 0v5.300l1.500-1.300c1.300-1 2.800.200 2 1.600L16 15.500V18H6.500Z"/><path d="M6 19h10.500v3H6Z"/>',
  hose: '<path d="M6 2h12l1.500 20h-5.700L12 9.500 10.200 22H4.500Z"/><path d="M6 5.500h12" stroke="#000" stroke-opacity=".45" stroke-width="1.400"/>',
  schiene: '<path d="M8 2h8l1 13 1.500 7h-13L7 15Z"/><path d="M8.500 7.500h7M8 12h8" stroke="#000" stroke-opacity=".42" stroke-width="1.300" fill="none"/>',
  stiefel: '<path d="M6.500 2H14v11.500l6 2.700c1 .500 1.500 1.300 1.500 2.400V21h-15Z"/><path d="M6.500 5H14M6.500 18.500h15" stroke="#000" stroke-opacity=".42" stroke-width="1.300" fill="none"/>',
  amulett: '<path d="M5 1.500c0 7 2 9.500 6 10.500l-.300 1.200h2.600L13 12c4-1 6-3.500 6-10.500h-1.800C17.200 7 15.500 9.300 12 10 8.500 9.300 6.800 7 6.800 1.500Z"/><circle cx="12" cy="17.500" r="4.800"/><path d="m12 14.500 2.200 3-2.200 3-2.200-3Z" fill="#000" fill-opacity=".45"/>',
  faust: '<path d="M4 10.500V7.300c0-2.400 3.500-2.400 3.500-.300V5.800c0-2.400 3.700-2.400 3.700 0v-.300c0-2.300 3.600-2.300 3.600 0v.800c0-2.200 3.400-2.200 3.400 0V14c0 3.300-1.600 5-3.200 5.800V22h-8v-2.300C5 18.500 4 16 4 13.500Z"/><path d="M7.500 7v4M11.200 6v5M14.800 6.500V11M4 12h9.500c1.800 0 1.800 3 0 3H9.500" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="1.200"/>',
  dolch: '<path d="M12 1.500 15 6v9H9V6Z"/><path d="M5.500 15h13v2.200h-5V20a1.500 1.500 0 1 1-3 0v-2.800h-5Z"/><path d="M12 4v11" stroke="#000" stroke-opacity=".4" stroke-width="1.100"/>',
  kugel: '<path d="M12 2a8 8 0 0 1 5 14.200l2 3.800v2H5v-2l2-3.800A8 8 0 0 1 12 2Z"/><path d="M8 9c1.500-3 4-3.500 6-3M9.500 13.500c2 1 4.500.500 6-2" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.300" stroke-linecap="round"/>',
  funke: '<path d="M11 1.500c.700 5.300 2.700 7.800 8.500 9-5.800 1.200-7.800 3.700-8.500 9-.700-5.300-2.700-7.800-8.500-9 5.800-1.200 7.800-3.700 8.500-9ZM19 14c.400 2.500 1.200 3.500 3.500 4-2.300.500-3.100 1.500-3.500 4-.400-2.500-1.200-3.500-3.500-4 2.300-.500 3.100-1.500 3.500-4Z"/>',
  welle: '<path d="M2 14.500C5 14.500 5.500 5 13.500 5c4 0 6.500 2.500 6.500 5.500 0 2.500-2 4-4 4-1.700 0-3-1.200-3-2.700 0-1 .7-1.800 1.600-1.900-2.600-1.600-5.100 1.100-5.100 3.600 0 3 2.800 4.500 5.500 4.500 3 0 5.500-1.500 7-3.500v6.500H2Z"/>',
  wirbel: '<path d="M12.500 2c6 0 9.500 4 9.500 9 0 5.500-4.500 9.500-10 9.500-5 0-8.500-3.300-8.500-7.500 0-3.800 3-6.500 6.800-6.500 3.200 0 5.500 2 5.500 4.800 0 2.300-1.700 4-4 4-1.900 0-3.200-1.200-3.200-2.800h2.200c0 .6.500 1 1.200 1 1 0 1.700-.9 1.700-2 0-1.700-1.500-2.900-3.500-2.900-2.600 0-4.500 1.900-4.500 4.500 0 3 2.700 5.200 6.400 5.200 4.200 0 7.700-3 7.700-7.200C19.800 7 17 4.200 12.500 4.200 9 4.200 6 5.500 4 8L2.300 6.500C4.800 3.500 8.300 2 12.500 2Z"/>',
  blitz: '<path d="M14.500 1.500 4.500 13.500h6L8 22.500 19.500 9.500h-6.500Z"/>',
  gewitter: '<path d="M7 13.500a5 5 0 0 1-.500-10A6 6 0 0 1 17.500 5a4.300 4.300 0 0 1 .500 8.500h-2l1.500-3H13l-2.500 3Z"/><path d="M13.500 11.500 8 18.500h3.500l-1.300 4L17 15h-3.700Z"/>',
  frost: '<path d="M11 1.500h2v5l2.800-1.700 1 1.700L13 8.900v1.400l1.200-.7.300-4.300 2 .1-.2 3.200 4.300-2.500 1 1.700-4.300 2.500 2.800 1.500-.9 1.800-3.900-2-1.200.7 1.200.7 3.900-2 .9 1.800-2.800 1.500 4.300 2.500-1 1.700-4.300-2.500.2 3.200-2 .1-.3-4.300-1.200-.7v1.400l3.800 2.400-1 1.700L13 17.500v5h-2v-5l-2.800 1.700-1-1.700L11 15.100v-1.400l-1.200.7-.3 4.300-2-.1.200-3.200-4.300 2.500-1-1.700 4.300-2.500-2.800-1.500.9-1.800 3.900 2 1.200-.7-1.200-.7-3.900 2-.9-1.800 2.800-1.500-4.300-2.500 1-1.700 4.300 2.500-.2-3.200 2-.1.300 4.300 1.200.7V8.900L7.200 6.500l1-1.700L11 6.500Z"/>',
  sonne: '<circle cx="12" cy="12" r="5"/><path d="m12 .800 1.700 4.400h-3.400Zm0 22.400-1.700-4.400h3.400ZM.800 12l4.400-1.700v3.400Zm22.400 0-4.400 1.700v-3.400ZM4.100 4.100l4.300 1.900L6 8.400Zm15.800 15.800-4.300-1.900 2.400-2.400ZM4.100 19.900 6 15.600 8.400 18ZM19.900 4.100 18 8.400 15.600 6Z"/>',
  mond: '<path d="M15.500 2A10.300 10.300 0 1 0 22 16.500 9 9 0 0 1 15.500 2Z"/><path d="m18.500 5.500.700 1.900 2 .100-1.600 1.300.500 2-1.600-1.100-1.700 1.100.600-2-1.600-1.300h2Z"/>',
  komet: '<path d="M22 2 12.500 8.300A6.800 6.800 0 1 0 15.700 11.500Zm-9.500 0L8 6.500c1-.300 2-.400 3-.300ZM22 11.500l-4.200 1.500c.100 1 0 2-.300 3Z"/><circle cx="9.300" cy="14.700" r="3" fill="#000" fill-opacity=".4"/>',
  berg: '<path d="m8.500 4 5 8.500L16 9l7 12H1Z"/><path d="m8.500 4 2.800 4.800-1.600 1.300-1.500-1.300-1.800 1.500-.900-.800Z" fill="#fff" fill-opacity=".4"/>',
  schwertkreuz: '<path d="M12 1 14.300 5v5h5v2.500h-5V21L12 23l-2.300-2v-8.500h-5V10h5V5Z"/>',
  wappenkreuz: '<path d="M12 2c2.700 1.800 5.500 2.700 8.500 2.800-.100 8-2.600 13.700-8.500 17.200C6.100 18.500 3.600 12.800 3.500 4.800 6.500 4.700 9.300 3.800 12 2Z"/><path d="M10.700 7h2.600v3.200h3.200v2.600h-3.200v4.700h-2.600v-4.700H7.500v-2.600h3.200Z" fill="#000" fill-opacity=".5"/>',
  pfeil: '<path d="M21.500 2.500 20 11l-2.700-2.700-9.600 9.600.300 2.600L5.500 23l-.7-3.300L1.500 19 4 16.500l2.600.3 9.600-9.600L13.500 4Z"/>',
  strahlen: '<path d="m12 1 1.800 6.200L19 3.500l-2.800 5.700 6.300.800-5.700 2.800 5 4.200-6.500-.8.700 6.500-4-5.200-4 5.200.7-6.500-6.500.8 5-4.200L1.500 10l6.300-.8L5 3.500l5.200 3.700Z"/><circle cx="12" cy="11.700" r="2.300" fill="#000" fill-opacity=".35"/>',
  bluete: '<path d="M12 2c2 2.500 2 5 .5 7.500C15 7 17.500 6.200 20.500 7.300 19.500 10.300 17.300 11.700 14.300 11.500c3 .9 4.700 2.800 4.800 6-3.100.3-5.300-1-6.300-3.800.5 2.900-.2 5.300-2.800 7.300-1.900-2.400-2-4.900-.5-7.500-2.300 2-4.800 2.500-7.700 1.200 1-3 3.200-4.400 6.200-4.200-3-.900-4.700-2.800-4.800-6 3.100-.300 5.300 1 6.300 3.800C9 6 9.600 3.900 12 2Z"/>',
  herz: '<path d="M12 21.500C4 15.500 1.500 11.800 1.500 7.800 1.500 4.600 4 2.500 6.800 2.500c2.200 0 4 1.100 5.200 3 1.200-1.900 3-3 5.200-3 2.800 0 5.300 2.100 5.300 5.300 0 4-2.500 7.700-10.500 13.700Z"/>',
  urne: '<path d="M8 2h8v2.500l-1 1.200c3 1 4.500 3.300 4.500 6 0 3.500-2.300 5.800-4.500 7.800V22H9v-2.500c-2.200-2-4.500-4.300-4.500-7.800 0-2.700 1.500-5 4.500-6L8 4.500Z"/><path d="M5 12h14" stroke="#000" stroke-opacity=".4" stroke-width="1.300"/>',
  fernrohr: '<path d="m2 13.500 11.500-6 2.800 5.300-11.500 6Zm12.800-7.200 5-2.600 3.200 6-5 2.700Z"/><path d="m10 16.500 1.500-.8L14.500 22h-2Zm.700-.500L8.500 22h-2l2.200-5Z"/>',
  festung: '<path d="M2 6V2.500h2.500V4H7V2.500h2.500V4h5V2.500H17V4h2.500V2.500H22V6l-1.500 2v14h-6v-5.500a2.500 2.500 0 0 0-5 0V22h-6V8Z"/>',
  beutel: '<path d="M8 2h8l-1.800 4.500C18 8.500 21 12.500 21 16.500 21 20 18 22 12 22s-9-2-9-5.500c0-4 3-8 6.800-10Z"/><path d="M8.500 7h7" stroke="#000" stroke-opacity=".5" stroke-width="1.500"/><circle cx="12" cy="15" r="3.200" fill="#000" fill-opacity=".35"/>',
  rolle: '<path d="M6 2.500h13.500A2.500 2.500 0 0 1 22 5v2.500h-4V19a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 2 19v-2.500h2V5a2.500 2.500 0 0 1 2-2.500Z"/><path d="M7 7.500h8M7 10.500h8M7 13.500h6" stroke="#000" stroke-opacity=".45" stroke-width="1.300" fill="none"/>',
  handschlag: '<path d="M1 7.500 6 5l6 1.800L18 5l5 2.500v8l-3 .8-6 4.700c-1.200.8-2.600.5-3.500-.500L3.500 15 1 14.500Z"/><path d="m12 6.800-3.500 4c1.500 1.200 3.200.9 4.500-.800l6 5.500" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="1.300"/>',
  tempel: '<path d="M12 1.500 22.500 7v2.500h-21V7ZM3.500 11h3v7.500h-3Zm7 0h3v7.500h-3Zm7 0h3v7.500h-3ZM1.500 20h21v2.500h-21Z"/>',
  wolke: '<path d="M6.500 18a5 5 0 0 1-.500-10A6.500 6.500 0 0 1 18 9a4.600 4.600 0 0 1 .5 9Z"/>',
  nebel: '<path d="M4 6.500h13v2H4Zm3 4.500h14v2H7Zm-4 4.500h13v2H3Zm6-13h9v2H9Zm0 17.500h11v2H9Z"/>',
  regen: '<path d="M6.500 13a4.700 4.700 0 0 1-.500-9.400A6 6 0 0 1 17.500 4.500a4.300 4.300 0 0 1 .5 8.500Z"/><path d="m8 15-1.500 5M12.500 15 11 21M17 15l-1.500 5" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" fill="none"/>',
  horn: '<path d="M22 3v12c-3-2.500-6-3.500-9-3.500-1.500 2.500-1.500 5 .5 7L10 21c-4-2-5.500-5.500-4.800-9.700L2 10.500V7.500l5-.5c6 0 11-1 15-4Z"/>',
  schwinge: '<path d="M1.500 5c5 .5 8.500 3 10.500 7 2-4 5.500-6.500 10.500-7-.5 6-3.500 10-8.500 11.500l-2 3.500-2-3.500C5 15 2 11 1.500 5Z"/>',
  hacke: '<path d="M3 7.500C8 2.500 16 2.500 21 7.500l-1.500 1C17 7 15 6.300 13.500 6.200V22h-3V6.200C9 6.300 7 7 4.500 8.500Z"/>',
  steuerrad: GLYPHS.helm,
  note: '<path d="M9 3.500 20 1.500v14.700a3.600 3 0 1 1-2.200-2.700V6.600L11.200 7.900v10.600A3.600 3 0 1 1 9 15.700Z"/>',
  achtung: '<path d="M12 2 23 21.500H1Zm-1.200 7 .4 6.500h1.600l.4-6.500Zm1.200 8a1.400 1.400 0 1 0 0 2.800 1.400 1.400 0 0 0 0-2.800Z" fill-rule="evenodd"/>',
  pokal: '<path d="M6.500 2h11v2H21c.3 4.300-1.300 7-4.600 7.500-.8 1.800-1.900 2.900-3.200 3.300v3.200H17V21H7v-3h3.800v-3.200c-1.300-.4-2.400-1.500-3.200-3.300C4.300 11 2.700 8.300 3 4h3.500ZM5 5.800c.1 2 .7 3.200 1.900 3.700-.3-1.100-.4-2.300-.4-3.700Zm14 0h-1.500c0 1.400-.1 2.600-.4 3.700 1.200-.5 1.800-1.700 1.900-3.700Z" fill-rule="evenodd"/>',
  raute: '<path d="m12 2 8.500 10L12 22 3.500 12Z"/><path d="m12 6.500 4.700 5.500-4.700 5.500L7.300 12Z" fill="#000" fill-opacity=".35"/>',
  ring: '<path d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm0 3.500a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7Z" fill-rule="evenodd"/>',
  zurueck: '<path d="M21 10.5H8.7l4-4-1.9-2L3.5 12l7.3 7.5 1.9-2-4-4H21Z"/>',
  kreislauf: '<path d="M12 3a9 9 0 0 1 7.8 4.5l1.7-1.5v6.5h-6.5l2.3-2.3A6 6 0 0 0 6.3 10.2L3.5 9A9 9 0 0 1 12 3Zm0 18a9 9 0 0 1-7.8-4.5L2.5 18v-6.5H9l-2.3 2.3a6 6 0 0 0 11 0l2.8 1.2A9 9 0 0 1 12 21Z"/>',
} as const;
export type SignId = keyof typeof D | keyof typeof GLYPHS;

/** Schriftzeichen aus den Daten → gezeichnetes Sinnbild */
const MAP: Record<string, SignId> = {
  '◀': 'zurueck', '▶': 'arrow', '⟳': 'kreislauf', '↻': 'kreislauf', '◉': 'ring', '◌': 'ring', '◍': 'ring', '◎': 'ring', '◐': 'mond', '⬇': 'kiste',
  '⚙': 'stahl', '🪵': 'holz', '🔨': 'hammer', '⚒': 'hammer', '🛠': 'hammer', '🜏': 'schwefel', '◆': 'obsidian', '▪': 'kohle', '🌶': 'pfeffer', '🧶': 'garn', '🧵': 'tuch', '🍵': 'tee', '🍷': 'wein',
  '🎀': 'seide', '⚓': 'anchor', '🗡': 'dolch', '🔪': 'dolch', '💎': 'gem', '💥': 'fass', '📦': 'kiste', '⚕': 'medizin', '🍖': 'fleisch', '🍲': 'schuessel', '⚔': 'swords', '🛡': 'shield', '👁': 'eye',
  '✦': 'funke', '✧': 'funke', '✨': 'funke', '🎩': 'dreispitz', '📿': 'amulett', '🧤': 'handschuh', '🦿': 'schiene', '🥾': 'stiefel', '🥊': 'faust', '✊': 'faust', '✋': 'faust', '🔮': 'kugel', '👕': 'hemd', '🦺': 'brust', '⛓': 'kette',
  '🪖': 'helm', '🧣': 'umhang', '👖': 'hose', '👑': 'crown', '♛': 'crown', '♔': 'crown', '🏆': 'pokal', '🔒': 'lock', '🔥': 'flame', '♨': 'flame', '🌊': 'welle', '♒': 'welle', '🌀': 'wirbel', '🌪': 'wirbel',
  '⚡': 'blitz', '☈': 'gewitter', '⛈': 'gewitter', '❄': 'frost', '☀': 'sonne', '☼': 'sonne', '☾': 'mond', '☽': 'mond', '☄': 'komet', '⛰': 'berg', '✝': 'schwertkreuz', '✟': 'schwertkreuz', '✞': 'schwertkreuz', '⛨': 'wappenkreuz',
  '➹': 'pfeil', '➶': 'pfeil', '➤': 'pfeil', '➵': 'pfeil', '➳': 'pfeil', '✺': 'strahlen', '✹': 'strahlen', '✸': 'strahlen', '✷': 'strahlen', '✶': 'strahlen', '✳': 'strahlen', '❂': 'sonne', '✪': 'star', '★': 'star', '❖': 'raute',
  '❀': 'bluete', '❨': 'mond', '♥': 'herz', '✚': 'medizin', '⚖': 'scales', '⚱': 'urne', '☰': 'book', '🔭': 'fernrohr', '🏰': 'festung', '💰': 'beutel', '📜': 'rolle', '🤝': 'handschlag', '🏛': 'tempel', '⛉': 'shield',
  '🌫': 'nebel', '☁': 'wolke', '⛆': 'regen', '📯': 'horn', '✈': 'schwinge', '⛏': 'hacke', '⛊': 'shield', '☸': 'steuerrad', '⛵': 'ship', '✉': 'letter', '🎲': 'dice', '♪': 'note', '⚠': 'achtung', '⚑': 'flag', '☠': 'skull', '●': 'ring', '✓': 'check', '✕': 'cross',
};
const VS = /[\uFE00-\uFE0F]/g;
export const signId = (icon: string): SignId | null => { const k = icon.replace(VS, ''); return MAP[k] ?? (k in D || k in GLYPHS ? k as SignId : null); };
/** nur der Inhalt eines Sinnbilds (zum Zusammensetzen, `artSigns.ts`) */
export const signBody = (id: SignId): string => (D as Record<string, string>)[id] ?? (GLYPHS as Record<string, string>)[id];
/** Sinnbild als SVG; unbekannte Zeichen erscheinen als Text im selben Kasten (nie leer) */
export function sign(icon: string, cls = ''): string {
  const id = signId(icon);
  const body = id ? (D as Record<string, string>)[id] ?? (GLYPHS as Record<string, string>)[id] : `<text x="12" y="17.500" text-anchor="middle" font-size="16">${icon.replace(/[<&>]/g, '')}</text>`;
  return `<svg class="nt-g${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${body}</svg>`;
}
export const SIGN_CHARS = Object.keys(MAP);

const SIGN_RE = new RegExp(`(${[...SIGN_CHARS].sort((a, b) => b.length - a.length).map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})[\\uFE00-\\uFE0F]?`, 'gu');
/** Fließtext mit Schriftzeichen aus den Daten (Meldungen, Hinweise): Text maskieren, jedes bekannte Zeichen durch seine Zeichnung ersetzen */
const SHIFT = '<svg class="k-sh" viewBox="0 0 12 12" aria-label="Umschalt"><path d="M6 1.2 10.6 6H8.2v4.4H3.8V6H1.4Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
/** Aufschrift einer Tastenkappe: „⇧Q“ bekommt einen gezeichneten Umschalt-Pfeil, „⇧Q/⇧R/⇧T“ wird zu einem Pfeil mit „Q/R/T“ */
export function keyCap(label: string): string {
  const p = label.split('/');
  const s = p.length > 1 && p.every((x) => x.startsWith('⇧')) ? `⇧${p.map((x) => x.slice(1)).join('/')}` : label;
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/⇧/g, SHIFT);
}
export { soft } from './parts';
/** Zahl und Einheit bleiben in einer Zeile („4,0 sm“) */
export const keepUnits = (text: string): string => text.replace(/(\d) (?=(?:km|sm|m|s|kn|%|Gold|EP|Mann|Stück|Min\.|Std\.)(?![\wäöüß]))/g, '$1\u00a0');

export function signText(text: string): string {
  const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return safe.replace(SIGN_RE, (_m, c: string) => sign(c, 'inl'));
}
