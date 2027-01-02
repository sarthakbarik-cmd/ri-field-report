import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { Settings } from 'lucide-react';
import type { RIProfile } from '../../../types';
import { useAuth } from '../../../lib/AuthContext';
import { db } from '../../../lib/firebase';
import { guardedLeave, useNavKey } from '../../../lib/navigation';
import { dispatchDate, watchDispatch } from '../../../services/dispatchRegister';
import type { DispatchEntry } from '../../../services/dispatchRegister';
import { knownSenders, inwardLabel, readIncomingText, watchIncoming } from '../../../services/incomingLetters';
import type { IncomingLetter } from '../../../services/incomingLetters';
import { watchDemarcations } from '../../../services/demarcations';
import type { Demarcation } from '../../../services/demarcations';
import { knownCategories, watchLetterFormats } from '../../../services/letterFormats';
import type { WorkSource } from '../../../services/workDeskHistory';
import { awaitedReplies, letterReplies } from '../../../utils/letterStatus';
import type { DeskTask } from '../../../utils/officeToday';
import { displayDate } from '../../../utils/reportSnapshot';
import { BackButton, Breadcrumbs } from '../../common/Navigation';
import { DispatchModule } from '../DispatchModule';
import type { DispatchReply } from '../DispatchModule';
import type { MakerRequest } from '../LetterFormats';
import type { DemarcationTarget } from '../OfficeDesk';
import { AddLetter } from './AddLetter';
import { DriveSettings, DriveWarning, useDriveScans } from './DriveScans';
import { ReceivedLetters } from './ReceivedLetters';
import { panel, plain, strong } from './styles';

export type LettersTab = 'received' | 'sent';
/** Where Letters opens: a tab, and a sent letter to show or the form to reserve a number. */
export type LettersTarget = { tab?: LettersTab; entry?: { year: string; number: number }; reserve?: boolean };
/** What Letters asks the writing screen to open: a reply, a sent letter to revise, or a letter to make a format from. */
export type WriteTarget = { reply?: DispatchReply; revise?: { year: string; number: number }; maker?: MakerRequest };

/** Letters: the register of received and sent letters. Nothing is written here. */
export function LettersWorkspace({ language, profile, target, onHome, onWrite, onOpenCaseReport, onOpenDemarcation }: {
  language: 'en' | 'or'; profile: RIProfile; target?: LettersTarget;
  onHome: () => void;
  onWrite: (target: WriteTarget) => void;
  /** Opens a finished case's report so its dispatch number can be given. */
  onOpenCaseReport: (source: WorkSource) => void;
  onOpenDemarcation: (target: DemarcationTarget) => void;
}) {
  const { user } = useAuth();
  const uid = user!.uid;
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const today = dispatchDate();
  const [tab, setTab] = useState<LettersTab>(target?.tab ?? 'received');
  const [entry, setEntry] = useState(target?.entry);
  const [reserve, setReserve] = useState(target?.reserve);
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  const [saved, setSaved] = useState<IncomingLetter>();
  const [letters, setLetters] = useState<IncomingLetter[]>();
  const [tasks, setTasks] = useState<DeskTask[]>();
  const [thisYear, setThisYear] = useState<DispatchEntry[]>();
  const [lastYear, setLastYear] = useState<DispatchEntry[]>();
  const [cases, setCases] = useState<Demarcation[]>();
  const [formatCategories, setFormatCategories] = useState<string[]>([]);
  const [error, setError] = useState('');
  const drive = useDriveScans(uid, t);
  useNavKey('letters.tab', tab, setTab);
  useNavKey('letters.add', adding, setAdding);

  useEffect(() => {
    const fail = (failure: Error) => setError(failure.message);
    const year = today.slice(0, 4);
    const stops = [
      watchIncoming(uid, setLetters, fail),
      onSnapshot(collection(db, 'users', uid, 'workDesk'), snapshot => setTasks(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as DeskTask)), fail),
      watchDispatch(uid, year, rows => setThisYear(rows), fail),
      // Replies sent in January can answer letters received in December.
      watchDispatch(uid, String(Number(year) - 1), rows => setLastYear(rows), fail),
      watchDemarcations(uid, setCases, fail),
      watchLetterFormats(uid, formats => setFormatCategories(formats.flatMap(format => format.category ?? [])), () => undefined),
    ];
    return () => stops.forEach(stop => stop());
  }, [uid, today]);

  const outgoing = useMemo(() => [...lastYear ?? [], ...thisYear ?? []], [lastYear, thisYear]);
  const replies = useMemo(() => letterReplies(outgoing), [outgoing]);
  const taskMap = useMemo(() => new Map((tasks ?? []).map(task => [task.id, task])), [tasks]);
  const awaited = useMemo(() => awaitedReplies(tasks ?? []), [tasks]);
  const caseByLetter = useMemo(() => new Map((cases ?? []).flatMap(item => item.incomingLetterId ? [[item.incomingLetterId, item] as const] : [])), [cases]);
  const categories = knownCategories((letters ?? []).map(letter => letter.category), formatCategories, outgoing.map(row => row.category));
  // A letter's state needs all of these: nothing is shown half-loaded.
  const ready = letters && tasks && thisYear && lastYear && cases;

  const openTab = (next: LettersTab) => guardedLeave(() => { setAdding(false); setSaved(undefined); setEntry(undefined); setReserve(false); setTab(next); });
  const openSent = (year: string, number: number) => { setEntry({ year, number }); setReserve(false); setTab('sent'); };
  const reply = (letter: IncomingLetter) => onWrite({ reply: { id: letter.id, subject: letter.subject,
    reference: `${letter.reference}${letter.letterDate ? `, dated ${displayDate(letter.letterDate)}` : ''}` } });
  const makeFormat = (letter: IncomingLetter) => void readIncomingText(uid, letter.id).then(text => {
    if (!text.trim()) return setError(t('This letter has no text copy to make a format from.', 'ଏହି ପତ୍ରର ପାଠ ନାହିଁ।'));
    const odia = (text.match(/[\u0B00-\u0B7F]/gu) ?? []).length >= (text.match(/[A-Za-z]/gu) ?? []).length;
    onWrite({ maker: { text, language: odia ? 'or' : 'en', madeFrom: `${t('Inward', 'ଆଗମ')} ${inwardLabel(letter) || letter.reference}` } });
  }, failure => setError(failure instanceof Error ? failure.message : String(failure)));

  const tabs: [LettersTab, string][] = [['received', t('Received', 'ପ୍ରାପ୍ତ')], ['sent', t('Sent', 'ପ୍ରେରିତ')]];
  return <section className="mx-auto max-w-[1440px] space-y-4 p-4 sm:p-6">
    <header className={panel + ' flex flex-wrap items-center justify-between gap-3 bg-emerald-50'}>
      <div className="flex min-w-0 items-center gap-3">
        <BackButton fallback={onHome} language={language} label={t('Home', 'ମୂଳ ପୃଷ୍ଠା')} />
        <div className="min-w-0">
          <Breadcrumbs crumbs={[{ label: t('Home', 'ମୂଳ ପୃଷ୍ଠା'), onClick: onHome }, { label: t('Letters', 'ପତ୍ର ପଞ୍ଜି'), onClick: () => openTab('received') },
            { label: tabs.find(([id]) => id === tab)![1] }]} />
          <h1 className="text-2xl font-bold text-emerald-950">{t('Letters', 'ପତ୍ର ପଞ୍ଜି')}</h1>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label={t('Letters sections', 'ପତ୍ର ପଞ୍ଜି ବିଭାଗ')} className="flex gap-1 rounded-xl bg-white/80 p-1">
          {tabs.map(([id, label]) => <button key={id} type="button" aria-current={tab === id ? 'page' : undefined}
            className={tab === id ? strong : 'rounded-lg px-3 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-100'} onClick={() => (tab !== id || adding) && openTab(id)}>{label}</button>)}
        </nav>
        <button type="button" className={plain + ' inline-flex items-center gap-1.5'} aria-expanded={settings} onClick={() => setSettings(!settings)}>
          <Settings aria-hidden="true" className="h-4 w-4" />{t('Settings', 'ସେଟିଂ')}</button>
      </div>
    </header>
    {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
    {settings && <DriveSettings uid={uid} drive={drive} t={t} />}
    {!settings && tab === 'received' && <DriveWarning drive={drive} t={t} onSettings={() => setSettings(true)} />}
    {drive.note && <p role="status" className="text-sm text-slate-700">{drive.note}</p>}
    {tab === 'received' && (adding ? <AddLetter uid={uid} t={t} senders={knownSenders(letters ?? [])} categories={categories} driveConnected={Boolean(drive.status?.connected)} onClose={() => guardedLeave(() => setAdding(false))} onSaved={(letter, file) => {
      setSaved(letter);
      setAdding(false);
      drive.setNote('');
      // The scan goes to Google Drive (or waits on this device); the letter is already saved either way.
      if (file) void drive.attach(letter.id, `${t('Inward', 'ଆଗମ')} ${inwardLabel(letter)}`, file)
        .catch(failure => drive.setNote(`${t('The scan could not be kept:', 'ସ୍କାନ ରଖାଗଲା ନାହିଁ:')} ${failure instanceof Error ? failure.message : String(failure)}`));
    }} /> : <>
      <button type="button" className={strong + ' !px-4 !py-2.5'} onClick={() => { setSaved(undefined); setAdding(true); }}>+ {t('Add received letter', 'ପ୍ରାପ୍ତ ପତ୍ର ଯୋଡ଼ନ୍ତୁ')}</button>
      {saved?.inward && <p role="status" data-saved-inward className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 font-semibold text-emerald-950">
        {t(`Saved as Inward No. ${inwardLabel(saved)}. Write this number on the paper letter.`, `ଆଗମ ସଂଖ୍ୟା ${inwardLabel(saved)} ରେ ସଂରକ୍ଷିତ। ଏହି ସଂଖ୍ୟା କାଗଜ ପତ୍ରରେ ଲେଖନ୍ତୁ।`)}</p>}
      {ready ? <ReceivedLetters uid={uid} t={t} letters={letters} tasks={taskMap} replies={replies} demarcations={caseByLetter} drive={drive}
        onReply={reply} onOpenSent={openSent} onDemarcation={onOpenDemarcation} onMakeFormat={makeFormat} />
        : !error && <p className="text-sm text-slate-600">{t('Loading letters…', 'ପତ୍ର ଲୋଡ୍ ହେଉଛି…')}</p>}
    </>)}
    {tab === 'sent' && <div key={entry ? `${entry.year}/${entry.number}` : 'sent'}>
      <DispatchModule embedded view="register" reserve={reserve} profile={profile} interfaceLanguage={language} initialEntry={entry} awaited={awaited}
        onOpenSource={onOpenCaseReport} onRevise={revise => onWrite({ revise })} onMakeFormat={maker => onWrite({ maker })} />
    </div>}
  </section>;
}
