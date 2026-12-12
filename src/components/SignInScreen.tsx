import { useState } from 'react';
import { useAuth } from '../lib/AuthContext';

/** RI Field Report keeps all work in the cloud, so every screen needs a signed-in account. */
export function SignInScreen({ language, onToggleLanguage }: { language: 'en' | 'or'; onToggleLanguage: () => void }) {
  const { login, loading } = useAuth();
  const [error, setError] = useState('');
  const odia = language === 'or';

  async function signIn() {
    setError('');
    try {
      await login();
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
      setError(odia ? 'ସାଇନ୍ ଇନ୍ ହୋଇପାରିଲା ନାହିଁ। ସଂଯୋଗ ଯାଞ୍ଚ କରି ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।' : 'Sign-in did not complete. Check your connection and try again.');
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <section className="w-full max-w-sm space-y-5 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <div className="flex justify-end">
          <button type="button" onClick={onToggleLanguage}
            className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
            {odia ? 'Eng' : 'ଓଡ଼ିଆ'}
          </button>
        </div>
        <h1 className="text-xl font-bold text-slate-900">RI Field Report</h1>
        <p className="text-sm text-slate-600">
          {odia
            ? 'ସମସ୍ତ ମାମଲା କେବଳ କ୍ଲାଉଡ୍‌ରେ ରଖାଯାଏ। ଆଗକୁ ବଢ଼ିବା ପାଇଁ ଆପଣଙ୍କ Google ଆକାଉଣ୍ଟରେ ସାଇନ୍ ଇନ୍ କରନ୍ତୁ।'
            : 'All cases are kept only in the cloud. Sign in with your Google account to continue.'}
        </p>
        <button type="button" onClick={() => void signIn()} disabled={loading}
          className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
          {loading ? (odia ? 'ଅପେକ୍ଷା କରନ୍ତୁ…' : 'Please wait…') : (odia ? 'Google ସହ ସାଇନ୍ ଇନ୍' : 'Sign in with Google')}
        </button>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </section>
    </main>
  );
}
