import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import { letterNumberLine } from './dispatchLetter';
import { renderReportPdfOnServer, serverPdfUnavailable } from './serverReportPdf';

function repaginateAnnexure(snapshot: HTMLElement) {
  const originals = Array.from(snapshot.querySelectorAll<HTMLElement>(':scope > .annexure-iii-page'));
  const first = originals[0];
  if (!first) return;
  const rows = originals.flatMap(page => Array.from(page.querySelectorAll<HTMLTableRowElement>('tbody > tr')));
  const signatures = snapshot.querySelector<HTMLElement>('[data-annexure-signatures]');
  const continuation = (originals[1] ?? first).cloneNode(true) as HTMLElement;
  if (!originals[1]) {
    while (continuation.children.length > 3 && continuation.children[2].tagName !== 'TABLE') {
      continuation.children[2].remove();
    }
    const label = document.createElement('p');
    label.textContent = 'Part B · Continued';
    continuation.querySelector('table')?.before(label);
  }
  continuation.querySelector('[data-annexure-signatures]')?.remove();
  continuation.querySelector('tbody')?.replaceChildren();
  first.querySelector('tbody')?.replaceChildren();
  signatures?.remove();
  originals.slice(1).forEach(page => page.remove());

  // The capture mount is 186 mm wide and already uses print spacing.
  const maxHeight = 277 * 96 / 25.4;
  let page = first;
  let body = first.querySelector('tbody')!;
  function appendPage() {
    const next = continuation.cloneNode(true) as HTMLElement;
    page.after(next);
    page = next;
    body = next.querySelector('tbody')!;
  }
  for (const row of rows) {
    body.append(row);
    if (page.getBoundingClientRect().height > maxHeight && body.rows.length > 1) {
      row.remove();
      appendPage();
      body.append(row);
    }
  }
  if (signatures) {
    page.append(signatures);
    if (page.getBoundingClientRect().height > maxHeight && body.rows.length > 1) {
      const lastRow = body.lastElementChild!;
      lastRow.remove();
      appendPage();
      body.append(lastRow);
      page.append(signatures);
    }
  }
}

/** A copy of the report as it prints: no buttons or screen-only parts, with the dispatch number filled in. */
function printableSnapshot(report: HTMLElement, number?: number, date?: string) {
  const snapshot = report.cloneNode(true) as HTMLElement;
  snapshot.querySelectorAll('button, .print\\:hidden, [hidden]').forEach(element => element.remove());
  const heading = snapshot.querySelector('[data-draft-dispatch]');
  if (number !== undefined && date) {
    if (!heading) throw new Error('The report is missing its dispatch number field.');
    heading.textContent = letterNumberLine('or', String(number), date);
  }
  return snapshot;
}

/**
 * The Khana-2 report PDF: real text with print page breaks, made by headless Chrome
 * from the same page and print styles as "Print / Save as PDF". If the PDF function
 * cannot be reached, the older picture-per-page PDF is made in the browser instead.
 */
export async function renderOfflineReportPdf(report: HTMLElement, number?: number, date?: string) {
  const snapshot = printableSnapshot(report, number, date);
  try {
    return await renderReportPdfOnServer(snapshot);
  } catch (error) {
    if (!serverPdfUnavailable(error)) throw error;
    console.warn('The PDF function is unavailable; using the browser picture PDF.', error);
    return renderPicturePdf(snapshot);
  }
}

async function renderPicturePdf(snapshot: HTMLElement) {
  snapshot.removeAttribute('id');
  const mount = document.createElement('div');
  mount.className = 'offline-report-pdf';
  mount.setAttribute('aria-hidden', 'true');
  mount.append(snapshot);

  document.body.append(mount);
  try {
    await document.fonts.ready;
    await Promise.all(Array.from(snapshot.querySelectorAll('img'), image => image.decode()));
    repaginateAnnexure(snapshot);
    const sections = Array.from(snapshot.querySelectorAll<HTMLElement>(':scope > .pdf-page'));
    if (!sections.length) throw new Error('The report preview has no printable pages.');
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    for (const [index, section] of sections.entries()) {
      const canvas = await html2canvas(section, { scale: 2, backgroundColor: '#ffffff', windowWidth: 1024 });
      if (!canvas.width || !canvas.height) throw new Error('Could not capture a report page.');
      if (index) pdf.addPage();
      const scale = Math.min(186 / canvas.width, 277 / canvas.height);
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 12, 10,
        canvas.width * scale, canvas.height * scale);
      canvas.width = 0;
      canvas.height = 0;
    }
    return new Uint8Array(pdf.output('arraybuffer'));
  } finally {
    mount.remove();
  }
}
