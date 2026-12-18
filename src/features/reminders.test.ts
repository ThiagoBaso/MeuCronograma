import type { SQLiteDatabase } from 'expo-sqlite';
import { reconcileReminders, reminderOccurrences } from './reminders';
import { planReminders } from '@/data/reminderPlan';
import * as Notifications from 'expo-notifications';

jest.mock('expo-notifications', () => ({ setNotificationHandler: jest.fn(), getPermissionsAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(), cancelScheduledNotificationAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(), setNotificationChannelAsync: jest.fn(), getExactAlarmPermissionsAsync: jest.fn(async () => ({ granted: true })), AndroidImportance: { HIGH: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date' } }));

const series = { id: 'series', root_id: 'root', owner_id: 'owner', subject_id: null,
  title: 'Treino', description: '', color_id: 'blue', due_time: '09:00', reminder_minutes: 15,
  frequency: 'daily', weekdays_mask: 0, start_date: '2026-12-20', end_date: '2026-12-23',
  anchor_date: '2026-12-20', missed_policy: 'carry', updated_at: '2026-12-01', deleted_at: null, sync_version: 1 };
const occurrence = { id: 'override', owner_id: 'owner', subject_id: null, title: 'Treino especial',
  due_date: '2026-12-22', due_time: '10:00', reminder_minutes: 5, completed: 0, deleted_at: null,
  series_id: 'series', recurrence_root_id: 'root', occurrence_date: '2026-12-21', is_override: 1 };

function database(tasks: object[], items: object[] = [series], subjects: object[] = []): SQLiteDatabase {
  return { getAllAsync: jest.fn(async (sql: string) => sql.includes('FROM task_series') ? items : sql.includes('FROM subjects') ? subjects : tasks) } as unknown as SQLiteDatabase;
}

it('respects a changed occurrence, completion and cancellation when planning a recurring task', async () => {
  const tasks = [occurrence,
    { ...occurrence, id: 'completed', occurrence_date: '2026-12-22', is_override: 0, completed: 1 },
    { ...occurrence, id: 'deleted', occurrence_date: '2026-12-23', is_override: 1, deleted_at: '2026-12-01' }];
  const planned = planReminders(await reminderOccurrences(database(tasks), 'owner', new Date(2026, 11, 20)), new Date(2026, 11, 20));
  expect(planned.map((item) => item.id)).toEqual(['series:root:2026-12-20', 'task:override']);
  expect(new Date(planned[1].at).getHours()).toBe(9);
  expect(new Date(planned[1].at).getMinutes()).toBe(55);
});

it('does not plan reminders for an archived discipline', async () => {
  const hiddenSeries = { ...series, subject_id: 'hidden' };
  const hiddenTask = { ...occurrence, subject_id: 'hidden' };
  const rows = await reminderOccurrences(database([hiddenTask], [hiddenSeries], [{ id: 'hidden', archived_at: '2026-12-01', deleted_at: null }]), 'owner', new Date(2026, 11, 20));
  expect(rows).toEqual([]);
});

it('removes a previous owner reminder while preserving unrelated notifications', async () => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 20, 8));
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true, status: 'granted' } as never);
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([
    { identifier: 'foreign-app-use', content: { data: {} } },
    { identifier: 'other-owner', content: { title: 'Privado', data: { marker: 'meucronograma.task-reminder.v1', owner: 'other', occurrence: 'task:x', at: 1 } } },
  ] as never);
  await reconcileReminders(database([]), 'owner');
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('other-owner');
  expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalledWith('foreign-app-use');
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(4);
  jest.useRealTimers();
});

it('does not schedule when Android reports notifications disabled despite a granted runtime permission', async () => {
  jest.clearAllMocks();
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true, status: 'denied' } as never);
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([]);
  await reconcileReminders(database([]), 'owner');
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});

it('reprograms an existing alarm when exact timing becomes available', async () => {
  jest.clearAllMocks();
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 20, 8));
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true, status: 'granted' } as never);
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([{
    identifier: 'old-alarm', content: { title: 'Treino', data: { marker: 'meucronograma.task-reminder.v1',
      owner: 'owner', occurrence: 'series:root:2026-12-20', at: new Date(2026, 11, 20, 8, 45).getTime(), exact: false } },
  }] as never);
  await reconcileReminders(database([]), 'owner');
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('old-alarm');
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
    content: expect.objectContaining({ data: expect.objectContaining({ exact: true }) }),
  }));
  jest.useRealTimers();
});
