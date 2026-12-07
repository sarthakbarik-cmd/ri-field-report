import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import { letterNumberLine } from './dispatchLetter';

export async function renderOfflineReportPdf(report: HTMLElement, number?: number, date?: string) {
  const snapshot = report.cloneNode(true) as HTMLElement;
  snapshot.removeAttribute('id');
  const mount = document.createElement('div');
  mount.className = 'offline-report-pdf';
  mount.setAttribute('aria-hidden', 'true');
  mount.append(snapshot);
  snapshot.querySelectorAll('button, .print\\:hidden, [hidden]').forEach(element => element.remove());
  const heading = snapshot.querySelector('[data-draft-dispatch]');
  if (number !== undefined && date) {
    if (!heading) throw new Error('The report is missing its dispatch number field.');
    heading.textContent = letterNumberLine('or', String(number), date);
  }
  const sections = Array.from(snapshot.querySelectorAll<HTMLElement>(':scope > .pdf-page'));
  if (!sections.length) throw new Error('The report preview has no printable pages.');

  document.body.append(mount);
  try {
    await document.fonts.ready;
    await Promise.all(Array.from(snapshot.querySelectorAll('img'), image => image.decode()));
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
