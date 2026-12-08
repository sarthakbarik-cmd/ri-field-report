import { renderTextPdf, runs } from './dispatchPdf';
import { letterNumberLine } from './dispatchLetter';

type PdfBlock = Record<string, unknown>;

export function prepareReportPdf(root: HTMLElement, signature?: string, language: 'en' | 'or' = 'or', workspaceNumbering = false) {
  const legal = root.hasAttribute('data-legal-heir-layout');
  const landscape = root.hasAttribute('data-landscape-report');
  const headingSize = legal ? 10.5 : 12;
  const dispatchNumber = '[data-dispatch-number]';
  const dispatchDate = '[data-dispatch-date]';

  function text(value: string, extra: PdfBlock = {}): PdfBlock {
    return { text: legal ? value : runs(value), ...extra };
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
    const headerRows = element.tHead?.rows.length ?? 0;
    const witnesses = element.hasAttribute('data-witness-table');
    const witnessWidths = Array.from(element.querySelectorAll(':scope > colgroup > col'), col => (col as HTMLTableColElement).style.width);
    const custom = element.getAttribute('data-report-column-widths')?.split(',').map(value => value === '*' ? '*' : Number(value));
    const widths = custom?.length === width ? custom : witnesses && witnessWidths.length === width ? witnessWidths :
      element.hasAttribute('data-heir-table') ? [33, '*', 35, 86, 90] : Array.from({ length: width }, () => '*');
    return [{ table: { headerRows, widths, body, dontBreakRows: true,
      ...(legal && headerRows && rows.length > headerRows ? { keepWithHeaderRows: 1 } : {}),
      ...(witnesses ? { heights: (index: number) => index < headerRows ? 14 : 22 } : {}) },
      fontSize: width >= 8 ? 8 : 9, margin: legal ? [0, 2, 0, 4] : [0, 4, 0, 7] }];
  }

  function blocks(node: Node): PdfBlock[] {
    if (node.nodeType === 3) {
      const value = node.textContent?.trim();
      return value ? [text(value)] : [];
    }
    if (!(node instanceof Element)) return [];
    if (node.matches('button, input, select, .print\\:hidden, [data-draft-dispatch], [hidden]')) return [];
    if (node.hasAttribute('data-report-stacked-columns')) {
      return [{ columns: Array.from(node.children).map(child => ({ stack: blocks(child), width: '*' })), columnGap: 8 }];
    }
    if (legal && node.hasAttribute('data-report-columns')) {
      const cells = Array.from(node.children).flatMap(blocks);
      const columnCount = node.classList.contains('grid-cols-2') ? 2 : cells.length;
      return Array.from({ length: Math.ceil(cells.length / columnCount) }, (_, row) => ({
        columns: cells.slice(row * columnCount, (row + 1) * columnCount).map(cell => ({ ...cell, width: '*' })),
        columnGap: 8,
      }));
    }
    if (node.hasAttribute('data-ri-signature-slot')) {
      return signature ? [{ image: signature, fit: legal ? [105, 25] : [120, 42], alignment: 'right', margin: [0, 4, 0, 2] }]
        : [text('____________________', { alignment: 'right', margin: [0, legal ? 7 : 12, 0, 2] })];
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
      graphic.querySelectorAll('text').forEach(label => {
        const labelText = label.textContent ?? '';
        const odiaFont = legal ? 'LegalReport' : 'Odia';
        label.setAttribute('font-family', /[\u0B00-\u0B7F]/.test(labelText) ? odiaFont : 'Latin');
        if (/[\u0B00-\u0B7F]/.test(labelText) && /[A-Za-z]/.test(labelText) && !label.children.length) {
          const fragments = labelText.split(/([A-Za-z0-9][A-Za-z0-9 .'/()-]*)/).filter(Boolean);
          label.replaceChildren(...fragments.map(fragment => {
            const span = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
            span.setAttribute('font-family', /[\u0B00-\u0B7F]/.test(fragment) ? odiaFont : 'Latin');
            span.textContent = fragment;
            return span;
          }));
        }
      });
      // Limit height on very deep trees so a chart can fit on a single A4 page.
      return [{ svg: new XMLSerializer().serializeToString(graphic), width: legal ? Math.min(500, 118 * width / height, width * 0.9) : Math.min(Number(node.closest('[data-report-svg-width]')?.getAttribute('data-report-svg-width')) || 500, (Number(node.closest('[data-report-svg-height]')?.getAttribute('data-report-svg-height')) || 375) * width / height),
        alignment: 'center', margin: [0, 4, 0, 7] }];
    }
    const tag = node.tagName;
    const alignment = node.classList.contains('text-right') ? 'right' :
      node.classList.contains('text-center') || (legal && node.closest('.text-center')) ? 'center' : undefined;
    if (/^(?:H[1-6]|P|DT|DD|SPAN|STRONG|B|LI|LABEL)$/.test(tag) && !node.querySelector('img, svg, table')) {
      if (legal && node.matches(dispatchNumber)) return [{ text: 'Letter No.: —', id: 'legal-dispatch-number' }];
      if (legal && node.matches(dispatchDate)) return [text(node.textContent ?? '', { id: 'legal-dispatch-date', alignment: 'right' })];
      const value = node.textContent?.replace(/\s+/g, ' ').trim();
      if (!value) return [];
      return [text(value, { ...(alignment ? { alignment } : {}),
        ...(legal && tag === 'H2' ? { decoration: 'underline' } : {}),
        ...(/^H/.test(tag) ? { bold: true, fontSize: tag === 'H1' || (legal && tag === 'H2') ? 14 : headingSize, headlineLevel: 1 } : {}),
        margin: [0, 0, 0, legal ? 3 : 4] })];
    }
    const children = Array.from(node.childNodes).flatMap(blocks);
    if (!children.length) return [];
    if (legal && node.hasAttribute('data-witness-signoff')) return [{ stack: children, unbreakable: true }];
    if (node.hasAttribute('data-ri-signoff') || node.classList.contains('signature-block')) {
      const groupedWithWitnesses = legal && node.closest('[data-witness-signoff]');
      return [{ stack: children, ...(groupedWithWitnesses ? {} : { unbreakable: true }),
        alignment: alignment ?? 'right', margin: legal ? [0, 3, 0, 0] : [0, 5, 0, 5] }];
    }
    return node.hasAttribute('data-report-page-break') ? [{ stack: children, pageBreak: 'before' }] : children;
  }

  const sections = Array.from(root.querySelectorAll(':scope > .pdf-page'));
  const content: PdfBlock[] = sections.length ? sections.map((section, index) => ({
    stack: Array.from(section.childNodes).flatMap(blocks), ...(index ? { pageBreak: 'before' } : {}),
  })) : Array.from(root.childNodes).flatMap(blocks);
  if (!content.length) throw new Error('The report preview has no printable content.');

  return (number?: number | string, date?: string) => {
    if (legal && number && date) {
      const metadata = content.find(block => Array.isArray(block.columns) &&
        (block.columns as PdfBlock[]).some(cell => cell.id === 'legal-dispatch-number'));
      if (!metadata) throw new Error('The report is missing its dispatch number field.');
      for (const cell of metadata.columns as PdfBlock[]) {
        if (cell.id === 'legal-dispatch-number') cell.text = `Letter No.: ${number}`;
        if (cell.id === 'legal-dispatch-date') cell.text = `Date: ${date}`;
      }
    }
    return renderTextPdf({
      pageSize: 'A4', pageOrientation: landscape ? 'landscape' : 'portrait', pageMargins: legal ? [30, 24, 30, 26] : [45, 42, 45, 40],
      defaultStyle: { font: legal ? 'LegalReport' : 'Odia', fontSize: 10, lineHeight: 1.12, color: '#17242c' },
      ...(workspaceNumbering ? { header: { text: runs(number && date
        ? (language === 'or' ? `ରିପୋର୍ଟ କ୍ରମିକ ସଂଖ୍ୟା: ${number} · ଜାରି ତାରିଖ: ${date}` : `Report Sl. No.: ${number} · Issued: ${date}`)
        : (language === 'or' ? 'ରିପୋର୍ଟ କ୍ରମିକ ସଂଖ୍ୟା: —' : 'Report Sl. No.: —')),
        margin: [45, 15, 45, 0], fontSize: 9 } } : !legal && number && date ? { header: { text: runs(letterNumberLine(language, String(number), date)),
        margin: [45, 15, 45, 0], fontSize: 9 } } : {}),
      footer: (page: number, count: number) => ({ text: `${page} / ${count}`, alignment: 'center', fontSize: 8 }),
      ...(legal ? { pageBreakBefore: (node: { headlineLevel?: number }, context: { getFollowingNodesOnPage(): unknown[] }) =>
        node.headlineLevel === 1 && context.getFollowingNodesOnPage().length === 0 } : {}),
      content,
    }, legal);
  };
}
