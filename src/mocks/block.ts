// src/mocks/blocks.ts

import { Block } from "../types/block";

export const mockBlocks: Block[] = [
  {
    id: "1",
    type: "heading1",
    content: "Projeto Notion Clone",
  },
  {
    id: "2",
    type: "text",
    content:
      "Esse é um editor baseado em blocos desenvolvido em React Native.",
  },
  {
    id: "3",
    type: "heading2",
    content: "Objetivos",
  },
//   {
//     id: "4",
//     type: "todo",
//     content: "Criar renderização dos blocos",
//     checked: true,
//   },
//   {
//     id: "5",
//     type: "todo",
//     content: "Adicionar criação de novos blocos",
//     checked: false,
//   },
//   {
//     id: "6",
//     type: "quote",
//     content:
//       "A simplicidade é o último grau de sofisticação.",
//   },
//   {
//     id: "7",
//     type: "code",
//     language: "typescript",
//     content: `const hello = () => {
//   console.log("Olá mundo");
// };`,
//   },
//   {
//     id: "8",
//     type: "divider",
//     content: "",
//   },
  {
    id: "9",
    type: "text",
    content:
      "Lorem Ipsum is simply dummy text of the printing and typesetting industry. Lorem Ipsum ha.",
  },
];