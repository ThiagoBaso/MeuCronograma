import { isDateKey } from './recurrence';

/** Antecedência em minutos; null representa lembrete desativado. */
export type ReminderOffset = 0 | 5 | 10 | 15 | 30 | 60 | null;
export const REMINDER_OFFSETS: readonly ReminderOffset[] = [null, 0, 5, 10, 15, 30, 60];

/** Calcula em tempo local e rejeita horários inexistentes em transições de fuso. */
export function reminderDate(date: string | null, time: string | null, offset: ReminderOffset): Date | null {
  if (offset === null) return null;
  if (!REMINDER_OFFSETS.includes(offset) || !date || !isDateKey(date) || !time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error('Escolha uma data e um horário válidos para o lembrete.');
  }
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const due = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (due.getFullYear() !== year || due.getMonth() !== month - 1 || due.getDate() !== day || due.getHours() !== hour || due.getMinutes() !== minute) {
    throw new Error('Este horário não existe no fuso horário atual. Escolha outro horário.');
  }
  return new Date(due.getTime() - offset * 60_000);
}
