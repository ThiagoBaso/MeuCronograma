import type { SQLiteDatabase } from 'expo-sqlite';
import { listSubjects, listTasks, saveScheduleSlot, saveSubject, saveTask } from './repositories';

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function daysFromToday(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

export async function loadDemoData(db: SQLiteDatabase, ownerId: string): Promise<void> {
  const [subjects, tasks] = await Promise.all([listSubjects(db, ownerId, 'all'), listTasks(db, ownerId)]);
  const expectedSubjects = [
    { key: 'math', name: 'Matemática', teacher: 'Prof. Carlos', colorId: 'blue' as const },
    { key: 'biology', name: 'Biologia', teacher: 'Profa. Ana', colorId: 'green' as const },
    { key: 'history', name: 'História', teacher: 'Prof. Marcos', colorId: 'orange' as const },
    { key: 'english', name: 'Inglês', teacher: 'Profa. Julia', colorId: 'purple' as const },
  ];
  const expectedTaskTitles = new Set([
    'Lista de exercícios: equações',
    'Revisar célula e organelas',
    'Resumo: Revolução Industrial',
    'Estudar vocabulário da unidade 4',
    'Revisar frações',
  ]);
  const canResumePreviousAttempt = subjects.every((subject) => {
    const expected = expectedSubjects.find((item) => item.name === subject.name);
    return expected?.teacher === subject.teacher && expected.colorId === subject.colorId;
  }) && tasks.every((task) => expectedTaskTitles.has(task.title));
  if ((subjects.length > 0 || tasks.length > 0) && !canResumePreviousAttempt) {
    throw new Error('Os dados de exemplo só podem ser carregados quando a lista está vazia.');
  }

  const today = new Date().getDay();
  const subjectEntries: Array<[string, string]> = [];
  // Each save owns a SQLite transaction; keep these writes sequential on the same connection.
  for (const item of expectedSubjects) {
    const existing = subjects.find((subject) => subject.name === item.name);
    const id = existing?.id ?? await saveSubject(db, ownerId, item);
    subjectEntries.push([item.key, id]);
  }
  const subjectIds = Object.fromEntries(subjectEntries) as Record<(typeof expectedSubjects)[number]['key'], string>;

  const schedule = [
    { subjectId: subjectIds.math, weekday: today, startTime: '08:00', endTime: '09:30', room: 'Sala 12' },
    { subjectId: subjectIds.biology, weekday: today, startTime: '10:00', endTime: '11:30', room: 'Laboratório 2' },
    { subjectId: subjectIds.history, weekday: (today + 1) % 7, startTime: '09:00', endTime: '10:30', room: 'Sala 08' },
    { subjectId: subjectIds.english, weekday: (today + 2) % 7, startTime: '13:30', endTime: '14:30', room: 'Sala 15' },
    { subjectId: subjectIds.math, weekday: (today + 3) % 7, startTime: '08:00', endTime: '09:30', room: 'Sala 12' },
  ];
  const existingSlots = subjects.flatMap((subject) => subject.schedule);
  for (const slot of schedule) {
    const alreadySaved = existingSlots.some((existing) =>
      existing.subjectId === slot.subjectId && existing.weekday === slot.weekday &&
      existing.startTime === slot.startTime && existing.endTime === slot.endTime && existing.room === slot.room,
    );
    if (!alreadySaved) await saveScheduleSlot(db, ownerId, slot);
  }

  const activities = [
    { subjectId: subjectIds.math, title: 'Lista de exercícios: equações', description: 'Resolver os exercícios 1 a 12 do capítulo 3.', dueDate: daysFromToday(0), colorId: 'blue' as const },
    { subjectId: subjectIds.biology, title: 'Revisar célula e organelas', description: 'Ler o resumo e revisar as anotações da aula.', dueDate: daysFromToday(1), colorId: 'green' as const },
    { subjectId: subjectIds.history, title: 'Resumo: Revolução Industrial', description: 'Preparar um resumo de uma página para a próxima aula.', dueDate: daysFromToday(3), colorId: 'orange' as const },
    { subjectId: subjectIds.english, title: 'Estudar vocabulário da unidade 4', description: 'Revisar as palavras novas e completar a atividade do livro.', dueDate: daysFromToday(5), colorId: 'purple' as const },
  ];
  const existingTaskTitles = new Set(tasks.map((task) => task.title));
  for (const task of activities) {
    if (!existingTaskTitles.has(task.title)) await saveTask(db, ownerId, { ...task, completed: false });
  }

  if (!existingTaskTitles.has('Revisar frações')) await saveTask(db, ownerId, {
    subjectId: subjectIds.math,
    title: 'Revisar frações',
    description: 'Atividade de exemplo já concluída.',
    dueDate: daysFromToday(-1),
    colorId: 'yellow',
    completed: true,
  });
}
