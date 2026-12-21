export const SUBJECT_COLORS = [
  { id: 'red', value: '#B00020' },
  { id: 'blue', value: '#1A4B8C' },
  { id: 'purple', value: '#551ABA' },
  { id: 'yellow', value: '#D7D700' },
  { id: 'green', value: '#14A866' },
  { id: 'orange', value: '#D4670E' },
] as const;

export type StandardColorId = (typeof SUBJECT_COLORS)[number]['id'];
export type ColorId = StandardColorId | `#${string}`;

export function isCustomColor(value: unknown): value is `#${string}` {
  return typeof value === 'string' && /^#[0-9A-F]{6}$/i.test(value);
}

export function displayColor(color: ColorId | null | undefined, fallback: string): string {
  return isCustomColor(color) ? color : SUBJECT_COLORS.find((item) => item.id === color)?.value ?? fallback;
}

export function storedColor(color: ColorId, fallback: StandardColorId): [StandardColorId, string | null] {
  if (isCustomColor(color)) return [fallback, color.toUpperCase()];
  const standard = SUBJECT_COLORS.find((item) => item.id === color);
  if (!standard) throw new Error('Escolha uma cor válida.');
  return [standard.id, null];
}
export type SubjectKind = 'academic' | 'everyday';
export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly';
export type MissedPolicy = 'carry' | 'close';
export type TaskStatus = 'pending' | 'completed' | 'missed' | 'cancelled';

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  weekdays: number[];
  startDate: string;
  endDate: string | null;
  anchorDate: string;
  missedPolicy: MissedPolicy;
}

export interface Subject {
  id: string;
  name: string;
  teacher: string | null;
  kind: SubjectKind;
  archivedAt: string | null;
  colorId: ColorId;
  updatedAt: string;
}

export interface ScheduleSlot {
  id: string;
  subjectId: string;
  weekday: number;
  startTime: string;
  endTime: string;
  room: string | null;
  updatedAt: string;
}

export interface StudyTask {
  id: string;
  subjectId: string | null;
  title: string;
  description: string;
  dueDate: string | null;
  dueTime: string | null;
  reminderMinutes: import('@/data/reminderTime').ReminderOffset;
  colorId: ColorId;
  completed: boolean;
  completedAt: string | null;
  seriesId: string | null;
  recurrenceRootId: string | null;
  occurrenceDate: string | null;
  isOverride: boolean;
  missedPolicy: MissedPolicy;
  updatedAt: string;
}

export interface SubjectWithSchedule extends Subject {
  schedule: ScheduleSlot[];
}

export interface TaskWithSubject extends StudyTask {
  subjectName: string;
  subjectColorId: ColorId | null;
  subjectArchivedAt: string | null;
  status: TaskStatus;
  recurrence: RecurrenceRule | null;
}

export interface TaskNote {
  id: string;
  taskId: string;
  text: string;
  createdAt: string;
  updatedAt: string;
}

export interface RoutineTaskNote extends TaskNote {
  taskTitle: string;
  dueDate: string | null;
  occurrenceDate: string | null;
  taskCancelled: boolean;
}

export interface SubjectNote {
  id: string;
  subjectId: string;
  parentNoteId?: string | null;
  favoritedAt?: string | null;
  title: string;
  content: string;
  document?: import('./noteDocument').NoteDocument;
  createdAt: string;
  updatedAt: string;
}
