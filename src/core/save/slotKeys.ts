// Schlüssel der Spielstände im Browser-Speicher – eine Stelle für Spiel (saveManager.ts), Datenbank und Sicherungen (src/db).
export const SLOT_COUNT = 3;
export const SLOTS: readonly number[] = Array.from({ length: SLOT_COUNT }, (_, i) => i + 1);

export const slotKey = (slot: number) => `sturmkrone2-slot-${slot}`;
export const backupKey = (slot: number) => `sturmkrone2-slot-${slot}-backup`;
/** 6.0: Vermerk „bewusst gelöscht bis Revision n“ – sonst brächte die Datenbank einen gelöschten Stand beim nächsten Start zurück */
export const goneKey = (slot: number) => `sturmkrone2-slot-${slot}-geloescht`;
