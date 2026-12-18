import { reminderDate, type ReminderOffset } from './reminderTime';

/** Uma ocorrência já resolvida pelas regras de recorrência e suas exceções. */
export type ReminderOccurrence = {
  id: string;
  title: string;
  dueDate: string | null;
  dueTime: string | null;
  offset: ReminderOffset;
  completed: boolean;
  deleted: boolean;
};
export type PlannedReminder = { id: string; title: string; at: number };

/** Não agenda lembretes passados e não reapresenta ocorrências concluídas ou removidas. */
export function planReminders(occurrences: ReminderOccurrence[], now: Date): PlannedReminder[] {
  if (!Number.isFinite(now.getTime())) throw new Error('Não foi possível verificar o horário atual.');
  const ids = new Set<string>();
  const result: PlannedReminder[] = [];
  for (const occurrence of occurrences) {
    if (!occurrence.id || ids.has(occurrence.id)) throw new Error('Há ocorrências duplicadas no planejamento dos lembretes.');
    ids.add(occurrence.id);
    if (occurrence.completed || occurrence.deleted || occurrence.offset === null) continue;
    // Um horário pode deixar de existir após mudança de fuso ou horário de verão;
    // essa ocorrência não deve impedir o agendamento das demais.
    let at: Date | null;
    try { at = reminderDate(occurrence.dueDate, occurrence.dueTime, occurrence.offset); }
    catch { continue; }
    if (at && at.getTime() > now.getTime()) result.push({ id: occurrence.id, title: occurrence.title, at: at.getTime() });
  }
  return result.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

export type ReminderChanges = { cancel: string[]; schedule: PlannedReminder[] };

/** Reconcilia apenas IDs que o aplicativo reconhece como seus. */
export function diffReminders(current: PlannedReminder[], desired: PlannedReminder[]): ReminderChanges {
  const present = new Map(current.map((item) => [item.id, item]));
  const target = new Map(desired.map((item) => [item.id, item]));
  if (present.size !== current.length || target.size !== desired.length) throw new Error('Há lembretes duplicados para a mesma ocorrência.');
  const changed = (a: PlannedReminder, b: PlannedReminder) => a.title !== b.title || a.at !== b.at;
  return {
    cancel: current.filter((item) => !target.has(item.id) || changed(item, target.get(item.id)!)).map((item) => item.id),
    schedule: desired.filter((item) => !present.has(item.id) || changed(item, present.get(item.id)!)),
  };
}
