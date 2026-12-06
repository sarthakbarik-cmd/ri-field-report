import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { useAuth } from '../../lib/AuthContext';
import { db } from '../../lib/firebase';

const calendarOrigin = 'https://calendar.shopodisha.in';
const isDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

export function WorkDeskCalendarConnection() {
  const { user, loading, login } = useAuth();
  const uid = user?.uid;
  const [approvedUid, setApprovedUid] = useState<string>();
  const [status, setStatus] = useState('');
  const connected = Boolean(uid && uid === approvedUid);
  const opener = window.opener as Window | null;

  useEffect(() => {
    if (!opener || !uid || !connected) return;
    const send = (items: unknown[]) => opener.postMessage({ type: 'ri-work-desk-calendar', items }, calendarOrigin);
    const unsubscribe = onSnapshot(collection(db, 'users', uid, 'workDesk'), snapshot => {
      const items = snapshot.docs.flatMap(entry => {
        const item = entry.data();
        if (item.dispatchCancelled || (item.kind !== 'task' && item.kind !== 'grievance')) return [];
        const scheduled = isDate(item.scheduled) ? item.scheduled : '';
        const due = isDate(item.due) ? item.due : '';
        const completed = isDate(item.completed) ? item.completed : '';
        return [{ kind: item.kind, scheduled, due, completed }];
      });
      send(items);
      setStatus('Connected. Keep this window open for live updates.');
    }, () => {
      opener.postMessage({ type: 'ri-work-desk-calendar-error' }, calendarOrigin);
      setStatus('Could not read Work Desk. Disconnect and try again.');
    });
    const disconnect = () => opener.postMessage({ type: 'ri-work-desk-calendar-disconnected' }, calendarOrigin);
    window.addEventListener('pagehide', disconnect);
    return () => {
      unsubscribe();
      disconnect();
      window.removeEventListener('pagehide', disconnect);
    };
  }, [opener, uid, connected]);

  return <section className="mx-auto my-10 max-w-lg space-y-4 rounded-2xl border bg-white p-6">
    <h1 className="text-xl font-bold">Connect Work Desk to Odisha Calendar</h1>
    <p>Share scheduled dates, deadlines and completion status with the Odisha Calendar tab that opened this window.</p>
    {!opener ? <p>Open this connection from Odisha Calendar.</p>
      : loading ? <p>Checking RI Field Report sign-in…</p>
        : !uid ? <button type="button" className="rounded-lg border px-3 py-2" onClick={() => {
          void login().catch(() => setStatus('Sign-in did not complete. Try again.'));
        }}>Sign in to RI Field Report</button>
          : <button type="button" className="rounded-lg border px-3 py-2" onClick={() => {
            setApprovedUid(connected ? undefined : uid);
            setStatus(connected ? 'Disconnected.' : 'Connecting…');
          }}>{connected ? 'Disconnect' : 'Share Work Desk view'}</button>}
    {status && <p role="status">{status}</p>}
  </section>;
}
