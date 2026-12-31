import { useState } from 'react';
import { CalendarDays, Cloud, CloudRain, FileText, Search, ShieldCheck, TreeDeciduous, Users } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';

/** Google's multicolour "G", as Google's sign-in button guidelines ask. */
function GoogleMark() {
  return <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5 shrink-0">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>;
}

/** RI Field Report keeps all work in the cloud, so every screen needs a signed-in account. */
export function SignInScreen({ language, onToggleLanguage }: { language: 'en' | 'or'; onToggleLanguage: () => void }) {
  const { login, loading } = useAuth();
  const [error, setError] = useState('');
  const odia = language === 'or';
  const t = (en: string, or: string) => odia ? or : en;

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

  const features = [
    { icon: FileText, label: t('Column 2 Correction', 'ଖାନା-୨ ସଂଶୋଧନ') },
    { icon: CalendarDays, label: t('Letters & Office Desk', 'ପତ୍ର ଓ କାର୍ଯ୍ୟାଳୟ ପଞ୍ଜି') },
    { icon: TreeDeciduous, label: t('Farmer Land Share', 'କୃଷକ ଜମି ଭାଗ') },
    { icon: Users, label: t('Legal Heir Enquiry', 'ଉତ୍ତରାଧିକାରୀ ତଦନ୍ତ') },
    { icon: Search, label: t('Land Search', 'ଜମି ଖୋଜା') },
    { icon: CloudRain, label: t('Disaster Relief', 'ବିପର୍ଯ୍ୟୟ ସହାୟତା') },
  ];

  return (
    <main className="ri-app ri-signin relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-16">
      <button type="button" onClick={onToggleLanguage} aria-label={odia ? 'Switch to English' : 'ଓଡ଼ିଆକୁ ବଦଳାନ୍ତୁ'}
        className="ri-signin-lang absolute right-4 top-4 sm:right-6 sm:top-6">
        {odia ? 'English' : 'ଓଡ଼ିଆ'}
      </button>

      <section aria-labelledby="signin-title" className="ri-signin-card w-full max-w-md">
        <div className="flex flex-col items-center text-center">
          <span className="ri-signin-logo">
            <img src={import.meta.env.BASE_URL + 'ri-field-report.png'} alt="" width={64} height={64} className="rounded-2xl" />
          </span>
          <h1 id="signin-title" className="mt-5 text-[1.75rem] font-extrabold leading-tight tracking-tight">RI Field Report</h1>
          <p lang="or" className="mt-1 text-base font-semibold text-[#2c6847]">ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ କ୍ଷେତ୍ର ରିପୋର୍ଟ</p>
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-[#3f5c4a]">
            {t('Field enquiries, reports and office work for Revenue Inspectors, in one place.',
              'ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ କ୍ଷେତ୍ର ତଦନ୍ତ, ରିପୋର୍ଟ ଓ କାର୍ଯ୍ୟାଳୟ କାମ, ଗୋଟିଏ ସ୍ଥାନରେ।')}
          </p>
        </div>

        <ul aria-label={t('Workspaces', 'କାର୍ଯ୍ୟ ବିଭାଗ')} className="mt-6 grid grid-cols-2 gap-2">
          {features.map(({ icon: Icon, label }) => <li key={label} className="ri-signin-chip">
            <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-[#2c6847]" />
            <span className="min-w-0 leading-snug">{label}</span>
          </li>)}
        </ul>

        <button type="button" onClick={() => void signIn()} disabled={loading} className="ri-signin-google mt-7">
          <GoogleMark />
          <span>{loading ? t('Please wait…', 'ଅପେକ୍ଷା କରନ୍ତୁ…') : t('Sign in with Google', 'Google ସହ ସାଇନ୍ ଇନ୍')}</span>
        </button>
        {error && <p role="alert" className="mt-3 rounded-xl bg-red-50/90 px-3 py-2 text-center text-sm text-red-800">{error}</p>}

        <p className="mt-5 text-center text-xs leading-relaxed text-[#3f5c4a]">
          <Cloud aria-hidden="true" className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" />
          {t('All cases are kept only in the cloud, so they are on every device you sign in to.',
            'ସମସ୍ତ ମାମଲା କେବଳ କ୍ଲାଉଡ୍‌ରେ ରଖାଯାଏ, ତେଣୁ ଯେକୌଣସି ଡିଭାଇସରେ ସାଇନ୍ ଇନ୍ କଲେ ମିଳିବ।')}
        </p>
      </section>

      <p className="relative z-[1] mt-6 flex items-center gap-1.5 text-xs font-medium text-[#24553a]">
        <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
        {t('Only for authorised Revenue Inspector accounts', 'କେବଳ ଅନୁମୋଦିତ ରାଜସ୍ୱ ନିରୀକ୍ଷକ ଆକାଉଣ୍ଟ ପାଇଁ')}
      </p>
      <a href="privacy.html" className="relative z-[1] mt-2 text-xs font-medium text-[#24553a] underline">{t('Privacy policy', 'ଗୋପନୀୟତା ନୀତି')}</a>
    </main>
  );
}
