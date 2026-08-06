export interface Task {
  id: string;
  titulo: string;
  descricao: string;
  materiaId: string;
  dataEntrega: string;
  prioridade?: "Baixa" | "Média" | "Alta";
  tipo?: "Trabalho" | "Exercício" | "Prova" | "Leitura" | "Projeto";
  concluida: boolean;
}