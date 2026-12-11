import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

function printTarget(target: HTMLElement, dispose = () => {}) {
  target.setAttribute('data-print-target', '');
  const cleanup = () => {
    window.removeEventListener('afterprint', cleanup);
    target.removeAttribute('data-print-target');
    dispose();
  };
  window.addEventListener('afterprint', cleanup, { once: true });
  try { window.print(); } catch (error) { cleanup(); throw error; }
}

export async function printReport(targetId: string) {
  const target = document.getElementById(targetId);
  if (!target) return;
  await document.fonts.ready;
  await Promise.all(Array.from(target.querySelectorAll('img'), image => image.decode().catch(() => undefined)));
  if (target.isConnected) printTarget(target);
}

export function PrintReportButton({ targetId, language = 'or', disabled, label }: {
  targetId: string; language?: 'en' | 'or'; disabled?: boolean; label?: string;
}) {
  return <button type="button" disabled={disabled} onClick={() => void printReport(targetId)}
    className="rounded bg-indigo-700 px-3 py-2 text-white disabled:opacity-50 print:hidden">
    {label ?? (language === 'or' ? 'ପ୍ରିଣ୍ଟ / PDF ଭାବେ ସଂରକ୍ଷଣ' : 'Print / Save as PDF')}
  </button>;
}

export function ReportSignature({ targetId, signature }: { targetId: string; signature?: string }) {
  const [slots, setSlots] = useState<HTMLElement[]>([]);
  useLayoutEffect(() => {
    setSlots(Array.from(document.getElementById(targetId)?.querySelectorAll<HTMLElement>('[data-ri-signature-slot]') ?? []));
  }, [targetId, signature]);
  return signature ? slots.map((slot, index) => createPortal(
    <img className="report-profile-signature" src={signature} alt="RI signature" />, slot, String(index),
  )) : null;
}

let preparingPdfPrint = false;

// Print the archived pages from this document, preserving the filed number and signature.
export async function printReportPdf(load: () => Promise<Blob | Uint8Array>) {
  if (preparingPdfPrint) return;
  preparingPdfPrint = true;
  const target = document.createElement('section');
  target.className = 'pdf-print-sheet';
  target.setAttribute('aria-hidden', 'true');
  const dispose = () => {
    target.remove();
    preparingPdfPrint = false;
  };
  try {
    const [{ appendPdfPrintPages }, pdf] = await Promise.all([import('../../utils/rorPdf'), load()]);
    await appendPdfPrintPages(target, pdf);
    document.body.append(target);
    printTarget(target, dispose);
  } catch (error) {
    dispose();
    throw error;
  }
}
