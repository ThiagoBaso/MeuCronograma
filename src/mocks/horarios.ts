// mocks/horarios.ts
import { Horario } from '../types/aulas';

export const HORARIOS_MOCK: Horario[] = [
  // Segunda-feira
  {
    id: 'h1',
    materiaId: '1',
    diaSemana: 1,
    horaInicio: '19:00',
    horaFim: '19:50',
    sala: '101',
  },
  {
    id: 'h2',
    materiaId: '2',
    diaSemana: 1,
    horaInicio: '19:50',
    horaFim: '20:40',
    sala: '101',
  },
  {
    id: 'h3',
    materiaId: '2',
    diaSemana: 1,
    horaInicio: '20:50',
    horaFim: '21:40',
    sala: '101',
  },
  {
    id: 'h4',
    materiaId: '3',
    diaSemana: 1,
    horaInicio: '21:40',
    horaFim: '22:30',
    sala: '101',
  },

  // Terça-feira
  {
    id: 'h5',
    materiaId: '2',
    diaSemana: 2,
    horaInicio: '19:00',
    horaFim: '19:50',
    sala: '203',
  },
  {
    id: 'h6',
    materiaId: '2',
    diaSemana: 2,
    horaInicio: '19:50',
    horaFim: '20:40',
    sala: '203',
  },
  {
    id: 'h7',
    materiaId: '2',
    diaSemana: 2,
    horaInicio: '20:50',
    horaFim: '21:40',
    sala: '203',
  },
  {
    id: 'h8',
    materiaId: '2',
    diaSemana: 2,
    horaInicio: '21:40',
    horaFim: '22:30',
    sala: '203',
  },

  // Quarta-feira
  {
    id: 'h9',
    materiaId: '3',
    diaSemana: 3,
    horaInicio: '19:00',
    horaFim: '19:50',
    sala: '305',
  },
  {
    id: 'h10',
    materiaId: '3',
    diaSemana: 3,
    horaInicio: '19:50',
    horaFim: '20:40',
    sala: '305',
  },
  {
    id: 'h11',
    materiaId: '3',
    diaSemana: 3,
    horaInicio: '20:50',
    horaFim: '21:40',
    sala: '305',
  },
  {
    id: 'h12',
    materiaId: '3',
    diaSemana: 3,
    horaInicio: '21:40',
    horaFim: '22:30',
    sala: '305',
  },

  // Quinta-feira
  {
    id: 'h13',
    materiaId: '4',
    diaSemana: 4,
    horaInicio: '19:00',
    horaFim: '19:50',
    sala: '207',
  },
  {
    id: 'h14',
    materiaId: '4',
    diaSemana: 4,
    horaInicio: '19:50',
    horaFim: '20:40',
    sala: '207',
  },
  {
    id: 'h15',
    materiaId: '4',
    diaSemana: 4,
    horaInicio: '20:50',
    horaFim: '21:40',
    sala: '207',
  },
  {
    id: 'h16',
    materiaId: '4',
    diaSemana: 4,
    horaInicio: '21:40',
    horaFim: '22:30',
    sala: '207',
  },

  // Sexta-feira
  {
    id: 'h17',
    materiaId: '5',
    diaSemana: 5,
    horaInicio: '19:00',
    horaFim: '19:50',
    sala: '112',
  },
  {
    id: 'h18',
    materiaId: '5',
    diaSemana: 5,
    horaInicio: '19:50',
    horaFim: '20:40',
    sala: '112',
  },
  {
    id: 'h19',
    materiaId: '5',
    diaSemana: 5,
    horaInicio: '20:50',
    horaFim: '21:40',
    sala: '112',
  },
  {
    id: 'h20',
    materiaId: '5',
    diaSemana: 5,
    horaInicio: '21:40',
    horaFim: '22:30',
    sala: '112',
  },
];

// // Mica
// export const HORARIOS_MOCK: Horario[] = [
//   {
//     id: 'h1',
//     materiaId: '1', // Tecnologias Digitais de Informação e Comunicação na Educação
//     diaSemana: 1, // Segunda
//     horaInicio: '19:00',
//     horaFim: '22:00',
//     sala: '00',
//   },
//   {
//     id: 'h2',
//     materiaId: '2', // História da Educação II
//     diaSemana: 2, // Terça
//     horaInicio: '19:00',
//     horaFim: '22:00',
//     sala: '00',
//   },
//   {
//     id: 'h3',
//     materiaId: '3', // Sociologia da Educação II
//     diaSemana: 3, // Quarta
//     horaInicio: '19:00',
//     horaFim: '22:00',
//     sala: '00',
//   },
//   {
//     id: 'h4',
//     materiaId: '4', // Filosofia da Educação II
//     diaSemana: 4, // Quinta
//     horaInicio: '19:00',
//     horaFim: '22:00',
//     sala: '00',
//   },
//   {
//     id: 'h5',
//     materiaId: '5', // Psicologia do Desenvolvimento I
//     diaSemana: 5, // Sexta
//     horaInicio: '19:00',
//     horaFim: '22:00',
//     sala: '00',
//   },
// ];


//Lucas
// export const HORARIOS_MOCK: Horario[] = [
//   // Bloco 1: 07h30 - 09h10
//   { id: 'h1', materiaId: '1', diaSemana: 1, horaInicio: '07:30', horaFim: '09:10', sala: '10' }, // Segunda - Gestão de Projetos
//   { id: 'h2', materiaId: '2', diaSemana: 2, horaInicio: '07:30', horaFim: '09:10', sala: '10' }, // Terça - Ética
//   { id: 'h3', materiaId: '3', diaSemana: 3, horaInicio: '07:30', horaFim: '09:10', sala: '' },             // Quarta - Tópicos Esp. Maker
//   { id: 'h4', materiaId: '4', diaSemana: 4, horaInicio: '07:30', horaFim: '09:10', sala: '' },             // Quinta - Gestão e Governança
//   { id: 'h5', materiaId: '5', diaSemana: 5, horaInicio: '07:30', horaFim: '09:10', sala: '' }, // Sexta - Inglês VI

//   // Bloco 2: 09h20 - 11h00
//   { id: 'h6', materiaId: '6', diaSemana: 1, horaInicio: '09:20', horaFim: '11:00', sala: '' },             // Segunda - Empreendedorismo
//   { id: 'h7', materiaId: '4', diaSemana: 2, horaInicio: '09:20', horaFim: '11:00', sala: '10' },  // Terça - Gestão e Governança
//   { id: 'h8', materiaId: '7', diaSemana: 3, horaInicio: '09:20', horaFim: '11:00', sala: '' },             // Quarta - Gestão de Equipes
//   { id: 'h9', materiaId: '3', diaSemana: 4, horaInicio: '09:20', horaFim: '11:00', sala: '' },             // Quinta - Tópicos Esp. Maker

//   // Bloco 3: 11h10 - 12h50
//   { id: 'h10', materiaId: '8', diaSemana: 1, horaInicio: '11:10', horaFim: '12:50', sala: '' },            // Segunda - Eletiva I.A.
//   { id: 'h11', materiaId: '8', diaSemana: 4, horaInicio: '11:10', horaFim: '12:50', sala: '' },            // Quinta - Eletiva I.A.
//   { id: 'h12', materiaId: '1', diaSemana: 5, horaInicio: '11:10', horaFim: '12:50', sala: '' },            // Sexta - Gestão de Projetos
// ];