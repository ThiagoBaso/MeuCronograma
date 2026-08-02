// src/types/block.ts

export type BlockType =
  | "text"
  | "heading1"
  | "heading2"
  | "todo"
  | "quote"
  | "divider"
  | "code";

export interface Block {
  id: string;
  type: BlockType;
  content: string;
  checked?: boolean;
  language?: string;
}