export type ConflictWinner = 'local' | 'remote';

/** The remote copy wins ties; otherwise the later edit timestamp wins. */
export function chooseConflictWinner(localUpdatedAt: string, remoteUpdatedAt: string): ConflictWinner {
  return Date.parse(localUpdatedAt) > Date.parse(remoteUpdatedAt) ? 'local' : 'remote';
}
