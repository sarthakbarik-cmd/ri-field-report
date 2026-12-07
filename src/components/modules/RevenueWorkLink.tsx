import { useEffect, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';

const api = 'https://asia-south1-osrfoa-b23ae.cloudfunctions.net/revenueCalendar';

export function RevenueWorkLink({ code }: { code: string }) {
  const { user, loading, login } = useAuth();
  const [review, setReview] = useState<{ uid: string; email: string }>();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    if (!user || !code) return;
    const controller = new AbortController();
    setStatus('Checking the calendar account…');
    void (async () => {
      try {
        const token = await user.getIdToken();
        const result = await request(token, 'review', code, controller.signal);
        if (!controller.signal.aborted) {
          setReview({ uid: user.uid, email: result.calendarEmail });
          setStatus('');
        }
      } catch (error) { if (!controller.signal.aborted) setStatus(message(error)); }
    })();
    return () => controller.abort();
  }, [user, code]);

  async function approve() {
    if (!user || review?.uid !== user.uid || busy) return;
    setBusy(true);
    setStatus('');
    try {
      await request(await user.getIdToken(), 'approve', code);
      setComplete(true);
      history.replaceState(null, '', '/#revenue-work-connected');
      setStatus('Linked. Return to Odisha Calendar to view Revenue Work.');
    } catch (error) { setStatus(message(error)); }
    finally { setBusy(false); }
  }

  return <main className="mx-auto my-10 max-w-lg space-y-4 rounded-2xl border bg-white p-6">
    <h1 className="text-xl font-bold">Connect Revenue Work to Odisha Calendar</h1>
    <p>Share calendar display titles, scheduled dates, deadlines and completion status with the calendar account shown below.</p>
    {loading ? <p>Checking RI Field Report sign-in…</p> : !user ? <button className="rounded-lg border p-2" type="button"
      onClick={() => void login().catch(error => setStatus(message(error)))}>Sign in to RI Field Report</button>
      : !complete && review?.uid === user.uid && <>
        <p>RI Field Report account: <strong>{user.email}</strong></p>
        <p>Odisha Calendar account: <strong>{review.email}</strong></p>
        <button type="button" disabled={busy} className="rounded-lg border p-2" onClick={() => void approve()}>Link accounts</button>
      </>}
    {status && <p role="status">{status}</p>}
    <a className="underline" href="https://calendar.shopodisha.in/#revenue-work">Return to Odisha Calendar</a>
  </main>;
}

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Could not complete the connection.';
}

async function request(token: string, action: 'review' | 'approve', code: string, signal?: AbortSignal) {
  const response = await fetch(api, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, code }), signal,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Revenue Work is unavailable.');
  return data;
}
