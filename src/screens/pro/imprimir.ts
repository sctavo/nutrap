/**
 * Abre el diálogo de impresión del navegador con un documento HTML.
 * Se usa un iframe oculto (y no window.open) para que el bloqueador de
 * ventanas emergentes no lo detenga. En el diálogo se elige "Guardar como PDF".
 */
export function imprimirHtml(html: string): void {
  if (typeof document === 'undefined') return; // solo existe en el portal web
  const marco = document.createElement('iframe');
  marco.setAttribute('aria-hidden', 'true');
  Object.assign(marco.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
  marco.onload = () => {
    const w = marco.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
    // Se quita después de cerrar el diálogo (print() bloquea hasta entonces en la mayoría de navegadores)
    setTimeout(() => marco.remove(), 1000);
  };
  marco.srcdoc = html;
  document.body.appendChild(marco);
}
