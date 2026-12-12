import type { RecurrenceRule, TaskStatus } from '@/types/domain';
import { localDateKey } from './time';

export function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = dateFromKey(value);
  return !Number.isNaN(date.getTime()) && localDateKey(date) === value;
}

export function dateFromKey(value: string): Date {
  // Local noon avoids UTC date shifts and midnight daylight-saving transitions.
  return new Date(`${value}T12:00:00`);
}

export function shiftDateKey(value: string, days: number): string {
  const date = dateFromKey(value);
  date.setDate(date.getDate() + days);
  return localDateKey(date);
}

export function weekdaysMask(days: number[]): number {
  return days.reduce((mask, day) => mask | (1 << day), 0);
}

export function weekdaysFromMask(mask: number): number[] {
  return [0, 1, 2, 3, 4, 5, 6].filter((day) => (mask & (1 << day)) !== 0);
}

export function validateRecurrence(rule: RecurrenceRule): void {
  if (!isDateKey(rule.startDate) || !isDateKey(rule.anchorDate) ||
      (rule.endDate !== null && (!isDateKey(rule.endDate) || rule.endDate < rule.startDate))) {
    throw new Error('Confira a data inicial e a data final da repetição.');
  }
  if (!['daily', 'weekly', 'monthly'].includes(rule.frequency) || !['carry', 'close'].includes(rule.missedPolicy)) {
    throw new Error('Escolha uma repetição e um tratamento de pendências válidos.');
  }
  if (rule.weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
      (rule.frequency === 'weekly' && rule.weekdays.length === 0)) {
    throw new Error('Escolha ao menos um dia da semana.');
  }
}

export function occursOn(rule: RecurrenceRule, dateKey: string): boolean {
  if (dateKey < rule.startDate || (rule.endDate && dateKey > rule.endDate)) return false;
  if (rule.frequency === 'daily') return true;
  const date = dateFromKey(dateKey);
  if (rule.frequency === 'weekly') return rule.weekdays.includes(date.getDay());
  const anchorDay = dateFromKey(rule.anchorDate).getDate();
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0, 12).getDate();
  return date.getDate() === Math.min(anchorDay, lastDay);
}

export function occurrenceDates(rule: RecurrenceRule, through: string): string[] {
  validateRecurrence(rule);
  if (!isDateKey(through)) throw new Error('Informe uma data válida para consultar a repetição.');
  const last = rule.endDate && rule.endDate < through ? rule.endDate : through;
  const result: string[] = [];
  for (let day = rule.startDate; day <= last; day = shiftDateKey(day, 1)) {
    if (occursOn(rule, day)) result.push(day);
    if (day === last) break;
  }
  return result;
}

export function taskStatus(
  task: { completed: boolean; dueDate: string | null; missedPolicy: string }, today = localDateKey(),
): TaskStatus {
  if (task.completed) return 'completed';
  return task.missedPolicy === 'close' && task.dueDate !== null && task.dueDate < today ? 'missed' : 'pending';
}
