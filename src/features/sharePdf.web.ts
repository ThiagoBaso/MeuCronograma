export async function sharePdf(html: string, isCurrent: () => boolean = () => true) {
  const frame = document.createElement('iframe');
  frame.style.position = 'fixed'; frame.style.width = '1px'; frame.style.height = '1px'; frame.style.opacity = '0';
  frame.setAttribute('sandbox', 'allow-modals allow-same-origin');
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Não foi possível preparar o PDF.')), 15000);
      frame.onload = () => { window.clearTimeout(timer); resolve(); };
      frame.srcdoc = html;
      document.body.appendChild(frame);
    });
    if (!frame.contentWindow) throw new Error('Não foi possível abrir a impressão.');
    if (!isCurrent()) throw new Error('A conta mudou durante o compartilhamento.');
    frame.contentWindow.focus();
    frame.contentWindow.print();
  } finally { window.setTimeout(() => frame.remove(), 60000); }
}
