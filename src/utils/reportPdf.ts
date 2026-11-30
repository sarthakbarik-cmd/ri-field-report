import { renderTextPdf, runs } from './dispatchPdf';
import { letterNumberLine } from './dispatchLetter';

type PdfBlock = Record<string, unknown>;

export function prepareReportPdf(root: HTMLElement, signature?: string, language: 'en' | 'or' = 'or') {
  function text(value: string, extra: PdfBlock = {}): PdfBlock {
    return { text: runs(value), ...extra };
  }

  function table(element: HTMLTableElement): PdfBlock[] {
    const rows = Array.from(element.rows);
    const width = Math.max(0, ...rows.map(row => Array.from(row.cells).reduce((count, cell) => count + cell.colSpan, 0)));
    if (!width) return [];
    const body = rows.map(row => {
      const cells = Array.from(row.cells).flatMap(cell => [
        { stack: blocks(cell), ...(cell.colSpan > 1 ? { colSpan: cell.colSpan } : {}),
          ...(cell.tagName === 'TH' ? { bold: true, fillColor: '#edf2f5' } : {}) },
        ...Array.from({ length: cell.colSpan - 1 }, () => ({})),
      ]);
      return [...cells, ...Array.from({ length: width - cells.length }, () => ({ text: '' }))];
    });
    return [{ table: { headerRows: element.tHead?.rows.length ?? 0,
      widths: Array.from({ length: width }, () => '*'), body, dontBreakRows: true },
      fontSize: width >= 8 ? 8 : 9, margin: [0, 4, 0, 7] }];
  }

  function blocks(node: Node): PdfBlock[] {
    if (node.nodeType === 3) {
      const value = node.textContent?.trim();
      return value ? [text(value)] : [];
    }
    if (!(node instanceof Element)) return [];
    if (node.matches('button, input, select, .print\\:hidden, [data-draft-dispatch], [hidden]')) return [];
    if (node.hasAttribute('data-ri-signature-slot')) {
      return signature ? [{ image: signature, fit: [120, 42], alignment: 'right', margin: [0, 4, 0, 2] }]
        : [text('____________________', { alignment: 'right', margin: [0, 12, 0, 2] })];
    }
    if (node instanceof HTMLImageElement) {
      return /^data:image\/(?:png|jpeg);base64,/i.test(node.src)
        ? [{ image: node.src, fit: [150, 90], margin: [0, 3, 0, 5] }] : [];
    }
    if (node instanceof HTMLTableElement) return table(node);
    if (node instanceof SVGSVGElement) {
      if (!node.querySelector('text')) return [];
      const graphic = node.cloneNode(true) as SVGSVGElement;
      const [, , width, height] = (graphic.getAttribute('viewBox') ?? '').split(/\s+/).map(Number);
      if (!(width > 0 && height > 0)) return [];
      graphic.querySelectorAll('text').forEach(label => label.setAttribute('font-family', 'Odia'));
      // Limit height on very deep trees so a chart can fit on a single A4 page.
      return [{ svg: new XMLSerializer().serializeToString(graphic), width: Math.min(500, 375 * width / height),
        alignment: 'center', margin: [0, 4, 0, 7] }];
    }
    const tag = node.tagName;
    const alignment = node.classList.contains('text-right') ? 'right' :
      node.classList.contains('text-center') ? 'center' : undefined;
    if (/^(?:H[1-6]|P|DT|DD|SPAN|STRONG|B|LI|LABEL)$/.test(tag) && !node.querySelector('img, svg, table')) {
      const value = node.textContent?.replace(/\s+/g, ' ').trim();
      if (!value) return [];
      return [text(value, { ...(alignment ? { alignment } : {}),
        ...(/^H/.test(tag) ? { bold: true, fontSize: tag === 'H1' ? 16 : 12, headlineLevel: 1 } : {}),
        margin: [0, 0, 0, 4] })];
    }
    const children = Array.from(node.childNodes).flatMap(blocks);
    if (!children.length) return [];
    if (node.hasAttribute('data-ri-signoff') || node.classList.contains('signature-block')) {
      return [{ stack: children, unbreakable: true, alignment: alignment ?? 'right', margin: [0, 5, 0, 5] }];
    }
    return children;
  }

  const sections = Array.from(root.querySelectorAll(':scope > .pdf-page'));
  const content = sections.length ? sections.map((section, index) => ({
    stack: Array.from(section.childNodes).flatMap(blocks), ...(index ? { pageBreak: 'before' } : {}),
  })) : Array.from(root.childNodes).flatMap(blocks);
  if (!content.length) throw new Error('The report preview has no printable content.');

  return (number?: number, date?: string) => renderTextPdf({
    pageSize: 'A4', pageMargins: [45, 42, 45, 40],
    defaultStyle: { font: 'Odia', fontSize: 10, lineHeight: 1.12, color: '#17242c' },
    ...(number && date ? { header: { text: runs(letterNumberLine(language, String(number), date)),
      margin: [45, 15, 45, 0], fontSize: 9 } } : {}),
    footer: (page: number, count: number) => ({ text: `${page} / ${count}`, alignment: 'center', fontSize: 8 }),
    content,
  });
}
