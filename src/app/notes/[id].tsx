import TextBlock from '@/components/blocks/TextBlock';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';
import 'react-native-get-random-values';
import { v4 as uuidv4 } from 'uuid';
import { mockBlocks } from '../../mocks/block';
import { Block, BlockType } from '../../types/block';

export default function AulaDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [blocks, setBlocks] = useState(mockBlocks);
  const inputRefs = useRef<Record<string, React.ElementRef<typeof TextInput> | null>>({});
  const pendingFocusId = useRef<string | null>(null);

  const SLASH_COMMANDS: Record<string, BlockType> = {
    '/h1': 'heading1',
    '/h2': 'heading2',
    '/txt': 'text',
    '/todo': 'todo',
    '/quote': 'quote',
    '/code': 'code',
  };

  useEffect(() => {
    if (!pendingFocusId.current) {
      return;
    }

    const nextId = pendingFocusId.current;
    pendingFocusId.current = null;

    requestAnimationFrame(() => {
      inputRefs.current[nextId]?.focus();
    });
  }, [blocks]);

  const updateBlock = (id: string, content: string) => {
    const comandoDetectado = Object.keys(SLASH_COMMANDS).find((cmd) =>
      content.startsWith(cmd + ' ') || content === cmd
    );

    setBlocks((prev) =>
      prev.map((block) => {
        if (block.id !== id) return block;

        if (comandoDetectado) {
          const novoTipo = SLASH_COMMANDS[comandoDetectado];
          const conteudoLimpo = content.slice(comandoDetectado.length).trimStart();
          return { ...block, content: conteudoLimpo, type: novoTipo };
        }

        return { ...block, content };
      })
    );

    if (comandoDetectado == '/code') {
      addBlock(id, "", false)
    }
  };

  const addBlock = (afterId: string, content: string, focus: boolean) => {
    const newBlock: Block = {
      id: uuidv4(),
      type: 'text',
      content: content,
    };

    if (focus) {
      pendingFocusId.current = newBlock.id;
    }

    setBlocks((prev) => {
      const index = prev.findIndex((b) => b.id === afterId);
      const updated = [...prev];
      updated.splice(index + 1, 0, newBlock);
      return updated;
    });
  };

  const removeBlock = (id: string) => {
    const index = blocks.findIndex((b) => b.id === id);

    if (blocks.length === 1) return;

    const previous = blocks[index - 1];

    if (previous) {
      inputRefs.current[previous.id]?.focus();
    }

    setBlocks((prev) => prev.filter((b) => b.id !== id));
  };

  return (
    <View style={styles.container}>
      <FlatList
        style={styles.container}
        data={blocks}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <TextBlock
            ref={(ref) => {
              inputRefs.current[item.id] = ref;
            }}
            block={item}
            onChange={updateBlock}
            addBlock={addBlock}
            removeBlock={removeBlock}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
    //backgroundColor:'red'
  },
  title: {
    fontSize: 20,
    fontWeight: '600'
  },
});
