/** Serialize only the selected fragment, excluding editor controls and attachment UI. */
export function noteSelectionText(selection: Selection | null, editor: HTMLElement | undefined): string {
  if (!selection || selection.isCollapsed || !selection.rangeCount || !editor
    || !editor.contains(selection.anchorNode) || !editor.contains(selection.focusNode)) return '';

  function text(node: Node): string {
    if (node.nodeType === 3) return node.textContent ?? '';
    if (node.nodeType !== 1 && node.nodeType !== 11) return '';
    const element = node.nodeType === 1 ? node as Element : null;
    if (element?.matches('button, [role="button"], [aria-hidden="true"], script, style')) return '';
    const marker = element?.getAttribute('data-copy-text');
    if (marker) return `\n${marker}\n`;
    if (element?.tagName === 'BR') return '\n';
    const content = Array.from(node.childNodes, text).join('');
    if (element?.matches('td, th')) return `${content.trim()}\t`;
    if (element?.matches('p, div, li, blockquote, pre, h1, h2, h3, h4, h5, h6, tr')) return `${content}\n`;
    return content;
  }

  return text(selection.getRangeAt(0).cloneContents())
    .replace(/[\t ]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
