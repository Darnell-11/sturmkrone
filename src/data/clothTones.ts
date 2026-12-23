// 6.0 – Stofffarben des Grund-Outfits (Schicht 1): benannte Färbungen für Haupt- und Zierfarbe. Rein. Die Figur mischt sie über Uniforms in die
// vorhandenen Texturen (Webung, Nähte, Falten und Abnutzung bleiben), darum sind es Färbungen aus Pflanze, Erde und Rauch – keine Leuchtfarben.
export interface ClothTone { hex: string; label: string }

export const CLOTH_TONES: readonly ClothTone[] = [
  { hex: '#EFE6D2', label: 'Ungebleichtes Leinen' }, { hex: '#C9B48E', label: 'Segeltuch' }, { hex: '#8A8578', label: 'Asche' }, { hex: '#4A4E57', label: 'Schiefer' },
  { hex: '#23242B', label: 'Teerschwarz' }, { hex: '#8E1B26', label: 'Karmesin' }, { hex: '#54161C', label: 'Ochsenblut' }, { hex: '#A8502A', label: 'Rost' },
  { hex: '#C08A2E', label: 'Safran' }, { hex: '#7C4E2A', label: 'Zimtleder' }, { hex: '#4A2F20', label: 'Dunkles Leder' }, { hex: '#5E6B36', label: 'Olive' },
  { hex: '#234A38', label: 'Flaschengrün' }, { hex: '#1F5B63', label: 'Lagune' }, { hex: '#2A4C7A', label: 'Marineblau' }, { hex: '#18233F', label: 'Mitternacht' },
  { hex: '#46275C', label: 'Purpur' }, { hex: '#C9A24A', label: 'Altgold' },
];
