import { useEffect, useState } from 'react';

/** RI Field Report is online-only: say plainly when nothing can be saved. */
export function OfflineBanner({ language }: { language: 'en' | 'or' }) {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  if (online) return null;
  return (
    <div role="alert" className="sticky top-0 z-50 bg-red-700 px-4 py-2 text-center text-sm font-semibold text-white print:hidden">
      {language === 'or'
        ? 'ଇଣ୍ଟରନେଟ୍ ସଂଯୋଗ ନାହିଁ। ପରିବର୍ତ୍ତନ ସଞ୍ଚୟ ହେଉନାହିଁ। ପୁଣି ସଂଯୋଗ କରନ୍ତୁ।'
        : 'Offline: changes are not being saved. Reconnect to continue.'}
    </div>
  );
}
