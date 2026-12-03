import { formatDateDisplay, nextUpdatedAt, parseDateInput } from './time';

describe('data-only date helpers', () => {
  it('parses valid Brazilian dates without converting their day through UTC', () => {
    expect(parseDateInput('29/02/2028')).toBe('2028-02-29');
    expect(formatDateDisplay('2028-02-29')).toBe('29/02/2028');
  });

  it('rejects impossible and malformed dates', () => {
    expect(parseDateInput('31/02/2028')).toBeNull();
    expect(parseDateInput('2028-02-29')).toBeNull();
  });

  it('produces an edit timestamp later than the previous one even if the device clock is unchanged', () => {
    expect(Date.parse(nextUpdatedAt('2026-01-01T12:00:00.000Z')))
      .toBeGreaterThan(Date.parse('2026-01-01T12:00:00.000Z'));
  });
});
