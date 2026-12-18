import { reminderDate } from './reminderTime';

it('calculates the configured advance in local time, including the previous day', () => {
  const atTime = reminderDate('2026-12-20', '00:15', 0)!;
  const ahead = reminderDate('2026-12-20', '00:15', 30)!;
  expect(atTime.getDate()).toBe(20);
  expect(ahead.getDate()).toBe(19);
  expect(atTime.getTime() - ahead.getTime()).toBe(30 * 60_000);
});
it('leaves disabled reminders unscheduled and rejects invalid date or time', () => {
  expect(reminderDate(null, null, null)).toBeNull();
  expect(() => reminderDate(null, '09:00', 5)).toThrow('data');
  expect(() => reminderDate('2026-02-30', '09:00', 5)).toThrow('data');
  expect(() => reminderDate('2026-12-20', '25:00', 5)).toThrow('horário');
});
