import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import * as Notifications from 'expo-notifications';
import { occursOn, shiftDateKey } from '@/data/recurrence';
import { ruleFromSeries, type SeriesRow } from '@/data/recurringTasks';
import { localDateKey } from '@/data/time';
import { planReminders, type ReminderOccurrence } from '@/data/reminderPlan';
import type { TaskRow } from '@/data/taskStorage';

const MARKER = 'meucronograma.task-reminder.v1';
const CHANNEL = 'lembretes-atividades';
let requestingPermission = false;
const promptedOwners = new Set<string>();

if (Platform.OS !== 'web') Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function requestReminderPermission(ownerId?: string): Promise<'granted' | 'approximate' | 'denied'> {
  if (Platform.OS === 'web') return 'granted';
  if (ownerId) promptedOwners.add(ownerId);
  requestingPermission = true;
  try {
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Lembretes de atividades', importance: Notifications.AndroidImportance.HIGH,
    });
    const current = await Notifications.getPermissionsAsync();
    const granted = (current.granted && current.status === 'granted') ||
      (current.canAskAgain && (await Notifications.requestPermissionsAsync()).status === 'granted');
    if (!granted) return 'denied';
    if (Platform.OS === 'android' && !(await Notifications.getExactAlarmPermissionsAsync()).granted) return 'approximate';
    return 'granted';
  } finally { requestingPermission = false; }
}

export async function requestExactReminderPermission(): Promise<void> {
  if (Platform.OS === 'android') await Notifications.requestExactAlarmPermissionsAsync();
}

export async function remindersNeedPermission(db: SQLiteDatabase, ownerId: string): Promise<boolean> {
  if (Platform.OS === 'web' || requestingPermission || promptedOwners.has(ownerId)) return false;
  const permission = await Notifications.getPermissionsAsync();
  if (permission.granted && permission.status === 'granted') return false;
  const row = await db.getFirstAsync<{ count: number }>(
    `SELECT (SELECT COUNT(*) FROM tasks WHERE owner_id=? AND reminder_minutes IS NOT NULL AND due_date>=? AND completed=0 AND deleted_at IS NULL)
          + (SELECT COUNT(*) FROM task_series WHERE owner_id=? AND reminder_minutes IS NOT NULL AND (end_date IS NULL OR end_date>=?) AND deleted_at IS NULL) AS count`, ownerId, localDateKey(), ownerId, localDateKey(),
  );
  return (row?.count ?? 0) > 0;
}

/** Calcula os próximos avisos sem criar milhares de atividades no banco. */
export async function reminderOccurrences(db: SQLiteDatabase, ownerId: string, now = new Date()): Promise<ReminderOccurrence[]> {
  const [tasks, series, subjects] = await Promise.all([
    db.getAllAsync<TaskRow>('SELECT * FROM tasks WHERE owner_id=?', ownerId),
    db.getAllAsync<SeriesRow>('SELECT * FROM task_series WHERE owner_id=? AND deleted_at IS NULL', ownerId),
    db.getAllAsync<{ id: string; archived_at: string | null; deleted_at: string | null }>('SELECT id,archived_at,deleted_at FROM subjects WHERE owner_id=?', ownerId),
  ]);
  const hidden = new Set(subjects.filter((s) => s.archived_at || s.deleted_at).map((s) => s.id));
  const exceptions = new Map(tasks.filter((t) => t.recurrence_root_id && t.occurrence_date)
    .map((t) => [`${t.recurrence_root_id}:${t.occurrence_date}`, t]));
  const result: ReminderOccurrence[] = [];
  for (const t of tasks) {
    if (t.series_id && !t.is_override) continue;
    if (t.subject_id && hidden.has(t.subject_id)) continue;
    result.push({ id: `task:${t.id}`, title: t.title, dueDate: t.due_date, dueTime: t.due_time,
      offset: t.reminder_minutes, completed: Boolean(t.completed), deleted: Boolean(t.deleted_at) });
  }
  const today = localDateKey(now);
  for (const s of series) {
    if (s.reminder_minutes === null || !s.due_time || (s.subject_id && hidden.has(s.subject_id))) continue;
    const rule = ruleFromSeries(s);
    const first = s.start_date > today ? s.start_date : today;
    const last = shiftDateKey(first, 366);
    for (let date = first; date <= last && (!s.end_date || date <= s.end_date); date = shiftDateKey(date, 1)) {
      if (!occursOn(rule, date)) continue;
      const existing = exceptions.get(`${s.root_id}:${date}`);
      if (existing && (existing.is_override || existing.completed || existing.deleted_at)) continue;
      result.push({ id: `series:${s.root_id}:${date}`, title: s.title, dueDate: date, dueTime: s.due_time,
        offset: s.reminder_minutes, completed: false, deleted: false });
    }
  }
  return result;
}

let running: Promise<void> = Promise.resolve();
/** Serializa reconciliações para impedir que uma atualização antiga vença uma nova. */
export function reconcileReminders(db: SQLiteDatabase, ownerId: string): Promise<void> {
  running = running.catch(() => undefined).then(() => reconcile(db, ownerId));
  return running;
}

async function reconcile(db: SQLiteDatabase, ownerId: string): Promise<void> {
  if (Platform.OS === 'web' || !ownerId) return;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const ours = scheduled.filter((item) => item.content.data?.marker === MARKER);
  const permission = await Notifications.getPermissionsAsync();
  const enabled = permission.granted && permission.status === 'granted';
  const exact = enabled && Platform.OS === 'android' ? (await Notifications.getExactAlarmPermissionsAsync()).granted : true;
  if (enabled && Platform.OS === 'android') await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Lembretes de atividades', importance: Notifications.AndroidImportance.HIGH,
  });
  const candidates = enabled ? planReminders(await reminderOccurrences(db, ownerId), new Date()) : [];
  // iOS limita os avisos pendentes; Android também recebe um limite prudente.
  const desired = candidates.slice(0, Platform.OS === 'ios' ? 60 : 400);
  const target = new Map(desired.map((item) => [item.id, item]));
  const valid = new Set<string>();
  for (const item of ours) {
    const data = item.content.data;
    const id = typeof data?.occurrence === 'string' ? data.occurrence : '';
    const next = target.get(id);
    if (data?.owner === ownerId && next && data?.at === next.at && data?.exact === exact && item.content.title === next.title && !valid.has(id)) valid.add(id);
    else await Notifications.cancelScheduledNotificationAsync(item.identifier);
  }
  for (const item of desired) {
    if (valid.has(item.id)) continue;
    await Notifications.scheduleNotificationAsync({
      content: { title: item.title, body: 'Você tem uma atividade programada.', sound: 'default',
        data: { marker: MARKER, owner: ownerId, occurrence: item.id, at: item.at, exact } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(item.at), channelId: CHANNEL },
    });
  }
}
