import { chooseConflictWinner } from './syncPolicy';

describe('offline edit conflict policy', () => {
  it('keeps the edit with the later timestamp', () => {
    expect(chooseConflictWinner('2026-01-02T10:00:00.000Z', '2026-01-02T09:00:00.000Z')).toBe('local');
    expect(chooseConflictWinner('2026-01-02T09:00:00.000Z', '2026-01-02T10:00:00.000Z')).toBe('remote');
  });

  it('lets the cloud copy win when the timestamps are equal', () => {
    expect(chooseConflictWinner('2026-01-02T10:00:00.000Z', '2026-01-02T10:00:00.000Z')).toBe('remote');
  });
});
