import { useEffect, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { readProfileSignature } from '../../services/profileSignatures';
import { PrintReportButton, ReportSignature } from './PrintReport';

export function ReportPreviewAction({ targetId, language = 'or', appliedSignature }: {
  targetId: string; language?: 'or' | 'en'; appliedSignature?: string;
}) {
  const { user } = useAuth();
  const uid = user?.uid;
  const [mode, setMode] = useState<'unsigned' | 'applied' | 'or' | 'en'>(appliedSignature ? 'applied' : 'unsigned');
  const [loaded, setLoaded] = useState<{ uid: string; mode: 'or' | 'en'; image?: string; error?: string }>();
  const signature = uid && mode === 'applied' ? appliedSignature : uid && loaded?.uid === uid && loaded.mode === mode ? loaded.image : undefined;
  const error = uid && loaded?.uid === uid && loaded.mode === mode ? loaded.error : undefined;
  const odia = language === 'or';
  useEffect(() => {
    if (!uid || mode === 'unsigned' || mode === 'applied') return;
    let current = true;
    void readProfileSignature(uid, mode).then(image => {
      if (current) setLoaded({ uid, mode, image, error: image ? undefined : 'Save this signature in Profile Settings first.' });
    }).catch(failure => {
      if (current) setLoaded({ uid, mode, error: failure instanceof Error ? failure.message : 'Unable to load the signature.' });
    });
    return () => { current = false; };
  }, [uid, mode]);

  return <div className="space-y-2 print:hidden">
    <div className="flex flex-wrap items-center gap-2">
      <label>{odia ? 'ସ୍ୱାକ୍ଷର ବିକଳ୍ପ' : 'Signature mode'}
        <select value={uid ? mode : 'unsigned'} className="ml-2 rounded border p-1" onChange={event => {
          setLoaded(undefined);
          setMode(event.target.value as typeof mode);
        }}>
          <option value="unsigned">{odia ? 'ବିନା ସ୍ୱାକ୍ଷରରେ' : 'Unsigned'}</option>
          {uid && appliedSignature && <option value="applied">{odia ? 'ଏହି ରିପୋର୍ଟର ସ୍ୱାକ୍ଷର' : 'Signature saved with this report'}</option>}
          {uid && <><option value="or">{odia ? 'ଓଡ଼ିଆ ସ୍ୱାକ୍ଷର' : 'Signed · Odia'}</option>
            <option value="en">{odia ? 'ଇଂରାଜୀ ସ୍ୱାକ୍ଷର' : 'Signed · English'}</option></>}
        </select>
      </label>
      <PrintReportButton targetId={targetId} language={language} disabled={Boolean(uid && mode !== 'unsigned' && !signature)} />
    </div>
    {error && <p role="alert">{error}</p>}
    <ReportSignature targetId={targetId} signature={signature} />
  </div>;
}
