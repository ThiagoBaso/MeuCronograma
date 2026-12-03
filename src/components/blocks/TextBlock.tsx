import React, { forwardRef, useEffect, useRef } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { Block } from '../../types/block';

type Props = {
    block: Block;
    onChange: (id: string, text: string) => void;
    addBlock: (id: string, content: string, focus:boolean) => void;
    removeBlock: (id: string) => void;
};

function TextBlockInner(
    { block, onChange, addBlock, removeBlock }: Props,
    ref: React.ForwardedRef<React.ElementRef<typeof TextInput>>
) {
    const estiloDoBloco = styles[block.type as keyof typeof styles] || styles.text;

    const contentRef = useRef(block.content);

    useEffect(() => {
        contentRef.current = block.content;
    }, [block.content]);

    return (
        <TextInput
            style={[estiloDoBloco, { borderWidth: 0, borderColor: 'transparent' }]}
            underlineColorAndroid="transparent"
            multiline
            blurOnSubmit={false}
            value={block.content}
            ref={ref}
            onKeyPress={(e) => { //se Backspace em block vazio -> deleta
                if (
                    e.nativeEvent.key === "Backspace" &&
                    block.content === ""
                ) {
                    removeBlock(block.id);
                }
            }}
            onChangeText={(text) => {
                contentRef.current = text;

                if (text === '' && block.content.length > 0) {
                    removeBlock(block.id);
                    return;
                }

                if (text.includes('\n') && block.type != 'code') { // se press enter
                    const index = text.indexOf('\n');

                    if (index !== -1) { // se tem enter 
                        const before = text.slice(0, index);
                        const after = text.slice(index + 1);

                        // muda bloco para oq tem antes do \n
                        onChange(block.id, before);
                        // add new bloco com oque tinha depois do \n
                        addBlock(block.id, after, true);
                        return;
                    }
                }
                onChange(block.id, text);
            }}
        />
    );
}

export default forwardRef<React.ElementRef<typeof TextInput>, Props>(TextBlockInner);

const styles = StyleSheet.create({
    heading1: {
        fontSize: 24,
        fontWeight: '600'
    },
    heading2: {
        fontSize: 18,
        fontWeight: '500'
    },
    text: {
        fontSize: 14,
        fontWeight: '400'
    },
    code: {
        fontSize: 14,
        fontWeight: '400',
        color: 'red',
        backgroundColor:'#dddddd',
        padding: 20,
        borderRadius:5
    },
});
