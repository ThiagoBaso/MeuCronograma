// utils/getAulasDoDia.ts
import { Horario, Materia } from '../types/types';

export interface AulaDoDia {
  horarioId: string;
  materiaId: string;
  materiaNome: string;
  prof?: string
  cor?: string;
  horaInicio: string;
  horaFim: string;
  sala?: string;
}

export function getAulasDoDia(
  data: Date,
  horarios: Horario[],
  materias: Materia[]
): AulaDoDia[] {
  const diaSemana = data.getDay();

  return horarios
    .filter((h) => h.diaSemana === diaSemana)
    .map((h) => {
      const materia = materias.find((m) => m.id === h.materiaId);
      return {
        horarioId: h.id,
        materiaId: h.materiaId,
        materiaNome: materia?.nome ?? 'Matéria desconhecida',
        prof: materia?.professor,
        cor: materia?.cor,
        horaInicio: h.horaInicio,
        horaFim: h.horaFim,
        sala: h.sala,
      };
    })
    .sort((a, b) => a.horaInicio.localeCompare(b.horaInicio));
}