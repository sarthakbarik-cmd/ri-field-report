import { useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { readProfileSignature } from '../../services/profileSignatures';
import { GeneratedPdf, pdfBlob } from './GeneratedPdf';

export function ReportPreviewAction({ targetId, filename, language = 'or' }: {
  targetId: string; filename: string; language?: 'or' | 'en';
}) {
  const { user } = useAuth();
  const [mode, setMode] = useState<'unsigned' | 'or' | 'en'>('unsigned');
  const [pdf, setPdf] = useState<Blob>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const odia = language === 'or';
  async function preview() {
    setBusy(true);
    setError('');
    try {
      const target = document.getElementById(targetId);
      if (!target) throw new Error('The report is unavailable.');
      const signature = mode !== 'unsigned' && user ? await readProfileSignature(user.uid, mode) : undefined;
      if (mode !== 'unsigned' && !signature) throw new Error('Save this signature in Profile Settings first.');
      const { prepareReportPdf } = await import('../../utils/reportPdf');
      setPdf(pdfBlob(await prepareReportPdf(target, signature, language)()));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to generate the report.');
    } finally { setBusy(false); }
  }
  return <div className="space-y-2 print:hidden">
    <div className="flex flex-wrap items-center gap-2">
      <label>{odia ? 'ସ୍ୱାକ୍ଷର ବିକଳ୍ପ' : 'Signature mode'}
        <select value={mode} disabled={busy} className="ml-2 rounded border p-1" onChange={event => {
          setMode(event.target.value as typeof mode);
          setPdf(undefined);
          setError('');
        }}>
          <option value="unsigned">{odia ? 'ବିନା ସ୍ୱାକ୍ଷରରେ' : 'Unsigned'}</option>
          {user && <><option value="or">{odia ? 'ଓଡ଼ିଆ ସ୍ୱାକ୍ଷର' : 'Signed · Odia'}</option>
            <option value="en">{odia ? 'ଇଂରାଜୀ ସ୍ୱାକ୍ଷର' : 'Signed · English'}</option></>}
        </select>
      </label>
      <button type="button" onClick={() => void preview()} disabled={busy}
        className="rounded bg-indigo-700 px-3 py-2 text-white disabled:opacity-50">
        {busy ? (odia ? 'PDF ପ୍ରସ୍ତୁତ ହେଉଛି…' : 'Preparing PDF…') : (odia ? 'PDF ଦେଖନ୍ତୁ' : 'Preview PDF')}
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
    {pdf && <div data-final-pdf><GeneratedPdf pdf={pdf} filename={filename} language={language} /></div>}
  </div>;
}
