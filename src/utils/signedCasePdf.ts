import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';

export async function prepareSignedCasePdf(root: HTMLElement, signature: string) {
  await document.fonts.ready;
  const stamp = new Image();
  stamp.src = signature;
  await stamp.decode();
  const sections = Array.from(root.querySelectorAll<HTMLElement>('.pdf-page'));
  const isDossier = sections.length > 0;
  const annexureEnd = sections.map(section => section.classList.contains('annexure-iii-page')).lastIndexOf(true);
  const pages: { image: string; height: number; width: number; signed: boolean }[] = [];

  for (const [index, section] of (isDossier ? sections : [root]).entries()) {
    let boundaries: number[] = [];
    const scale = 1.6;
    const canvas = await html2canvas(section, {
      scale, windowWidth: 1100, backgroundColor: '#fff', logging: false,
      onclone: (cloned, report) => {
        cloned.querySelectorAll<HTMLElement>('[data-draft-dispatch]').forEach(node => { node.style.display = 'none'; });
        report.style.width = '760px';
        report.style.maxWidth = 'none';
        const top = report.getBoundingClientRect().top;
        boundaries = Array.from(report.querySelectorAll('tr, p, h2, h3'), element =>
          Math.floor((element.getBoundingClientRect().top - top) * scale)).sort((a, b) => b - a);
      },
    });
    const sign = isDossier ? index === 0 || index === annexureEnd : true;
    const chunkHeight = isDossier ? canvas.height : Math.floor(canvas.width * 245 / 186);
    for (let top = 0; top < canvas.height;) {
      const limit = Math.min(canvas.height, top + chunkHeight);
      const bottom = limit < canvas.height
        ? boundaries.find(boundary => boundary <= limit && boundary >= top + chunkHeight * 0.65) ?? limit
        : limit;
      const height = bottom - top;
      const part = document.createElement('canvas');
      part.width = canvas.width;
      part.height = height;
      const context = part.getContext('2d');
      if (!context) throw new Error('Unable to render report pages.');
      context.drawImage(canvas, 0, top, canvas.width, height, 0, 0, canvas.width, height);
      const width = Math.min(186, 245 * canvas.width / height);
      pages.push({ image: part.toDataURL('image/jpeg', 0.86), width, height: width * height / canvas.width,
        signed: sign && bottom === canvas.height });
      top = bottom;
    }
  }
  if (!pages.length) throw new Error('The report could not be rendered.');

  return (number: number, date: string) => {
    const pdf = new jsPDF({ format: 'a4', compress: true });
    pages.forEach((page, index) => {
      if (index) pdf.addPage();
      pdf.setFontSize(10);
      pdf.text(`Office Dispatch No. ${number}   |   Date ${date.split('-').reverse().join('-')}`, 12, 11);
      pdf.addImage(page.image, 'JPEG', (210 - page.width) / 2, 16, page.width, page.height);
      if (page.signed) {
        const ratio = Math.min(48 / stamp.naturalWidth, 18 / stamp.naturalHeight);
        const width = stamp.naturalWidth * ratio;
        const height = stamp.naturalHeight * ratio;
        pdf.addImage(signature, 'PNG', 198 - width, 265, width, height, 'ri-signature', 'FAST');
        pdf.setFontSize(8);
        pdf.text('Revenue Inspector', 198, 287, { align: 'right' });
      }
    });
    return new Uint8Array(pdf.output('arraybuffer'));
  };
}
