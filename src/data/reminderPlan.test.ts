import { diffReminders, planReminders, type ReminderOccurrence } from './reminderPlan';

it('plans pending future occurrences and ignores disabled, finished, cancelled and elapsed ones', () => {
  const base: ReminderOccurrence = { id: 'first', title: 'Revisão', dueDate: '2026-12-20', dueTime: '10:00', offset: 15, completed: false, deleted: false };
  const result = planReminders([base, { ...base, id: 'done', completed: true }, { ...base, id: 'deleted', deleted: true },
    { ...base, id: 'off', offset: null }, { ...base, id: 'past', dueDate: '2026-12-18' }], new Date(2026, 11, 19, 12));
  expect(result).toEqual([{ id: 'first', title: 'Revisão', at: new Date(2026, 11, 20, 9, 45).getTime() }]);
});
it('cancels changed and removed reminders, and schedules replacements without touching unchanged ones', () => {
  const original = [{ id: 'kept', title: 'A', at: 10 }, { id: 'changed', title: 'B', at: 20 }, { id: 'removed', title: 'C', at: 30 }];
  const desired = [{ id: 'kept', title: 'A', at: 10 }, { id: 'changed', title: 'B', at: 25 }, { id: 'new', title: 'D', at: 40 }];
  expect(diffReminders(original, desired)).toEqual({ cancel: ['changed', 'removed'], schedule: [desired[1], desired[2]] });
  expect(() => diffReminders(original, [desired[0], desired[0]])).toThrow('duplicados');
});
