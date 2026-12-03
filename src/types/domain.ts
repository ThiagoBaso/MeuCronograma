export const SUBJECT_COLORS = [
  { id: 'red', value: '#B00020' },
  { id: 'blue', value: '#1A4B8C' },
  { id: 'purple', value: '#551ABA' },
  { id: 'yellow', value: '#D7D700' },
  { id: 'green', value: '#14A866' },
  { id: 'orange', value: '#D4670E' },
] as const;

export type ColorId = (typeof SUBJECT_COLORS)[number]['id'];

export interface Subject {
  id: string;
  name: string;
  teacher: string | null;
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
  subjectId: string;
  title: string;
  description: string;
  dueDate: string;
  colorId: ColorId;
  completed: boolean;
  updatedAt: string;
}

export interface SubjectWithSchedule extends Subject {
  schedule: ScheduleSlot[];
}

export interface TaskWithSubject extends StudyTask {
  subjectName: string;
  subjectColorId: ColorId;
}
