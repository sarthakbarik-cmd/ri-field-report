import { Fragment, useEffect, useState } from 'react';
import type { RIProfile } from '../../types';
import { deleteLetterFormat, knownCategories, saveLetterFormat, updateFormatDetails, watchLetterFormats } from '../../services/letterFormats';
import type { LetterFormat } from '../../services/letterFormats';
import { odiaProfileLabels } from '../../utils/profileOdia';
import { displayDate } from '../../utils/reportSnapshot';
import { FormatMaker, TemplateText } from './LetterFormats';
import type { MakerRequest } from './LetterFormats';

const panel = 'rounded-2xl border border-emerald-900/15 bg-[#fffdf7] p-4 shadow-sm';
const field = 'mt-1 w-full rounded-lg border border-emerald-900/20 bg-white px-2 py-1.5 text-sm';
const outline = 'rounded-lg border border-emerald-900/20 px-3 py-1.5 text-sm disabled:opacity-50';
const strong = 'rounded-lg bg-emerald-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50';

/**
 * Office Desk → Formats: every format the RI made, by category, each with its preview, the letter it came from and
 * how often it was used. Use opens Compose with it; Refine reopens the maker; issued letters never change.
 */
export function FormatsTab({ uid, language, profile, request, onRequest, onUse }: {
  uid: string;
  language: 'en' | 'or';
  profile: RIProfile;
  /** A letter sent here by "Use as format" (or a format to refine). */
  request?: MakerRequest;
  onRequest: (request?: MakerRequest) => void;
  onUse: (format: LetterFormat) => void;
}) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const [formats, setFormats] = useState<LetterFormat[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string; category: string }>();
  const [deleting, setDeleting] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => watchLetterFormats(uid, rows => { setFormats(rows); setLoaded(true); }, error => setNotice(error.message)), [uid]);

  const villages = profile.jurisdiction?.villages.map(village => village.name) ?? [];
  const odiaNames = odiaProfileLabels(profile);
  const places = [profile.tahasil, profile.riCircle, profile.district, odiaNames.tahasil, odiaNames.circle, odiaNames.district].filter((name): name is string => Boolean(name?.trim()));
  const categories = knownCategories(formats.map(format => format.category));
  const query = search.trim().toLowerCase();
  const shown = formats.filter(format => !query || `${format.name} ${format.category ?? ''}`.toLowerCase().includes(query));
  const groups = [...new Set(shown.map(format => format.category?.trim() || ''))].sort((a: string, b: string) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b));

  async function run(action: () => Promise<unknown>, done: string) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      await action();
      setNotice(done);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }
  const save = (format: Omit<LetterFormat, 'id' | 'savedAt'>, replaces?: LetterFormat) => void run(async () => {
    // Refining keeps the use count; letters already issued keep their own text.
    await saveLetterFormat(uid, { ...replaces, ...format, id: replaces?.id ?? crypto.randomUUID(), savedAt: new Date().toISOString() });
    onRequest(undefined);
  }, t(`Format "${format.name}" saved.`, `"${format.name}" ନମୁନା ସଂରକ୍ଷିତ।`));

  if (request) return <Fragment key={request.editing?.id ?? request.madeFrom ?? 'new'}><FormatMaker request={request} villages={villages} places={places} existing={formats}
    categories={categories} t={t} busy={busy} onSave={save} onClose={() => onRequest(undefined)} /></Fragment>;

  return <section className={panel + ' space-y-3'} aria-labelledby="formats-heading" data-formats-tab>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 id="formats-heading" className="text-xl font-semibold">{t('Formats', 'ନମୁନା')}{loaded ? ` · ${formats.length}` : ''}</h2>
        <p className="text-sm text-slate-700">{t('Made from your own letters: use "Use as format" on a letter in Letters › Sent, or on an older received letter that has its text.',
          'ଆପଣଙ୍କ ପତ୍ରରୁ ତିଆରି: ପତ୍ର ପଞ୍ଜି › ପ୍ରେରିତରେ (ବା ପାଠ ଥିବା ପୁରୁଣା ପ୍ରାପ୍ତ ପତ୍ରରେ) "ନମୁନା ଭାବେ ବ୍ୟବହାର" ଦବାନ୍ତୁ।')}</p>
      </div>
      <input className="h-9 w-full rounded-lg border border-emerald-900/20 px-2 text-sm sm:w-64" type="search" value={search} aria-label={t('Search formats', 'ନମୁନା ଖୋଜନ୍ତୁ')}
        placeholder={t('Search formats', 'ନମୁନା ଖୋଜନ୍ତୁ')} onChange={event => setSearch(event.target.value)} />
    </div>
    {notice && <p role="status" className="text-sm text-slate-700">{notice}</p>}
    {loaded && !formats.length && <p className="text-sm text-slate-600">{t('No formats yet.', 'ଏପର୍ଯ୍ୟନ୍ତ ନମୁନା ନାହିଁ।')}</p>}
    {formats.length > 0 && !shown.length && <p className="text-sm text-slate-600">{t('No format matches.', 'କୌଣସି ନମୁନା ମେଳ ଖାଉନାହିଁ।')}</p>}
    {groups.map(category => <section key={category || '-'} className="space-y-1">
      <h3 className="text-sm font-semibold text-slate-700">{category || t('No category', 'ବର୍ଗ ନାହିଁ')}</h3>
      <ul className="divide-y rounded-xl border border-emerald-900/15 bg-white">{shown.filter(format => (format.category?.trim() || '') === category).map(format => <li key={format.id} className="space-y-2 p-3" data-format-row={format.name}>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="min-w-0 flex-1 text-left" aria-expanded={open === format.id} onClick={() => setOpen(open === format.id ? '' : format.id)}>
            <span className="font-medium">{format.name}</span>
            <span className="ml-2 rounded border px-1 text-xs">{format.language === 'or' ? 'ଓଡ଼ିଆ' : 'English'}</span>
            <span className="block text-xs text-slate-600">{[format.madeFrom && `${t('From', 'ଉତ୍ସ')} ${format.madeFrom}`,
              t(`${format.fields.length} blanks`, `${format.fields.length}ଟି ଖାଲି`),
              format.uses ? t(`used ${format.uses}×`, `${format.uses} ଥର ବ୍ୟବହୃତ`) : t('not used yet', 'ବ୍ୟବହୃତ ହୋଇନାହିଁ'),
              format.lastUsed && `${t('last', 'ଶେଷ')} ${displayDate(format.lastUsed.slice(0, 10))}`].filter(Boolean).join(' · ')}</span>
          </button>
          <button type="button" className={strong} disabled={busy} onClick={() => onUse(format)}>{t('Use', 'ବ୍ୟବହାର')}</button>
          <button type="button" className={outline} disabled={busy} onClick={() => onRequest({ text: '', language: format.language, editing: format })}>{t('Refine', 'ସଂଶୋଧନ')}</button>
          <button type="button" className={outline} disabled={busy} onClick={() => setRenaming({ id: format.id, name: format.name, category: format.category ?? '' })}>{t('Rename / category', 'ନାମ / ବର୍ଗ')}</button>
          <button type="button" className={outline} disabled={busy} onClick={() => setDeleting(format.id)}>{t('Delete', 'ବିଲୋପ')}</button>
        </div>
        {renaming?.id === format.id && <form className="grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end" onSubmit={event => {
          event.preventDefault();
          if (!renaming.name.trim()) return setNotice(t('Name the format.', 'ନମୁନାର ନାମ ଦିଅନ୍ତୁ।'));
          void run(() => updateFormatDetails(uid, format, renaming), t('Saved.', 'ସଂରକ୍ଷିତ।')).then(() => setRenaming(undefined));
        }}>
          <label className="text-sm">{t('Name', 'ନାମ')}<input className={field} value={renaming.name} maxLength={60} onChange={event => setRenaming({ ...renaming, name: event.target.value })} /></label>
          <label className="text-sm">{t('Category', 'ବର୍ଗ')}<input className={field} list="formats-categories" value={renaming.category} maxLength={40} onChange={event => setRenaming({ ...renaming, category: event.target.value })} /></label>
          <button className={strong} disabled={busy}>{t('Save', 'ସଂରକ୍ଷଣ')}</button>
          <button type="button" className={outline} onClick={() => setRenaming(undefined)}>{t('Cancel', 'ବାତିଲ')}</button>
        </form>}
        {deleting === format.id && <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-rose-50 p-2 text-sm">
          {t(`Delete "${format.name}"? Letters already issued from it stay as they are.`, `"${format.name}" ବିଲୋପ କରିବେ? ଜାରି ହୋଇଥିବା ପତ୍ର ବଦଳିବ ନାହିଁ।`)}
          <button type="button" className={strong} disabled={busy} onClick={() => void run(() => deleteLetterFormat(uid, format.id), t('Format deleted.', 'ନମୁନା ବିଲୋପ ହେଲା।')).then(() => setDeleting(''))}>{t('Yes, delete', 'ହଁ, ବିଲୋପ')}</button>
          <button type="button" className={outline} onClick={() => setDeleting('')}>{t('No', 'ନା')}</button>
        </div>}
        {open === format.id && <TemplateText text={format.text} odia={format.language === 'or'} />}
      </li>)}</ul>
    </section>)}
    <datalist id="formats-categories">{categories.map(option => <option key={option} value={option} />)}</datalist>
  </section>;
}
