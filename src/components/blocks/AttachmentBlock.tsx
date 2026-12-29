import { userMessage } from '@/features/userMessage';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createReactBlockSpec } from '@blocknote/react';
import { attachmentBlockProps, formatAttachmentSize, type AttachmentPresentation } from '@/types/noteAttachments';

export type AttachmentBridge = {
  onResolveAttachment?: (id: string, imagePreview?: boolean) => Promise<AttachmentPresentation>;
  onOpenAttachment?: (id: string) => Promise<void>;
  downloadOnWeb: boolean;
  editable?: boolean;
};
export const AttachmentContext = createContext<AttachmentBridge>({ downloadOnWeb: false });

export function AttachmentContent({ id, name, size, image, onRemove }: { id: string; name: string; size: number; image: boolean; onRemove: () => void }) {
  const { onResolveAttachment, onOpenAttachment, downloadOnWeb, editable } = useContext(AttachmentContext);
  const [asset, setAsset] = useState<AttachmentPresentation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const openingRef = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(!image);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ready) return;
    if (typeof IntersectionObserver === 'undefined') { setReady(true); return; }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { setReady(true); observer.disconnect(); }
    }, { rootMargin: '300px' });
    if (container.current) observer.observe(container.current);
    return () => observer.disconnect();
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    let source: string | undefined;
    setAsset(null);
    setError(null);
    const resolve = onResolveAttachment
      ? onResolveAttachment(id, image) : Promise.reject(new Error('Este arquivo não está disponível neste aparelho.'));
    void resolve.then((value) => {
      source = value.src;
      if (active) setAsset(value);
      else if (source?.startsWith('blob:')) URL.revokeObjectURL(source);
    }).catch((failure) => {
      if (active) setError(userMessage(failure, 'Não foi possível carregar o arquivo.'));
    });
    return () => { active = false; if (source?.startsWith('blob:')) URL.revokeObjectURL(source); };
  }, [id, image, ready, attempt, onResolveAttachment]);

  async function open() {
    if (!onOpenAttachment || openingRef.current) return;
    openingRef.current = true;
    setOpening(true);
    try { await onOpenAttachment(id); setOpenError(null); }
    catch (failure) { setOpenError(userMessage(failure, 'Não foi possível abrir o arquivo.')); }
    finally { openingRef.current = false; setOpening(false); }
  }

  return <div ref={container} className={image ? 'mc-note-attachment mc-note-image' : 'mc-note-attachment mc-note-file'}
    data-copy-text={`[${image ? 'Imagem' : 'Arquivo'}: ${asset?.name ?? name}]`} contentEditable={false}>
    {image && !error && (asset?.src
      ? <img src={asset.src} alt={asset.name} loading="lazy" onError={() => setError('Não foi possível exibir esta imagem. Você ainda pode abrir o arquivo.')} />
      : <div className="mc-note-image-placeholder" role={ready ? 'status' : undefined} aria-live="polite" aria-label={ready ? `Carregando imagem ${name}` : undefined}>{ready ? 'Carregando imagem…' : name}</div>)}
    <div className="mc-note-attachment-row">
      {!image && <span aria-hidden="true" className="mc-note-file-icon">▤</span>}
      <span className="mc-note-attachment-info"><span>{asset?.name ?? name}</span><small>{formatAttachmentSize(asset?.size ?? size)}</small></span>
      <button type="button" aria-label={openError ? `Tentar ${downloadOnWeb ? 'baixar' : 'abrir'} ${name} novamente` : `${downloadOnWeb ? 'Baixar' : 'Abrir'} ${name}`} aria-busy={opening} disabled={!onOpenAttachment || opening}
        onMouseDown={(event) => event.preventDefault()} onClick={() => void open()}>{opening ? (downloadOnWeb ? 'Baixando…' : 'Abrindo…') : openError ? 'Tentar novamente' : downloadOnWeb ? 'Baixar' : 'Abrir'}</button>
      {editable && <button type="button" aria-label={`Remover bloco ${name}`} title="Remover da anotação"
        onMouseDown={(event) => event.preventDefault()} onClick={onRemove}>×</button>}
    </div>
    {error && <div className="mc-note-attachment-error" role="status">{error}
      <button type="button" aria-label={`Tentar carregar ${name} novamente`} onClick={() => setAttempt((value) => value + 1)}>Tentar carregar</button>
    </div>}
    {openError && <div className="mc-note-attachment-error" role="alert">{openError}</div>}
  </div>;
}

export const createImageAttachment = createReactBlockSpec(
  { type: 'imageAttachment', propSchema: attachmentBlockProps, content: 'none' },
  { render: ({ block, editor }) => <AttachmentContent id={block.props.attachmentId} name={block.props.name} size={block.props.size} image
    onRemove={() => editor.removeBlocks([block.id])} /> },
);
export const createFileAttachment = createReactBlockSpec(
  { type: 'fileAttachment', propSchema: attachmentBlockProps, content: 'none' },
  { render: ({ block, editor }) => <AttachmentContent id={block.props.attachmentId} name={block.props.name} size={block.props.size} image={false}
    onRemove={() => editor.removeBlocks([block.id])} /> },
);
