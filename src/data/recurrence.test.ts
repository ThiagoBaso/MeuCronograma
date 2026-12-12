import { isDateKey, occurrenceDates, occursOn, taskStatus } from './recurrence';
import type { RecurrenceRule } from '@/types/domain';

const rule: RecurrenceRule = {
  frequency: 'daily', weekdays: [], startDate: '2026-12-09', endDate: null,
  anchorDate: '2026-12-09', missedPolicy: 'carry',
};

it('generates daily and selected weekdays with inclusive start/end dates', () => {
  expect(occurrenceDates({ ...rule, endDate: '2026-12-11' }, '2026-12-30')).toEqual(['2026-12-09', '2026-12-10', '2026-12-11']);
  expect(occurrenceDates({ ...rule, frequency: 'weekly', weekdays: [1, 3, 5] }, '2026-12-14'))
    .toEqual(['2026-12-09', '2026-12-11', '2026-12-14']);
});

it('clamps monthly dates while preserving the original anchor through February', () => {
  const monthly = { ...rule, frequency: 'monthly' as const, startDate: '2027-01-31', anchorDate: '2027-01-31' };
  expect(occurrenceDates(monthly, '2027-04-30')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  expect(occursOn({ ...monthly, startDate: '2027-02-28' }, '2027-03-31')).toBe(true);
  expect(occursOn({ ...monthly, startDate: '2028-02-01' }, '2028-02-29')).toBe(true);
});

it('rejects invalid dates, empty weekly selection and end dates before start', () => {
  expect(isDateKey('2027-02-29')).toBe(false);
  expect(isDateKey('2028-02-29')).toBe(true);
  expect(() => occurrenceDates({ ...rule, endDate: '2026-12-08' }, '2026-12-30')).toThrow('data');
  expect(() => occurrenceDates({ ...rule, frequency: 'weekly' }, '2026-12-30')).toThrow('dia da semana');
});

it('closes after the scheduled day, keeps carry tasks pending and accepts a late completion', () => {
  const task = { completed: false, dueDate: '2026-12-09', missedPolicy: 'close' };
  expect(taskStatus(task, '2026-12-09')).toBe('pending');
  expect(taskStatus(task, '2026-12-10')).toBe('missed');
  expect(taskStatus({ ...task, missedPolicy: 'carry' }, '2026-12-10')).toBe('pending');
  expect(taskStatus({ ...task, completed: true }, '2026-12-10')).toBe('completed');
});
