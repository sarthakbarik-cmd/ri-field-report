import { useEffect, useState } from 'react';
import { downloadFile } from '../../services/dispatchRegister';

export function pdfBlob(bytes: Uint8Array) {
  return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
}

export function GeneratedPdf({ pdf, filename, language = 'en' }: { pdf: Blob; filename: string; language?: 'en' | 'or' }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(pdf);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [pdf]);
  const label = language === 'or' ? 'PDF ଡାଉନଲୋଡ୍ କରନ୍ତୁ' : 'Download PDF';
  return <div className="space-y-2 print:hidden">
    <button type="button" className="rounded bg-indigo-700 px-3 py-2 text-white" onClick={() => downloadFile(pdf, filename)}>{label}</button>
    {url && <a className="ml-2 text-indigo-800 underline" href={url} target="_blank" rel="noopener">
      {language === 'or' ? 'ନୂଆ ଟ୍ୟାବରେ ଖୋଲନ୍ତୁ' : 'Open in new tab'}
    </a>}
    {url && <iframe title={language === 'or' ? 'ପ୍ରସ୍ତୁତ PDF' : 'Generated PDF'} src={url} className="h-[75vh] w-full rounded border" />}
  </div>;
}
