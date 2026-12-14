import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, ExternalLink, ImageUp, QrCode, X } from 'lucide-react';
import type { DeathCertificateCheck } from '../../types';

/**
 * Checks a death certificate against the official Civil Registration System (CRS). The RI scans the
 * certificate's QR code (camera, or a photo where the browser cannot use the camera for this); a link to the
 * official CRS site opens the record for the RI to compare name, date of death and registration number.
 * The app does not read the CRS site itself. Older certificates without a QR code get a manual check with a note.
 */

/** The official CRS site (Office of the Registrar General of India). */
export function isOfficialCrsUrl(text: string) {
  try {
    const url = new URL(text.trim());
    return url.protocol === 'https:' && (url.hostname === 'crsorgi.gov.in' || url.hostname.endsWith('.crsorgi.gov.in'));
  } catch {
    return false;
  }
}

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };
function nativeDetector(): Detector | undefined {
  const Native = (globalThis as unknown as { BarcodeDetector?: new (options: { formats: string[] }) => Detector }).BarcodeDetector;
  try { return Native ? new Native({ formats: ['qr_code'] }) : undefined; } catch { return undefined; }
}

async function decodeCanvas(canvas: HTMLCanvasElement, detector?: Detector): Promise<string | undefined> {
  if (detector) {
    try {
      const [found] = await detector.detect(canvas);
      if (found?.rawValue) return found.rawValue;
    } catch { /* fall back to jsQR */ }
  }
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return undefined;
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(image.data, image.width, image.height, { inversionAttempts: 'attemptBoth' })?.data || undefined;
}

const today = () => new Date().toLocaleDateString('en-GB').replace(/\//g, '-');

export function checkSummary(check: DeathCertificateCheck) {
  const fields = [['name', check.nameMatches], ['date of death', check.dateMatches], ['registration number', check.regdNoMatches]] as const;
  const matched = fields.filter(([, ok]) => ok).map(([label]) => label);
  const unmatched = fields.filter(([, ok]) => !ok).map(([label]) => label);
  const how = check.method === 'crs-qr'
    ? `Checked against the official CRS record (certificate QR code) on ${check.checkedOn}`
    : `Checked manually on ${check.checkedOn} (certificate without a QR code)${check.note?.trim() ? `: ${check.note.trim()}` : ''}`;
  return `${how}.${matched.length ? ` Matches: ${matched.join(', ')}.` : ''}${unmatched.length ? ` Not confirmed: ${unmatched.join(', ')}.` : ''}`;
}

export function DeathCertificateCheckPanel({ value, onChange, language = 'en', deceasedName, dateOfDeath, regdNo }: {
  value?: DeathCertificateCheck;
  onChange: (check: DeathCertificateCheck | undefined) => void;
  language?: 'en' | 'or';
  deceasedName: string;
  dateOfDeath: string;
  regdNo: string;
}) {
  const odia = language === 'or';
  const t = (english: string, odiaText: string) => odia ? odiaText : english;
  const [scanning, setScanning] = useState(false);
  const [status, setStatus] = useState('');
  const [qrText, setQrText] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setScanning(false);
  };
  useEffect(() => stopCamera, []);

  function applyDecoded(text: string) {
    stopCamera();
    if (isOfficialCrsUrl(text)) {
      setQrText('');
      setStatus(t('QR code read: it links to the official CRS site. Open the record and compare.', 'QR ପଢ଼ାଗଲା: ଏହା ସରକାରୀ CRS ସାଇଟ୍‌ର ଲିଙ୍କ। ରେକର୍ଡ ଖୋଲି ମିଳାନ୍ତୁ।'));
      onChange({ method: 'crs-qr', crsUrl: text.trim(), checkedOn: today(),
        nameMatches: value?.method === 'crs-qr' ? value.nameMatches : undefined,
        dateMatches: value?.method === 'crs-qr' ? value.dateMatches : undefined,
        regdNoMatches: value?.method === 'crs-qr' ? value.regdNoMatches : undefined });
      return;
    }
    // Not a CRS link: show what the QR holds so the RI can compare by eye; it is not saved.
    setQrText(text);
    setStatus(/^https?:/i.test(text.trim())
      ? t('This QR code does not link to the official CRS site (crsorgi.gov.in). Do not rely on it; check manually.', 'ଏହି QR ସରକାରୀ CRS ସାଇଟ୍ (crsorgi.gov.in)ର ନୁହେଁ। ଏହା ଉପରେ ଭରସା କରନ୍ତୁ ନାହିଁ; ହାତରେ ଯାଞ୍ଚ କରନ୍ତୁ।')
      : t('The QR code holds text, not a CRS link. Compare it with the certificate below.', 'QRରେ ଲିଙ୍କ ନାହିଁ, ଲେଖା ଅଛି। ତଳେ ପ୍ରମାଣପତ୍ର ସହ ମିଳାନ୍ତୁ।'));
  }

  async function startCamera() {
    setStatus('');
    setQrText('');
    if (!navigator.mediaDevices?.getUserMedia) { fileRef.current?.click(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      streamRef.current = stream;
      setScanning(true);
      requestAnimationFrame(() => void scanLoop(stream));
    } catch {
      setStatus(t('The camera could not be opened. Take a photo of the QR code instead.', 'କ୍ୟାମେରା ଖୋଲିହେଲା ନାହିଁ। QR କୋଡ୍‌ର ଫଟୋ ନିଅନ୍ତୁ।'));
    }
  }

  async function scanLoop(stream: MediaStream) {
    // The video element appears once scanning is shown.
    for (let wait = 0; !videoRef.current && wait < 20; wait++) await new Promise(resolve => setTimeout(resolve, 50));
    const video = videoRef.current;
    if (!video) { stopCamera(); return; }
    video.srcObject = stream;
    await video.play().catch(() => undefined);
    const canvas = document.createElement('canvas');
    const detector = nativeDetector();
    while (streamRef.current === stream) {
      if (video.videoWidth) {
        const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        canvas.getContext('2d', { willReadFrequently: true })?.drawImage(video, 0, 0, canvas.width, canvas.height);
        const text = await decodeCanvas(canvas, detector);
        if (text) { applyDecoded(text); return; }
      }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }

  async function readPhoto(file: File) {
    setStatus(t('Reading the QR code…', 'QR କୋଡ୍ ପଢ଼ାଯାଉଛି…'));
    setQrText('');
    try {
      const bitmap = await createImageBitmap(file);
      const detector = nativeDetector();
      // Try the photo at a few sizes: a small QR in a large photo reads better at full size, a blurry one smaller.
      for (const size of [1600, 2400, 1000]) {
        const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext('2d', { willReadFrequently: true })?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const text = await decodeCanvas(canvas, detector);
        if (text) { applyDecoded(text); return; }
      }
      setStatus(t('No QR code was found in the photo. Try again closer, in good light, or check manually.', 'ଫଟୋରେ QR କୋଡ୍ ମିଳିଲା ନାହିଁ। ପାଖରୁ, ଭଲ ଆଲୋକରେ ପୁଣି ନିଅନ୍ତୁ, ବା ହାତରେ ଯାଞ୍ଚ କରନ୍ତୁ।'));
    } catch {
      setStatus(t('The photo could not be read.', 'ଫଟୋ ପଢ଼ିହେଲା ନାହିଁ।'));
    }
  }

  const button = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50';
  const tick = (key: 'nameMatches' | 'dateMatches' | 'regdNoMatches', english: string, odiaText: string, shown: string) =>
    <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-2">
      <input type="checkbox" className="mt-0.5" checked={Boolean(value?.[key])}
        onChange={event => value && onChange({ ...value, [key]: event.target.checked, checkedOn: today() })} />
      <span>{t(english, odiaText)}<span className="block text-slate-600">{shown || '—'}</span></span>
    </label>;

  return <div data-death-cert-check className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/60 p-3 text-xs sm:col-span-2 md:col-span-3">
    <p className="font-semibold text-slate-900">{t('Check against the official birth and death portal (CRS)', 'ସରକାରୀ ଜନ୍ମ ଓ ମୃତ୍ୟୁ ପୋର୍ଟାଲ (CRS) ସହ ଯାଞ୍ଚ')}</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} onClick={() => void startCamera()} disabled={scanning}>
        <Camera aria-hidden="true" className="h-4 w-4" />{t('Scan certificate QR', 'ପ୍ରମାଣପତ୍ର QR ସ୍କାନ୍')}
      </button>
      <button type="button" className={button} onClick={() => fileRef.current?.click()}>
        <ImageUp aria-hidden="true" className="h-4 w-4" />{t('Photo of the QR', 'QRର ଫଟୋ')}
      </button>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void readPhoto(file); }} />
      <button type="button" className={button} aria-pressed={value?.method === 'manual'}
        onClick={() => { stopCamera(); setStatus(''); setQrText(''); onChange({ method: 'manual', checkedOn: today(), note: value?.method === 'manual' ? value.note : '' }); }}>
        <QrCode aria-hidden="true" className="h-4 w-4" />{t('No QR code: manual check', 'QR ନାହିଁ: ହାତରେ ଯାଞ୍ଚ')}
      </button>
      {value && <button type="button" className={button} onClick={() => { stopCamera(); setStatus(''); setQrText(''); onChange(undefined); }}>
        <X aria-hidden="true" className="h-4 w-4" />{t('Clear check', 'ଯାଞ୍ଚ ହଟାନ୍ତୁ')}
      </button>}
    </div>

    {scanning && <div className="space-y-2">
      <video ref={videoRef} muted playsInline className="mx-auto max-h-64 w-full max-w-sm rounded-lg bg-black" />
      <p className="text-center">{t('Point the camera at the QR code on the certificate.', 'ପ୍ରମାଣପତ୍ରର QR କୋଡ୍ ଆଡ଼କୁ କ୍ୟାମେରା ଧରନ୍ତୁ।')}
        <button type="button" className="ml-2 underline" onClick={stopCamera}>{t('Stop', 'ବନ୍ଦ')}</button></p>
    </div>}
    {status && <p role="status" className="text-slate-800">{status}</p>}
    {qrText && <pre className="max-h-32 overflow-auto whitespace-pre-wrap break-words rounded bg-white p-2 font-mono text-[11px] text-slate-800">{qrText}</pre>}

    {value?.method === 'crs-qr' && value.crsUrl && <a href={value.crsUrl} target="_blank" rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 font-semibold text-white hover:bg-blue-800">
      <ExternalLink aria-hidden="true" className="h-4 w-4" />{t('Open official CRS record', 'ସରକାରୀ CRS ରେକର୍ଡ ଖୋଲନ୍ତୁ')}
    </a>}
    {value?.method === 'manual' && <label className="block font-semibold text-slate-800">
      {t('How was it checked?', 'କିପରି ଯାଞ୍ଚ ହେଲା?')}
      <textarea rows={2} value={value.note ?? ''} placeholder={t('e.g. Checked with the registrar’s death register at the GP office', 'ଯଥା: ଗ୍ରାମ ପଞ୍ଚାୟତ କାର୍ଯ୍ୟାଳୟରେ ମୃତ୍ୟୁ ପଞ୍ଜିକା ସହ ମିଳାଗଲା')}
        onChange={event => onChange({ ...value, note: event.target.value })}
        className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 font-normal" />
    </label>}
    {value && <fieldset className="space-y-1.5">
      <legend className="mb-1 font-semibold text-slate-800">{value.method === 'crs-qr'
        ? t('Tick what matches the official record', 'ସରକାରୀ ରେକର୍ଡ ସହ ଯାହା ମେଳ ଖାଉଛି ଟିକ୍ କରନ୍ତୁ')
        : t('Tick what you confirmed', 'ଯାହା ନିଶ୍ଚିତ କଲେ ଟିକ୍ କରନ୍ତୁ')}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {tick('nameMatches', 'Name of the deceased', 'ମୃତ ବ୍ୟକ୍ତିଙ୍କ ନାମ', deceasedName)}
        {tick('dateMatches', 'Date of death', 'ମୃତ୍ୟୁ ତାରିଖ', dateOfDeath)}
        {tick('regdNoMatches', 'Registration number', 'ପଞ୍ଜୀକରଣ ନମ୍ବର', regdNo)}
      </div>
      <p className="text-slate-700">{checkSummary(value)}</p>
    </fieldset>}
  </div>;
}
