import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { AttachmentContent, AttachmentContext } from './AttachmentBlock';
import type { AttachmentPresentation } from '@/types/noteAttachments';

jest.mock('@blocknote/react', () => ({ createReactBlockSpec: jest.fn() }));
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>');
Object.defineProperty(globalThis, 'window', { configurable: true, value: dom.window, writable: true });
Object.defineProperty(globalThis, 'document', { configurable: true, value: dom.window.document, writable: true });
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

it.each([false, true])('offers an explicit retry after opening fails (web=%s)', async (downloadOnWeb) => {
  let finish!: () => void;
  const open = jest.fn().mockRejectedValueOnce(new Error('Não há um aplicativo disponível para abrir este tipo de arquivo.'))
    .mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  const resolve = jest.fn(async () => ({ id: 'file', name: 'Aula.pdf', mimeType: 'application/pdf', size: 42 }));
  await act(async () => root.render(createElement(AttachmentContext.Provider, { value: { onResolveAttachment: resolve, onOpenAttachment: open, downloadOnWeb } },
    createElement(AttachmentContent, { id: 'file', name: 'Aula.pdf', size: 42, image: false, onRemove: jest.fn() }))));
  const button = container.querySelector<HTMLButtonElement>('button')!;
  await act(async () => button.click());
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Não há um aplicativo disponível');
  const label = `Tentar ${downloadOnWeb ? 'baixar' : 'abrir'} Aula.pdf novamente`;
  expect(button.getAttribute('aria-label')).toBe(label);
  expect(button.textContent).toBe('Tentar novamente');
  await act(async () => { button.click(); button.click(); });
  expect(open).toHaveBeenCalledTimes(2);
  expect(button.disabled).toBe(true);
  expect(button.getAttribute('aria-label')).toBe(label);
  expect(button.textContent).toBe(downloadOnWeb ? 'Baixando…' : 'Abrindo…');
  await act(async () => finish());
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(button.disabled).toBe(false);
  expect(resolve).toHaveBeenCalledTimes(1);
});

it('identifies the loading image and its retry, then allows opening with a stable busy label', async () => {
  let reject!: (error: Error) => void;
  let finishOpen!: () => void;
  const resolve = jest.fn((): Promise<AttachmentPresentation> => new Promise((_resolve, fail) => { reject = fail; }));
  const open = jest.fn((): Promise<void> => new Promise((finish) => { finishOpen = finish; }));
  await act(async () => root.render(createElement(AttachmentContext.Provider, { value: { onResolveAttachment: resolve, onOpenAttachment: open, downloadOnWeb: false } },
    createElement(AttachmentContent, { id: 'image', name: 'Aula.png', size: 42, image: true, onRemove: jest.fn() }))));
  expect(container.querySelector('[role="status"]')?.getAttribute('aria-label')).toBe('Carregando imagem Aula.png');
  await act(async () => { reject(new Error('read failure')); });
  const retry = container.querySelector<HTMLButtonElement>('[aria-label="Tentar carregar Aula.png novamente"]')!;
  expect(retry).not.toBeNull();
  await act(async () => retry.click());
  expect(resolve).toHaveBeenCalledTimes(2);
  expect(container.querySelector('[role="status"]')?.getAttribute('aria-label')).toBe('Carregando imagem Aula.png');
  const button = container.querySelector<HTMLButtonElement>('[aria-label="Abrir Aula.png"]')!;
  await act(async () => button.click());
  expect(button.disabled).toBe(true);
  expect(button.getAttribute('aria-busy')).toBe('true');
  await act(async () => { finishOpen(); });
  expect(button.disabled).toBe(false);
  expect(button.getAttribute('aria-busy')).toBe('false');
});
