'use dom';

import { userMessage } from '@/features/userMessage';
import '@blocknote/mantine/style.css';
// Metro's development loader does not always inject nested CSS imports.
import '@blocknote/core/style.css';
import '@blocknote/react/style.css';
import '@blocknote/mantine/blocknoteStyles.css';
import './noteBodyEditor.css';

import { BlockNoteSchema, defaultBlockSpecs } from '@blocknote/core';
import { filterSuggestionItems, insertOrUpdateBlockForSlashMenu, SuggestionMenu } from '@blocknote/core/extensions';
import { pt } from '@blocknote/core/locales';
import { addRowAfter, addColumnAfter, deleteRow, deleteColumn, toggleHeaderRow } from '@tiptap/pm/tables';
import { BlockNoteView, darkDefaultTheme, lightDefaultTheme, type Theme } from '@blocknote/mantine';
import {
  BlockNoteContext, createReactBlockSpec, DragHandleButton, FormattingToolbar, FormattingToolbarController, SideMenu, SideMenuController,
  SuggestionMenuController, useCreateBlockNote, useEditorState, useExtensionState, type SuggestionMenuProps,
} from '@blocknote/react';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { DEFAULT_PALETTE, type Palette } from '@/features/appearance/palette';
import type { DOMProps } from 'expo/dom';
import { isNoteLink, noteBlockText, noteHeadings, noteLink, type NoteBlock, type NoteDocument } from '@/types/noteDocument';
import { noteCopyText } from '@/types/noteCopyText';
import type { NoteLinkTarget } from '@/data/subjectNotes';
import { AttachmentContext, createFileAttachment, createImageAttachment, type AttachmentBridge } from './AttachmentBlock';
import type { AttachmentDescriptor, AttachmentKind } from '@/types/noteAttachments';

const createCallout = createReactBlockSpec(
  { type: 'callout', propSchema: {}, content: 'inline' },
  {
    render: ({ contentRef }) => <div className="mc-note-callout">
      <span aria-hidden="true">!</span><div ref={contentRef} />
    </div>,
  },
);

const { paragraph, heading, bulletListItem, numberedListItem, checkListItem, toggleListItem,
  quote, divider, codeBlock, table } = defaultBlockSpecs;

const schema = BlockNoteSchema.create({
  blockSpecs: { paragraph, heading, bulletListItem, numberedListItem, checkListItem, toggleListItem,
    quote, divider, codeBlock, table, callout: createCallout(), imageAttachment: createImageAttachment(), fileAttachment: createFileAttachment() },
});

type Editor = typeof schema.BlockNoteEditor;
type BlockChoice = {
  title: string;
  glyph: string;
  aliases: string[];
  block: Exclude<typeof schema.PartialBlock, { type?: 'imageAttachment' | 'fileAttachment' }> & { type: NoteBlock['type'] };
};

const choices: BlockChoice[] = [
  { title: 'Texto', glyph: 'Aa', aliases: ['parágrafo', 'text'], block: { type: 'paragraph' } },
  { title: 'Título 1', glyph: 'H1', aliases: ['h1', '#', 'titulo'], block: { type: 'heading', props: { level: 1 } } },
  { title: 'Título 2', glyph: 'H2', aliases: ['h2', '##'], block: { type: 'heading', props: { level: 2 } } },
  { title: 'Título 3', glyph: 'H3', aliases: ['h3', '###'], block: { type: 'heading', props: { level: 3 } } },
  { title: 'Lista com marcadores', glyph: '•≡', aliases: ['lista', 'bullet'], block: { type: 'bulletListItem' } },
  { title: 'Lista numerada', glyph: '1.', aliases: ['lista', 'num'], block: { type: 'numberedListItem' } },
  { title: 'Checklist', glyph: '✓', aliases: ['todo', 'tarefas'], block: { type: 'checkListItem' } },
  { title: 'Seção recolhível', glyph: '▸', aliases: ['secao', 'recolher', 'toggle'], block: { type: 'toggleListItem' } },
  { title: 'Citação', glyph: '“', aliases: ['citacao', 'quote'], block: { type: 'quote' } },
  { title: 'Destaque', glyph: '!', aliases: ['aviso', 'callout'], block: { type: 'callout' } },
  { title: 'Divisória', glyph: '—', aliases: ['divisoria', 'div', 'linha'], block: { type: 'divider' } },
  { title: 'Código', glyph: '</>', aliases: ['codigo', 'code'], block: { type: 'codeBlock' } },
  { title: 'Tabela', glyph: '▦', aliases: ['tabela', 'table', 'grade'], block: { type: 'table', content: {
    type: 'tableContent', headerRows: 1, columnWidths: [150, 150, 150],
    rows: Array.from({ length: 3 }, () => ({ cells: ['', '', ''] })),
  } } },
];

type BlockSuggestion = Pick<BlockChoice, 'title' | 'aliases' | 'glyph'> & { onItemClick: () => void };

function NoteFormattingToolbar() {
  const hasSelectedText = useEditorState({ selector: ({ editor }) => Boolean(editor.getSelectedText()) });
  const suggestionOpen = useExtensionState(SuggestionMenu, { selector: (menu) => Boolean(menu?.show) });
  return hasSelectedText && !suggestionOpen ? <FormattingToolbar /> : null;
}

function NoteDragHandle() {
  return <SideMenu><DragHandleButton /></SideMenu>;
}

function BlockSuggestions({ items, selectedIndex, onItemClick, loadingState }: SuggestionMenuProps<BlockSuggestion>) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const menu = list.current;
    const row = menu?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!menu || !row) return;
    const visible = menu.getBoundingClientRect();
    const selected = row.getBoundingClientRect();
    if (selected.bottom > visible.bottom) menu.scrollTop += selected.bottom - visible.bottom + 4;
    if (selected.top < visible.top) menu.scrollTop -= visible.top - selected.top + 4;
  }, [selectedIndex]);

  return <div className="mc-note-menu mc-note-suggestions">
    <div className="mc-note-menu-heading">Inserir bloco</div>
    <div ref={list} id="bn-suggestion-menu" role="listbox" aria-label="Tipos de bloco" className="mc-note-menu-list">
      {items.map((item, index) => <button key={item.title} type="button" tabIndex={-1}
        id={`bn-suggestion-menu-item-${index}`} role="option" aria-selected={index === selectedIndex}
        onClick={() => onItemClick?.(item)}>
        <span className="mc-note-glyph" aria-hidden="true">{item.glyph}</span>
        {item.title}
      </button>)}
      {items.length === 0 && loadingState === 'loaded' && <div className="mc-note-menu-empty">Nenhum bloco encontrado</div>}
    </div>
  </div>;
}

function duplicateBlock({ id: _id, children, ...block }: NoteBlock): typeof schema.PartialBlock {
  return { ...block, children: children.map(duplicateBlock) };
}

export interface NoteBodyEditorProps {
  palette?: Palette;
  initialDocument: NoteDocument;
  editable: boolean;
  onDocumentChange: (document: NoteDocument) => Promise<void>;
  onOpenLink: (href: string) => Promise<void>;
  title?: string;
  labels?: string[];
  onTitleChange?: (value: string) => Promise<void>;
  onCreateBacklink?: (id: string) => Promise<void>;
  scrollOnWeb?: boolean;
  linkTargets?: NoteLinkTarget[];
  backlinks?: NoteLinkTarget[];
  onPickAttachment?: (kind: AttachmentKind) => Promise<AttachmentDescriptor | null>;
  onResolveAttachment?: AttachmentBridge['onResolveAttachment'];
  onOpenAttachment?: AttachmentBridge['onOpenAttachment'];
  dom?: DOMProps;
  copyRequest?: number;
  onCopyContent?: (content: string, scope: 'selection' | 'note') => Promise<void>;
}

export default function NoteBodyEditor(props: NoteBodyEditorProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const existing = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const viewport = existing ?? document.createElement('meta');
    const original = existing?.content || 'width=device-width, initial-scale=1';
    const adjusted = original.replace(/,?\s*interactive-widget=[^,]*/g, '')
      + ', interactive-widget=resizes-content';
    viewport.name = 'viewport';
    viewport.content = adjusted;
    if (!existing) document.head.appendChild(viewport);
    setMounted(true);
    return () => {
      if (!existing) viewport.remove();
      else if (existing.content === adjusted) existing.content = original;
    };
  }, []);
  return mounted ? <MountedNoteBodyEditor {...props} /> : null;
}

function MountedNoteBodyEditor({ palette = DEFAULT_PALETTE, initialDocument, editable, onDocumentChange, onOpenLink, onTitleChange, title, labels = [], onCreateBacklink, scrollOnWeb, linkTargets = [], backlinks = [],
  onPickAttachment, onResolveAttachment, onOpenAttachment, copyRequest = 0, onCopyContent }: NoteBodyEditorProps) {
  const [openMenu, setOpenMenu] = useState<'actions' | 'convert' | 'links' | 'backlinks' | null>(null);
  const scheme = palette.isDark ? 'dark' : 'light';
  const editorContext = useMemo<{ colorSchemePreference: 'light' | 'dark' }>(() => ({ colorSchemePreference: scheme }), [scheme]);
  const editorTheme = useMemo<Theme>(() => {
    const defaults = palette.isDark ? darkDefaultTheme : lightDefaultTheme;
    return {
      ...defaults,
      textColor: { ...defaults.textColor, primary: palette.text, menu: palette.text, tooltip: palette.text,
        hovered: palette.text, selected: palette.selectedText, muted: palette.muted, placeholder: palette.placeholder },
      backgroundColor: { ...defaults.backgroundColor, editor: palette.background, menu: palette.menu,
        tooltip: palette.raised, hovered: palette.selected, selected: palette.selected, muted: palette.raised },
      border: { color: palette.border, colorStrong: palette.inputBorder },
      focusRing: { color: palette.control },
      accent: { color: palette.secondary },
    };
  }, [palette]);
  const colorStyle = {
    colorScheme: scheme, '--mc-text': palette.text, '--mc-surface': palette.surface, '--mc-raised': palette.raised,
    '--mc-muted': palette.muted, '--mc-background': palette.background, '--mc-selected': palette.selected,
    '--mc-accent': palette.accent, '--mc-link': palette.link, '--mc-border': palette.border,
    '--mc-highlight': palette.noteHighlight, '--mc-quote': palette.noteQuote,
    '--mc-code': palette.noteCode, '--mc-selection': palette.noteSelection,
    '--mc-control': palette.control, '--mc-placeholder': palette.placeholder, '--mc-danger': palette.danger,
  } as CSSProperties;
  const [localTitle, setLocalTitle] = useState(title ?? '');
  const titleInput = useRef<HTMLInputElement>(null);
  useEffect(() => { if (document.activeElement !== titleInput.current) setLocalTitle(title ?? ''); }, [title]);
  const [linkQuery, setLinkQuery] = useState('');
  const [attaching, setAttaching] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const attachmentBridge = useMemo(() => ({ onResolveAttachment, onOpenAttachment, downloadOnWeb: Boolean(scrollOnWeb), editable }),
    [onResolveAttachment, onOpenAttachment, scrollOnWeb, editable]);
  const normalizedQuery = linkQuery.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const matchingLinks = linkTargets.filter((target) =>
    `${target.title} ${target.subjectName}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(normalizedQuery));
  const actionTools = useRef<HTMLDivElement>(null);
  const scrollArea = useRef<HTMLElement>(null);
  useEffect(() => {
    const area = scrollArea.current;
    if (!area) return;
    const updateWritingSpace = () => {
      // Reserve half the visible writing area, plus any portion covered by the
      // keyboard when the browser/WebView keeps its original layout height.
      const viewport = window.visualViewport;
      const height = viewport?.height ?? window.innerHeight;
      let visible = height;
      let covered = Math.max(0, window.innerHeight - height);
      if (scrollOnWeb) {
        const panel = area.getBoundingClientRect();
        const top = viewport?.offsetTop ?? 0;
        const bottom = top + height;
        visible = Math.max(0, Math.min(panel.bottom, bottom) - Math.max(panel.top, top));
        covered = Math.max(0, panel.bottom - bottom);
      }
      area.style.setProperty('--mc-note-writing-space', `${Math.round(visible / 2 + covered)}px`);
    };
    updateWritingSpace();
    const observer = scrollOnWeb ? new ResizeObserver(updateWritingSpace) : null;
    observer?.observe(area);
    window.addEventListener('resize', updateWritingSpace);
    window.visualViewport?.addEventListener('resize', updateWritingSpace);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateWritingSpace);
      window.visualViewport?.removeEventListener('resize', updateWritingSpace);
    };
  }, [scrollOnWeb]);
  const editor = useCreateBlockNote({
    schema,
    tables: { headers: true, splitCells: false, cellBackgroundColor: false, cellTextColor: false },
    initialContent: initialDocument.blocks,
    dictionary: {
      ...pt,
      placeholders: { ...pt.placeholders, default: 'Comece a escrever…', emptyDocument: 'Comece a escrever…' },
    },
    domAttributes: { editor: { 'aria-label': 'Conteúdo da anotação' } },
    links: { isValidLink: isNoteLink },
  });
  const handledCopyRequest = useRef(copyRequest);
  useEffect(() => {
    if (copyRequest === handledCopyRequest.current) return;
    handledCopyRequest.current = copyRequest;
    const selection = window.getSelection();
    const selected = selection && !selection.isCollapsed && editor.domElement?.contains(selection.anchorNode)
      && editor.domElement?.contains(selection.focusNode) ? selection.toString() : '';
    const titleSelection = titleInput.current?.selectionStart !== titleInput.current?.selectionEnd
      && document.activeElement === titleInput.current
      ? localTitle.slice(titleInput.current?.selectionStart ?? 0, titleInput.current?.selectionEnd ?? 0) : '';
    const content = selected || titleSelection || noteCopyText(localTitle, { version: 1, blocks: editor.document });
    const scope = selected || titleSelection ? 'selection' : 'note';
    void onCopyContent?.(content, scope);
  }, [copyRequest, editor, localTitle, onCopyContent]);
  const headings = useEditorState({
    editor,
    selector: () => noteHeadings({ version: 1, blocks: editor.document }),
  });
  const currentTable = useEditorState({ editor, selector: () => {
    const current = editor.getTextCursorPosition().block;
    return current.type === 'table' ? current : null;
  } });

  function jumpToHeading(id: string) {
    const target = editor.domElement?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    if (!target) return;
    // Open containing toggles without changing the document or its saved content.
    let ancestor = target.parentElement;
    while (ancestor && ancestor !== editor.domElement) {
      if (ancestor.classList.contains('bn-toggle-wrapper')) {
        ancestor.querySelector<HTMLButtonElement>(':scope > .bn-toggle-button[aria-expanded="false"]')?.click();
      }
      ancestor = ancestor.parentElement;
    }
    target.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  useEffect(() => {
    if (!openMenu) return;
    function closeMenu(event: PointerEvent) {
      if (event.target instanceof Node && !actionTools.current?.contains(event.target)) setOpenMenu(null);
    }
    document.addEventListener('pointerdown', closeMenu);
    return () => document.removeEventListener('pointerdown', closeMenu);
  }, [openMenu]);

  function insertBlock() {
    setOpenMenu(null);
    editor.focus();
    editor.getExtension(SuggestionMenu)?.openSuggestionMenu('/', { deleteTriggerCharacter: false });
  }

  async function insertAttachment(kind: AttachmentKind, fromSlash = false) {
    if (!onPickAttachment || attaching) return;
    const anchor = editor.getTextCursorPosition().block.id;
    setAttaching(true);
    setAttachmentError(null);
    setOpenMenu(null);
    try {
      const asset = await onPickAttachment(kind);
      if (!asset) return;
      const block: typeof schema.PartialBlock = { type: kind === 'image' ? 'imageAttachment' : 'fileAttachment',
        props: { attachmentId: asset.id, name: asset.name, mimeType: asset.mimeType, size: asset.size } };
      if (fromSlash) insertOrUpdateBlockForSlashMenu(editor, block);
      else {
        const current = editor.getBlock(anchor) ?? editor.getTextCursorPosition().block;
        const inserted = current.type === 'paragraph' && !noteBlockText(current).trim() && current.children.length === 0
          ? editor.updateBlock(current, block) : editor.insertBlocks([block], current, 'after')[0];
        const next = editor.insertBlocks([{ type: 'paragraph' }], inserted, 'after')[0];
        editor.setTextCursorPosition(next, 'start');
      }
      editor.focus();
    } catch (failure) {
      setAttachmentError(userMessage(failure, 'Não foi possível adicionar o arquivo. Tente novamente.'));
    } finally { setAttaching(false); }
  }

  function prepareTableInsertion(block: Pick<NoteBlock, 'id' | 'type'>) {
    if (block.type !== 'table') return;
    if (!editor.getNextBlock(block)) editor.insertBlocks([{ type: 'paragraph' }], block, 'after');
    editor.setTextCursorPosition(block, 'start');
  }

  function changeBlock(choice: BlockChoice) {
    const current = editor.getTextCursorPosition().block;
    if (choice.block.type === 'table') {
      const block = noteBlockText(current).trim()
        ? editor.insertBlocks([choice.block], current, 'after')[0] : editor.updateBlock(current, choice.block);
      prepareTableInsertion(block);
    } else if (choice.block.type === 'divider') {
      if (!noteBlockText(current).trim()) editor.updateBlock(current, choice.block);
      else {
        const [divider] = editor.insertBlocks([choice.block], current, 'after');
        editor.setTextCursorPosition(divider);
      }
    } else if (choice.block.type === 'codeBlock' || current.type === 'table') {
      editor.updateBlock(current, { ...choice.block, content: noteBlockText(current) });
    } else {
      editor.updateBlock(current, choice.block);
    }
  }

  function act(run: (editor: Editor) => void) {
    return () => {
      run(editor);
      setOpenMenu(null);
      editor.focus();
    };
  }

  function handleLink(event: MouseEvent<HTMLElement>) {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest('a[href]');
    if (!link) return;
    const href = link.getAttribute('href') ?? '';
    event.preventDefault();
    event.stopPropagation();
    if (isNoteLink(href)) void onOpenLink(href).catch(() => undefined);
  }

  return (
    <AttachmentContext.Provider value={attachmentBridge}><section ref={scrollArea} style={colorStyle} className={scrollOnWeb ? 'mc-note-editor mc-note-web-scroll' : 'mc-note-editor'}
      onClickCapture={handleLink} onAuxClickCapture={handleLink}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && openMenu) {
          event.stopPropagation();
          setOpenMenu(null);
          editor.focus();
        }
      }}>
      {editable && <div ref={actionTools} className="mc-note-tools" role="toolbar" aria-label="Ferramentas da anotação"
        onMouseDown={(event) => { if (!(event.target instanceof HTMLInputElement)) event.preventDefault(); }}>
        <button type="button" className="mc-note-add" onClick={insertBlock} aria-label="Adicionar bloco">
          <span className="mc-note-plus-icon" aria-hidden="true" /> Bloco
        </button>
        <button type="button" aria-label="Vincular página" title="Vincular página"
          aria-expanded={openMenu === 'links'} onClick={() => { setLinkQuery(''); setOpenMenu(openMenu === 'links' ? null : 'links'); }}>↗</button>
        {onCreateBacklink && <button type="button" aria-label="Criar referência em outra página" title="Criar referência em outra página"
          aria-expanded={openMenu === 'backlinks'} onClick={() => { setLinkQuery(''); setOpenMenu(openMenu === 'backlinks' ? null : 'backlinks'); }}>↙</button>}
        <button type="button" className="mc-note-more" aria-label="Ações do bloco" title="Ações do bloco"
          aria-expanded={openMenu !== null} onClick={() => setOpenMenu(openMenu ? null : 'actions')}>
          <span className="mc-note-more-icon" aria-hidden="true" />
        </button>
        <div className="mc-note-history">
          <button type="button" aria-label="Desfazer" title="Desfazer" onClick={act((value) => value.undo())}>↶</button>
          <button type="button" aria-label="Refazer" title="Refazer" onClick={act((value) => value.redo())}>↷</button>
        </div>
        {openMenu && <div className="mc-note-menu mc-note-actions" role="group" aria-label="Opções do bloco">
          <div className="mc-note-menu-heading">{openMenu === 'actions' ? (currentTable ? 'Tabela' : 'Ações do bloco') : openMenu === 'links' ? 'Vincular página' : openMenu === 'backlinks' ? 'Referenciar esta página em' : 'Transformar em'}</div>
          {(openMenu === 'links' || openMenu === 'backlinks') && <input className="mc-note-link-search" aria-label="Buscar página para vincular"
            placeholder="Buscar página ou disciplina" value={linkQuery} onChange={(event) => setLinkQuery(event.target.value)} />}
          <div className="mc-note-menu-list">{openMenu === 'links' || openMenu === 'backlinks' ? <>
            {matchingLinks.map((target) => <button type="button" key={target.id} aria-label={`Vincular ${target.title}`}
              onClick={openMenu === 'links' ? act((value) => value.createLink(noteLink(target.id), target.title)) : () => {
                setOpenMenu(null); void onCreateBacklink?.(target.id);
              }}>
              <span className="mc-note-target"><span>{target.title}</span><small>{target.subjectName}</small></span>
            </button>)}
            {matchingLinks.length === 0 && <div className="mc-note-menu-empty">Nenhuma página encontrada</div>}
          </> : openMenu === 'actions' ? <>
            {currentTable && <>
              <button type="button" onClick={act((value) => { value.exec(addRowAfter); })}>Inserir linha abaixo</button>
              <button type="button" onClick={act((value) => { value.exec(addColumnAfter); })}>Inserir coluna à direita</button>
              <button type="button" disabled={currentTable.content.rows.length <= 1}
                onClick={act((value) => { value.exec(deleteRow); })}>Excluir linha</button>
              <button type="button" disabled={currentTable.content.columnWidths.length <= 1}
                onClick={act((value) => { value.exec(deleteColumn); })}>Excluir coluna</button>
              <button type="button" onClick={act((value) => { value.exec(toggleHeaderRow); })}>
                {currentTable.content.headerRows ? 'Remover cabeçalho' : 'Usar primeira linha como cabeçalho'}
              </button>
            </>}
            {onPickAttachment && <>
              <button type="button" disabled={attaching} onClick={() => void insertAttachment('image')}>Inserir imagem</button>
              <button type="button" disabled={attaching} onClick={() => void insertAttachment('file')}>Anexar arquivo</button>
            </>}
            <button type="button" onClick={() => setOpenMenu('convert')}>Transformar em</button>
            <button type="button" onClick={act((value) => value.moveBlocksUp())}>Mover para cima</button>
            <button type="button" onClick={act((value) => value.moveBlocksDown())}>Mover para baixo</button>
            <button type="button" onClick={act((value) => {
              const current = value.getTextCursorPosition().block;
              const [copy] = value.insertBlocks([duplicateBlock(current)], current, 'after');
              value.setTextCursorPosition(copy);
            })}>Duplicar bloco</button>
            <button type="button" onClick={act((value) => {
              value.removeBlocks([value.getTextCursorPosition().block]);
            })}>Excluir bloco</button>
          </> : choices.map((choice) => <button type="button" key={choice.title}
            onClick={act(() => changeBlock(choice))}>
            <span className="mc-note-glyph" aria-hidden="true">{choice.glyph}</span>{choice.title}
          </button>)}</div>
        </div>}
      </div>}
      {onTitleChange && <div className="mc-note-page-heading">
        {labels.length > 0 && <div className="mc-note-labels">{labels.map((label, index) => <span key={`${label}-${index}`} className="mc-note-label"><svg aria-hidden="true" width="11" height="11" viewBox="0 0 16 16" fill="currentColor"><path d="M1 2v5l7.1 7.1a1.5 1.5 0 0 0 2.1 0l4-4a1.5 1.5 0 0 0 0-2.1L7 1H2a1 1 0 0 0-1 1Zm3 1a1 1 0 1 1 0 2 1 1 0 0 1 0-2Z" /></svg> {label}</span>)}</div>}
        <input ref={titleInput} aria-label="Título da anotação" className="mc-note-title" placeholder="Título da anotação"
          value={localTitle} disabled={!editable} onChange={(event) => { const value = event.target.value; setLocalTitle(value); void onTitleChange(value); }} />
      </div>}
      {attaching && <div className="mc-note-attachment-feedback" role="status">Adicionando arquivo…</div>}
      {attachmentError && <div className="mc-note-attachment-feedback mc-note-attachment-error" role="alert">{attachmentError}</div>}
      {headings.length > 0 && <details className="mc-note-navigation">
        <summary>Sumário</summary>
        <nav className="mc-note-navigation-list" aria-label="Sumário da anotação">
          {headings.map((heading) => <button type="button" key={heading.id}
            aria-label={`Ir para ${heading.title}`} onClick={() => jumpToHeading(heading.id)}
            style={{ paddingInlineStart: 10 + (heading.level - 1) * 12 }}>{heading.title}</button>)}
        </nav>
      </details>}
      {backlinks.length > 0 && <details className="mc-note-navigation mc-note-backlinks">
        <summary>Referências a esta página</summary>
        <nav className="mc-note-navigation-list" aria-label="Páginas que citam esta anotação">
          {backlinks.map((page) => <button type="button" key={page.id} disabled={!editable}
            aria-label={`Abrir referência ${page.title}`}
            onClick={() => { void onOpenLink(noteLink(page.id)).catch(() => undefined); }}>
            <span className="mc-note-target"><span>{page.title}</span><small>{page.subjectName}</small></span>
          </button>)}
        </nav>
      </details>}
      <BlockNoteContext.Provider value={editorContext}>
      <BlockNoteView editor={editor} editable={editable} theme={editorTheme} slashMenu={false} sideMenu={false}
        formattingToolbar={false} emojiPicker={false} tableHandles={false}
        onChange={() => { void onDocumentChange({ version: 1, blocks: editor.document }); }}>
        {editable && <FormattingToolbarController formattingToolbar={NoteFormattingToolbar} />}
        {editable && <SideMenuController sideMenu={NoteDragHandle} />}
        <SuggestionMenuController<(query: string) => Promise<BlockSuggestion[]>>
          triggerCharacter="/" suggestionMenuComponent={BlockSuggestions}
          floatingUIOptions={{ elementProps: { className: 'mc-note-floating' } }}
          onItemClick={(item) => item.onItemClick()}
          getItems={async (query) => filterSuggestionItems(
          [...choices.map(({ title, aliases, glyph, block }) => ({
            title, aliases, glyph, onItemClick: () => {
              prepareTableInsertion(insertOrUpdateBlockForSlashMenu(editor, block));
            },
          })), ...(onPickAttachment ? [
            { title: 'Imagem', aliases: ['foto', 'image', 'imagem'], glyph: '▧', onItemClick: () => { void insertAttachment('image', true); } },
            { title: 'Arquivo', aliases: ['anexo', 'pdf', 'file'], glyph: '▤', onItemClick: () => { void insertAttachment('file', true); } },
          ] : [])], query,
        )} />
      </BlockNoteView>
      </BlockNoteContext.Provider>
    </section></AttachmentContext.Provider>
  );
}
