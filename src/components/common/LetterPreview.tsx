import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';

type Opened = Awaited<ReturnType<typeof import('../../utils/letterCopy').openLetterFile>>;
const tool = 'inline-flex h-9 min-w-9 items-center justify-center rounded-lg border border-emerald-900/25 bg-white px-2 text-sm disabled:opacity-40';
const MAX_WIDTH = 2600;

/** The chosen PDF or photo, shown on this device while its details are filled in: pages, zoom and turn. Nothing is sent. */
export function LetterPreview({ file, t }: { file: File; t: (en: string, or: string) => string }) {
  const [opened, setOpened] = useState<Opened>();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [rotate, setRotate] = useState(0);
  const [problem, setProblem] = useState(false);
  const [width, setWidth] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current = true;
    let handle: Opened | undefined;
    setOpened(undefined); setPage(1); setZoom(1); setRotate(0); setProblem(false);
    void import('../../utils/letterCopy').then(({ openLetterFile }) => openLetterFile(file)).then(result => {
      handle = result;
      if (current) setOpened(result); else result.close();
    }, () => current && setProblem(true));
    return () => { current = false; handle?.close(); };
  }, [file]);

  useEffect(() => {
    const box = frame.current;
    if (!box) return;
    const watch = new ResizeObserver(() => setWidth(Math.floor(box.clientWidth)));
    watch.observe(box);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!opened || !width) return;
    let current = true;
    const shown = (width - 16) * zoom;
    void opened.draw(page, rotate, Math.min(MAX_WIDTH, shown * (window.devicePixelRatio || 1))).then(canvas => {
      if (!current || !paper.current) return;
      canvas.style.width = `${shown}px`;
      canvas.style.maxWidth = 'none';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', t(`Page ${page} of the letter`, `ପତ୍ରର ପୃଷ୍ଠା ${page}`));
      paper.current.replaceChildren(canvas);
    }, () => current && setProblem(true));
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, page, zoom, rotate, width]);

  return <div data-letter-preview className="space-y-2">
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" className={tool} aria-label={t('Zoom out', 'ଛୋଟ କରନ୍ତୁ')} disabled={!opened || zoom <= 1} onClick={() => setZoom(value => Math.max(1, value - 0.5))}><ZoomOut aria-hidden="true" className="h-4 w-4" /></button>
      <button type="button" className={tool} aria-label={t('Zoom in', 'ବଡ଼ କରନ୍ତୁ')} disabled={!opened || zoom >= 4} onClick={() => setZoom(value => Math.min(4, value + 0.5))}><ZoomIn aria-hidden="true" className="h-4 w-4" /></button>
      <button type="button" className={tool} aria-label={t('Turn', 'ଘୂରାନ୍ତୁ')} disabled={!opened} onClick={() => setRotate(value => (value + 90) % 360)}><RotateCw aria-hidden="true" className="h-4 w-4" /></button>
      {opened && opened.pages > 1 && <span className="ml-auto flex items-center gap-1.5 text-sm">
        <button type="button" className={tool} aria-label={t('Previous page', 'ପୂର୍ବ ପୃଷ୍ଠା')} disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft aria-hidden="true" className="h-4 w-4" /></button>
        {page} / {opened.pages}
        <button type="button" className={tool} aria-label={t('Next page', 'ପର ପୃଷ୍ଠା')} disabled={page >= opened.pages} onClick={() => setPage(page + 1)}><ChevronRight aria-hidden="true" className="h-4 w-4" /></button>
      </span>}
    </div>
    <div ref={frame} className="h-[45vh] overflow-auto rounded-xl border border-emerald-900/15 bg-slate-200 p-2 lg:h-[calc(100vh-11rem)]">
      {problem ? <p role="alert" className="p-3 text-sm">{t('This file cannot be shown here. You can still type the details; choose a PDF, JPEG or PNG to see it.', 'ଏହି ଫାଇଲ ଏଠାରେ ଦେଖାଯାଇପାରିବ ନାହିଁ। ବିବରଣୀ ଟାଇପ୍ କରିପାରିବେ; ଦେଖିବାକୁ PDF, JPEG ବା PNG ବାଛନ୍ତୁ।')}</p>
        : !opened && <p className="p-3 text-sm">{t('Opening the letter…', 'ପତ୍ର ଖୋଲୁଛି…')}</p>}
      <div ref={paper} hidden={problem} />
    </div>
  </div>;
}
