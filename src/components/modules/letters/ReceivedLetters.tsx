import { useMemo, useState } from 'react';
import { changeIncomingDue, closePendingDriveLetter, inwardLabel, isFiled, markIncomingDone, MAX_INCOMING_TEXT, readIncomingText, setIncomingDone, updateIncomingText } from '../../../services/incomingLetters';
import type { IncomingLetter } from '../../../services/incomingLetters';
import { dispatchDate, parseDispatchStart } from '../../../services/dispatchRegister';
import type { Demarcation } from '../../../services/demarcations';
import { knownCategories } from '../../../services/letterFormats';
import { changeScanLink } from '../../../services/driveScans';
import { printIncomingText } from '../../../utils/incomingPrint';
import { byInboxOrder, isOlderOpen, letterStatus, searchText } from '../../../utils/letterStatus';
import type { LetterReply, LetterState, LetterStatus } from '../../../utils/letterStatus';
import type { DeskTask } from '../../../utils/officeToday';
import { displayDate } from '../../../utils/reportSnapshot';
import type { DriveScans } from './DriveScans';
import { field, LETTER_FILES, link, panel, plain, strong } from './styles';
import type { T } from './styles';

type Folder = 'all' | LetterState;
const PAGE = 50;
/** Letters filed before the Drive scans keep their text copy; newer ones have only the scan. */
const hasText = (row: IncomingLetter) => Boolean(row.inward && row.textSource && row.textSource !== 'none');
const isDemarcationLetter = (row: IncomingLetter) => /demarc|ସୀମା|ମାପ/iu.test(`${row.subject} ${row.category ?? ''} ${row.summary ?? ''}`);

const look: Record<LetterState, { row: string; word: string }> = {
  overdue: { row: 'border-l-rose-600 bg-rose-50', word: 'text-rose-800' },
  pending: { row: 'border-l-amber-500 bg-amber-50', word: 'text-amber-900' },
  done: { row: 'border-l-transparent bg-white text-slate-600', word: 'text-emerald-800' },
};

/** Letters › Received: the inbox. Overdue first, then pending, then done; opening a letter changes nothing. */
export function ReceivedLetters({ uid, t, letters, tasks, replies, demarcations, drive, onReply, onOpenSent, onDemarcation, onMakeFormat }: {
  uid: string; t: T;
  letters: IncomingLetter[];
  tasks: Map<string, DeskTask>;
  replies: Map<string, LetterReply>;
  /** Demarcation cases by the received letter they came from. */
  demarcations: Map<string, Demarcation>;
  drive: DriveScans;
  onReply: (letter: IncomingLetter) => void;
  onOpenSent: (year: string, number: number) => void;
  onDemarcation: (target: { caseId?: string; startLetterId?: string }) => void;
  onMakeFormat: (letter: IncomingLetter) => void;
}) {
  const today = dispatchDate();
  const [folder, setFolder] = useState<Folder>('all');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ year: '', category: '', from: '', to: '' });
  const [showFilters, setShowFilters] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [confirmOlder, setConfirmOlder] = useState(false);
  const [undo, setUndo] = useState<IncomingLetter>();

  const rows = useMemo(() => letters.map(letter => ({ letter, status: letterStatus(letter, {
    reply: replies.get(letter.id), task: tasks.get(`incoming-${letter.id}`), demarcation: demarcations.get(letter.id), today,
  }) })).sort(byInboxOrder), [letters, tasks, replies, demarcations, today]);
  const query = searchText(search.trim());
  const found = rows.filter(({ letter }) => (!filters.year || letter.received.startsWith(filters.year)) && (!filters.category || (letter.category?.trim() ?? '') === filters.category)
    && (!filters.from || letter.received >= filters.from) && (!filters.to || letter.received <= filters.to)
    && (!query || searchText([inwardLabel(letter), letter.subject, letter.sender, letter.reference, letter.summary].join(' ')).includes(query)));
  const count = (state: LetterState) => found.filter(row => row.status.state === state).length;
  const shown = folder === 'all' ? found : found.filter(row => row.status.state === folder);
  const older = rows.filter(row => isOlderOpen(row.letter, row.status, demarcations.has(row.letter.id), today));
  const olderOverdue = older.filter(row => row.status.state === 'overdue').length;
  const activeFilters = Object.values(filters).filter(Boolean).length;
  const years = [...new Set(letters.map(letter => letter.received.slice(0, 4)))].sort().reverse();

  async function run(task: () => Promise<unknown>, done = '') {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setUndo(undefined);
    try { await task(); setNotice(done); } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally { setBusy(false); }
  }
  const markDone = (letter: IncomingLetter) => void run(async () => { await setIncomingDone(uid, letter.id, today); setUndo(letter); },
    t(`Marked done: ${letter.subject.slice(0, 60)}`, `ସମ୍ପୂର୍ଣ୍ଣ ଚିହ୍ନିତ: ${letter.subject.slice(0, 60)}`));
  const undoDone = (letter: IncomingLetter) => void run(() => setIncomingDone(uid, letter.id, ''), t('The letter is open again.', 'ପତ୍ର ପୁଣି ବାକି ଅଛି।'));

  const folders: [Folder, string, number][] = [['all', t('All', 'ସମସ୍ତ'), found.length], ['pending', t('Pending', 'ବାକି'), count('pending')],
    ['overdue', t('Overdue', 'ବିଳମ୍ବ'), count('overdue')], ['done', t('Done', 'ସମ୍ପୂର୍ଣ୍ଣ'), count('done')]];
  const words: Record<LetterState, string> = { overdue: t('Overdue', 'ବିଳମ୍ବ'), pending: t('Pending', 'ବାକି'), done: t('Done', 'ସମ୍ପୂର୍ଣ୍ଣ') };

  return <section className={panel + ' space-y-3'} aria-label={t('Received letters', 'ପ୍ରାପ୍ତ ପତ୍ର')}>
    <div className="flex flex-wrap gap-2" role="group" aria-label={t('Folders', 'ଫୋଲ୍ଡର')}>
      {folders.map(([id, label, total]) => <button key={id} type="button" aria-pressed={folder === id} data-folder={id}
        className={`rounded-lg border px-3 py-1.5 text-sm font-semibold ${folder === id ? 'border-emerald-900 bg-emerald-900 text-white' : `border-emerald-900/20 bg-white ${id === 'overdue' && total ? 'text-rose-800' : 'text-emerald-950'}`}`}
        onClick={() => { setFolder(id); setLimit(PAGE); }}>{label} · {total}</button>)}
    </div>
    <div className="flex flex-wrap gap-2">
      <input type="search" className={field + ' !mt-0 min-w-0 flex-1'} value={search} aria-label={t('Search received letters', 'ପ୍ରାପ୍ତ ପତ୍ର ଖୋଜନ୍ତୁ')}
        placeholder={t('Search: sender, subject, letter no. or inward no.', 'ଖୋଜନ୍ତୁ: ପ୍ରେରକ, ବିଷୟ, ପତ୍ର ବା ଆଗମ ସଂଖ୍ୟା')} onChange={event => { setSearch(event.target.value); setLimit(PAGE); }} />
      <button type="button" className={plain} aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>{t('Filter', 'ଛାଣନ୍ତୁ')}{activeFilters ? ` · ${activeFilters}` : ''}</button>
    </div>
    {showFilters && <div className="grid gap-3 rounded-xl border border-emerald-900/15 bg-white p-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
      <label>{t('Year', 'ବର୍ଷ')}<select className={field} value={filters.year} onChange={event => setFilters({ ...filters, year: event.target.value })}>
        <option value="">{t('All years', 'ସମସ୍ତ ବର୍ଷ')}</option>{years.map(year => <option key={year}>{year}</option>)}</select></label>
      <label>{t('Category', 'ବର୍ଗ')}<select className={field} value={filters.category} onChange={event => setFilters({ ...filters, category: event.target.value })}>
        <option value="">{t('All categories', 'ସମସ୍ତ ବର୍ଗ')}</option>{knownCategories(letters.map(letter => letter.category)).map(category => <option key={category}>{category}</option>)}</select></label>
      <label>{t('Received from', 'ପ୍ରାପ୍ତି ତାରିଖଠାରୁ')}<input type="date" className={field} value={filters.from} onChange={event => setFilters({ ...filters, from: event.target.value })} /></label>
      <label>{t('Received to', 'ପ୍ରାପ୍ତି ତାରିଖ ପର୍ଯ୍ୟନ୍ତ')}<input type="date" className={field} value={filters.to} onChange={event => setFilters({ ...filters, to: event.target.value })} /></label>
      {activeFilters > 0 && <button type="button" className={link + ' justify-self-start'} onClick={() => setFilters({ year: '', category: '', from: '', to: '' })}>{t('Clear filters', 'ଛାଣ ହଟାନ୍ତୁ')}</button>}
    </div>}
    {older.length > 0 && <div data-older-letters className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-900/15 bg-white p-3 text-sm">
      {confirmOlder ? <>
        <span>{t(`Mark ${older.length} older letter(s) as done${olderOverdue ? `, ${olderOverdue} of them overdue` : ''}? Each one can be undone.`, `${older.length}ଟି ପୁରୁଣା ପତ୍ର ସମ୍ପୂର୍ଣ୍ଣ ଚିହ୍ନିତ କରିବେ${olderOverdue ? ` (${olderOverdue}ଟି ବିଳମ୍ବିତ)` : ''}? ପ୍ରତ୍ୟେକକୁ ଫେରାଇ ହେବ।`)}</span>
        <button type="button" className={strong} disabled={busy} onClick={() => void run(async () => { await markIncomingDone(uid, older.map(({ letter }) => ({ id: letter.id, hasRow: tasks.has(`incoming-${letter.id}`) })), today); setConfirmOlder(false); },
          t(`${older.length} older letter(s) marked done.`, `${older.length}ଟି ପୁରୁଣା ପତ୍ର ସମ୍ପୂର୍ଣ୍ଣ ଚିହ୍ନିତ।`))}>{t('Yes, mark done', 'ହଁ, ଚିହ୍ନିତ କରନ୍ତୁ')}</button>
        <button type="button" className={plain} disabled={busy} onClick={() => setConfirmOlder(false)}>{t('No', 'ନା')}</button>
      </> : <>
        <span>{t(`${older.length} letter(s) saved earlier are still open.`, `ପୂର୍ବରୁ ସଂରକ୍ଷିତ ${older.length}ଟି ପତ୍ର ବାକି ଦେଖାଯାଉଛି।`)}</span>
        <button type="button" className={plain} onClick={() => setConfirmOlder(true)}>{t('Mark older letters as done', 'ପୁରୁଣା ପତ୍ର ସମ୍ପୂର୍ଣ୍ଣ ଚିହ୍ନିତ କରନ୍ତୁ')}</button>
      </>}
    </div>}
    {notice && <p role="status" className="text-sm">{notice} {undo && <button type="button" className={link + ' font-semibold'} disabled={busy} onClick={() => undoDone(undo)}>{t('Undo', 'ଫେରାନ୍ତୁ')}</button>}</p>}
    {!letters.length ? <p className="py-6 text-center text-sm text-slate-600">{t('No received letters yet. Press "Add received letter" to start.', 'ଏପର୍ଯ୍ୟନ୍ତ ପ୍ରାପ୍ତ ପତ୍ର ନାହିଁ। "ପ୍ରାପ୍ତ ପତ୍ର ଯୋଡ଼ନ୍ତୁ" ଦବାନ୍ତୁ।')}</p>
      : !shown.length && <p className="py-6 text-center text-sm text-slate-600">{query || activeFilters ? t('No letter matches.', 'କୌଣସି ପତ୍ର ମେଳ ଖାଉନାହିଁ।') : t('Nothing here.', 'ଏଠାରେ କିଛି ନାହିଁ।')}</p>}
    <ul className="space-y-1.5">{shown.slice(0, limit).map(({ letter, status }) => {
      const open = openId === letter.id;
      return <li key={letter.id} data-letter-row={status.state} className={`rounded-xl border border-l-4 border-emerald-900/15 ${look[status.state].row}`}>
        <button type="button" aria-expanded={open} className="grid w-full gap-x-3 gap-y-0.5 px-3 py-2.5 text-left sm:grid-cols-[minmax(0,1fr)_auto]" onClick={() => setOpenId(open ? '' : letter.id)}>
          <span className={`min-w-0 break-words ${status.state === 'done' ? '' : 'font-semibold text-slate-900'}`}>{letter.subject || t('(no subject)', '(ବିଷୟ ନାହିଁ)')}</span>
          <span className={`text-sm font-semibold sm:text-right ${look[status.state].word}`}>{words[status.state]}{status.state !== 'done' && status.due
            ? <span className="font-normal"> · {t('due', 'ଶେଷ')} {displayDate(status.due)}</span> : ''}</span>
          <span className="min-w-0 break-words text-sm text-slate-600">{[letter.sender, letter.inward && `${t('Inward', 'ଆଗମ')} ${inwardLabel(letter)}`, displayDate(letter.received)].filter(Boolean).join(' · ')}</span>
          {letter.category && <span className="text-xs text-slate-600 sm:text-right">{letter.category}</span>}
        </button>
        {open && <Details {...{ uid, t, letter, status, busy, run, drive, onReply, onOpenSent, onDemarcation, onMakeFormat }} reply={replies.get(letter.id)} demarcation={demarcations.get(letter.id)}
          onDone={() => markDone(letter)} onUndo={() => undoDone(letter)} />}
      </li>;
    })}</ul>
    {shown.length > limit && <button type="button" className={plain} onClick={() => setLimit(limit + PAGE)}>{t(`Show more (${shown.length - limit} left)`, `ଆହୁରି ଦେଖାନ୍ତୁ (${shown.length - limit} ବାକି)`)}</button>}
  </section>;
}

function Details({ uid, t, letter, status, reply, demarcation, busy, run, drive, onDone, onUndo, onReply, onOpenSent, onDemarcation, onMakeFormat }: {
  uid: string; t: T; letter: IncomingLetter; status: LetterStatus; reply?: LetterReply; demarcation?: Demarcation;
  busy: boolean; run: (task: () => Promise<unknown>, done?: string) => Promise<void>; drive: DriveScans;
  onDone: () => void; onUndo: () => void;
  onReply: (letter: IncomingLetter) => void;
  onOpenSent: (year: string, number: number) => void;
  onDemarcation: (target: { caseId?: string; startLetterId?: string }) => void;
  onMakeFormat: (letter: IncomingLetter) => void;
}) {
  const [due, setDue] = useState<string>();
  const [more, setMore] = useState(false);
  const [text, setText] = useState<{ value: string; editing?: string }>();
  const [paper, setPaper] = useState('');
  const waiting = drive.waiting.some(item => item.letterId === letter.id);
  const facts: [string, string | undefined][] = [
    [t('Letter no.', 'ପତ୍ର ସଂଖ୍ୟା'), letter.reference], [t('Letter date', 'ପତ୍ର ତାରିଖ'), letter.letterDate && displayDate(letter.letterDate)],
    [t('Received', 'ପ୍ରାପ୍ତି'), displayDate(letter.received)],
    [t('Due', 'ଶେଷ ତାରିଖ'), status.due ? `${displayDate(status.due)}${letter.dueAuto ? ` (${t('7 working days', '୭ କାର୍ଯ୍ୟ ଦିବସ')})` : ''}` : letter.infoOnly ? t('For information only', 'କେବଳ ସୂଚନା ପାଇଁ') : ''],
    ...(letter.dates ?? []).map((item): [string, string] => [item.title, [displayDate(item.date), item.time, item.place].filter(Boolean).join(' · ')]),
  ];
  const doneText = status.doneBy === 'reply' && reply ? t(`Replied by dispatch no. ${reply.number}/${reply.year} on ${displayDate(reply.date)}.`, `ପ୍ରେରଣ ସଂଖ୍ୟା ${reply.number}/${reply.year} ଦ୍ୱାରା ${displayDate(reply.date)}ରେ ଉତ୍ତର ଦିଆଗଲା।`)
    : status.doneBy === 'case' ? t(`Demarcation report uploaded on ${displayDate(status.doneOn ?? '')}.`, `ସୀମା ନିର୍ଦ୍ଧାରଣ ପ୍ରତିବେଦନ ${displayDate(status.doneOn ?? '')}ରେ ଅପଲୋଡ ହେଲା।`)
    : status.doneBy === 'marked' ? t(`Marked done on ${displayDate(status.doneOn ?? '')}.`, `${displayDate(status.doneOn ?? '')}ରେ ସମ୍ପୂର୍ଣ୍ଣ ଚିହ୍ନିତ।`) : '';
  const openDone = status.state !== 'done';
  const hasMore = Boolean(letter.scan) || hasText(letter) || !isFiled(letter);

  return <div className="space-y-3 border-t border-emerald-900/10 px-3 py-3 text-sm text-slate-900" data-letter-open>
    <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">{facts.filter(([, value]) => value).map(([label, value], index) =>
      <div key={index} className="flex flex-wrap gap-x-2"><dt className="text-slate-600">{label}:</dt><dd className="min-w-0 break-words">{value}</dd></div>)}</dl>
    {letter.summary && <p>{letter.summary}</p>}
    {letter.unclear && <p className="text-amber-900">{t('Some details are marked [unclear]: check them against the paper.', 'କିଛି ବିବରଣୀ [unclear] ଚିହ୍ନିତ: କାଗଜ ସହ ମିଳାନ୍ତୁ।')}</p>}
    {doneText && <p className="text-emerald-900">{doneText}</p>}
    {demarcation && openDone && <p>{t('Stays open until its demarcation case is finished.', 'ଏହାର ସୀମା ନିର୍ଦ୍ଧାରଣ ମାମଲା ଶେଷ ହେବା ପର୍ଯ୍ୟନ୍ତ ବାକି ରହିବ।')}</p>}
    <div className="flex flex-wrap items-center gap-2">
      {demarcation ? <button type="button" className={openDone ? strong : plain} onClick={() => onDemarcation({ caseId: demarcation.id })}>{t('Open demarcation case', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ମାମଲା ଖୋଲନ୍ତୁ')}</button>
        : openDone && letter.inward && isDemarcationLetter(letter) && <button type="button" className={strong} disabled={busy} onClick={() => onDemarcation({ startLetterId: letter.id })}>{t('Start demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ଆରମ୍ଭ')}</button>}
      {reply ? <button type="button" className={plain} onClick={() => onOpenSent(reply.year, reply.number)}>{t('Open the reply', 'ଉତ୍ତର ଖୋଲନ୍ତୁ')}</button>
        : isFiled(letter) && letter.reference.trim() && <button type="button" className={openDone && !demarcation ? strong : plain} disabled={busy} onClick={() => onReply(letter)}>{t('Reply', 'ଉତ୍ତର ଲେଖନ୍ତୁ')}</button>}
      {openDone && !demarcation && <button type="button" className={plain} disabled={busy} onClick={onDone}>{t('Mark done', 'ସମ୍ପୂର୍ଣ୍ଣ କରନ୍ତୁ')}</button>}
      {!demarcation && !reply && !openDone && <button type="button" className={plain} disabled={busy} onClick={onUndo}>{t('Undo: open again', 'ଫେରାନ୍ତୁ: ପୁଣି ବାକି')}</button>}
      {letter.scan?.shared && <a href={letter.scan.url} target="_blank" rel="noreferrer" className={plain} data-view-scan>{t('View scan', 'ସ୍କାନ ଦେଖନ୍ତୁ')}</a>}
      {!letter.inward && letter.file && <a href={letter.file.url} target="_blank" rel="noreferrer" className={plain}>{t('Open in Google Drive', 'Google Drive ରେ ଖୋଲନ୍ତୁ')}</a>}
      {!letter.scan && waiting && <span className="text-xs text-amber-900">{t('Scan waiting for Drive', 'ସ୍କାନ Drive ପାଇଁ ଅପେକ୍ଷାରେ')}</span>}
      {letter.inward && !letter.scan && !waiting && <label className={plain + ' cursor-pointer'}>{t('Attach scan', 'ସ୍କାନ ଯୋଡ଼ନ୍ତୁ')}
        <input type="file" className="sr-only" accept={LETTER_FILES} disabled={drive.busy} onChange={event => {
          const selected = event.target.files?.[0];
          event.target.value = '';
          if (selected) void drive.run(() => drive.attach(letter.id, `${t('Inward', 'ଆଗମ')} ${inwardLabel(letter)}`, selected));
        }} /></label>}
      {openDone && isFiled(letter) && due === undefined && <button type="button" className={plain} disabled={busy} onClick={() => setDue(status.due)}>{status.due ? t('Change due date', 'ଶେଷ ତାରିଖ ବଦଳାନ୍ତୁ') : t('Add a due date', 'ଶେଷ ତାରିଖ ଦିଅନ୍ତୁ')}</button>}
      {hasMore && <button type="button" className={plain} aria-expanded={more} onClick={() => setMore(!more)}>{t('More', 'ଅଧିକ')}</button>}
    </div>
    {due !== undefined && openDone && <form className="flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault();
      void run(async () => { await changeIncomingDue(uid, letter.id, due); setDue(undefined); }, t('Due date saved. The calendar shows it too.', 'ଶେଷ ତାରିଖ ସଂରକ୍ଷିତ। କ୍ୟାଲେଣ୍ଡରରେ ମଧ୍ୟ ଦେଖାଯିବ।')); }}>
      <label>{t('Due date', 'ଶେଷ ତାରିଖ')}<input type="date" required className={field} value={due} min={letter.received} disabled={busy} onChange={event => setDue(event.target.value)} /></label>
      <button type="submit" className={strong} disabled={busy}>{t('Save', 'ସଂରକ୍ଷଣ')}</button>
      <button type="button" className={plain} disabled={busy} onClick={() => setDue(undefined)}>{t('Cancel', 'ବାତିଲ')}</button>
    </form>}
    {more && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2">
      {letter.scan && <button type="button" className={plain} disabled={drive.busy} onClick={() => void drive.run(() => changeScanLink(letter.id, letter.scan!.shared ? 'stop' : 'new'),
        letter.scan!.shared ? t('Link stopped: the old link no longer opens the scan.', 'ଲିଙ୍କ ବନ୍ଦ: ପୁରୁଣା ଲିଙ୍କ ଆଉ ଖୋଲିବ ନାହିଁ।') : t('New link made.', 'ନୂଆ ଲିଙ୍କ ତିଆରି ହେଲା।'))}>
        {letter.scan.shared ? t('Stop scan link', 'ସ୍କାନ ଲିଙ୍କ ବନ୍ଦ') : t('Make a new scan link', 'ନୂଆ ସ୍କାନ ଲିଙ୍କ')}</button>}
      {letter.scan?.shared && <button type="button" className={plain} disabled={drive.busy} onClick={() => window.confirm(t('Make a new link? The old link will stop opening the scan.', 'ନୂଆ ଲିଙ୍କ କରିବେ? ପୁରୁଣା ଲିଙ୍କ ଆଉ ଖୋଲିବ ନାହିଁ।'))
        && void drive.run(() => changeScanLink(letter.id, 'new'), t('New link made.', 'ନୂଆ ଲିଙ୍କ ତିଆରି ହେଲା।'))}>{t('New scan link', 'ନୂଆ ସ୍କାନ ଲିଙ୍କ')}</button>}
      {hasText(letter) && <>
        <button type="button" className={plain} disabled={busy} onClick={() => text ? setText(undefined) : void run(async () => setText({ value: await readIncomingText(uid, letter.id) }))}>
          {text ? t('Hide text', 'ପାଠ୍ୟ ଲୁଚାନ୍ତୁ') : t('View text', 'ପାଠ୍ୟ ଦେଖନ୍ତୁ')}</button>
        <button type="button" className={plain} disabled={busy} onClick={() => void run(() => printIncomingText(uid, letter, text?.value))}>{t('Print text copy', 'ପାଠ୍ୟ ପ୍ରତି ପ୍ରିଣ୍ଟ')}</button>
        <button type="button" className={plain} disabled={busy} onClick={() => onMakeFormat(letter)}>{t('Use as format', 'ନମୁନା ଭାବେ ବ୍ୟବହାର')}</button>
      </>}
      {!isFiled(letter) && <>
        <p className="w-full">{t('This Drive upload never finished. It can be given an inward number with no copy.', 'ଏହି Drive ଅପଲୋଡ୍ ଶେଷ ହୋଇନଥିଲା। କପି ବିନା ଆଗମ ସଂଖ୍ୟା ଦିଆଯାଇପାରିବ।')}</p>
        <label>{t(`Last paper inward number of ${letter.received.slice(0, 4)}, if asked`, `${letter.received.slice(0, 4)}ର ଶେଷ କାଗଜ ଆଗମ ସଂଖ୍ୟା, ମାଗିଲେ`)}<input className={field} inputMode="numeric" value={paper} onChange={event => setPaper(event.target.value)} /></label>
        <button type="button" className={plain} disabled={busy} onClick={() => void run(() => closePendingDriveLetter(uid, letter, paper.trim() ? parseDispatchStart(paper) : null))}>{t('Mark as filed without copy', 'କପି ବିନା ସଂରକ୍ଷିତ ଚିହ୍ନିତ')}</button>
      </>}
    </div>}
    {more && text && <div className="space-y-2">
      <p className="text-xs text-slate-600">{letter.textSource === 'gemini' ? t('Machine transcription: check against the paper letter.', 'ଯନ୍ତ୍ର ଲିପ୍ୟନ୍ତର: କାଗଜ ପତ୍ର ସହ ମିଳାନ୍ତୁ।') : t('Typed text copy.', 'ଟାଇପ୍ କରାଯାଇଥିବା ପାଠ୍ୟ।')}</p>
      {text.editing === undefined ? <>
        <div className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-white p-3">{(text.value || t('(empty)', '(ଖାଲି)')).split(/(\[unclear\])/).map((part, index) =>
          part === '[unclear]' ? <mark key={index} className="bg-amber-200">[unclear]</mark> : part)}</div>
        <button type="button" className={plain} disabled={busy} onClick={() => setText({ ...text, editing: text.value })}>{t('Correct text', 'ପାଠ୍ୟ ସଂଶୋଧନ')}</button>
      </> : <>
        <textarea className={field} rows={12} maxLength={MAX_INCOMING_TEXT} value={text.editing} disabled={busy} onChange={event => setText({ ...text, editing: event.target.value })} />
        <div className="flex gap-2">
          <button type="button" className={strong} disabled={busy} onClick={() => void run(async () => { const next = (text.editing ?? '').trim(); await updateIncomingText(uid, letter, next); setText({ value: next }); })}>{t('Save text', 'ପାଠ୍ୟ ସଂରକ୍ଷଣ')}</button>
          <button type="button" className={plain} disabled={busy} onClick={() => setText({ value: text.value })}>{t('Cancel', 'ବାତିଲ')}</button>
        </div>
      </>}
    </div>}
  </div>;
}
