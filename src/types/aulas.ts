// types/index.ts
export interface Materia {
  id: string;
  nome: string;
  professor?: string;
  cor?: string;
}

export interface Horario {
  id: string;
  materiaId: string;
  diaSemana: 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = domingo, 1 = segunda...
  horaInicio: string; // "19:00"
  horaFim: string;    // "21:00"
  sala?: string;
}