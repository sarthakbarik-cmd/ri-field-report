import type { GEntry } from '../../services/encroachmentRegister';
import { gFormDocument, registerIvDocument } from '../../utils/encroachmentDocument';

type TextRun = { text: string; bold?: boolean };
type ReportBlock = {
  text?: string | TextRun[];
  bold?: boolean;
  alignment?: string;
  fontSize?: number;
  stack?: ReportBlock[];
  image?: string;
  table?: { headerRows: number; body: ReportBlock[][] };
  canvas?: unknown;
  pageBreak?: string;
  /** Blank space above, in points (the signature space). */
  spaceAbove?: number;
};

function ReportBlocks({ blocks }: { blocks: ReportBlock[] }) {
  return <>{blocks.map((block, index) => {
    if (block.stack) return <div key={index} className="keep-together space-y-1">
      <ReportBlocks blocks={block.stack} />
    </div>;
    if (block.image) return <img key={index} src={block.image} alt="RI signature" className="ml-auto max-h-14 max-w-40 object-contain" />;
    if (block.table) {
      const { headerRows, body } = block.table;
      return <table key={index} className="my-2 w-full table-fixed border-collapse text-xs">
        <thead className="bg-slate-100">
          {body.slice(0, headerRows).map((row, i) => <tr key={i}>{row.map((cell, j) =>
            <th scope="col" key={j} className="break-words border p-1"><ReportBlocks blocks={[cell]} /></th>)}</tr>)}
        </thead>
        <tbody>{body.slice(headerRows).map((row, i) => <tr key={i}>{row.map((cell, j) =>
          <td key={j} className="break-words border p-1"><ReportBlocks blocks={[cell]} /></td>)}</tr>)}</tbody>
      </table>;
    }
    if (block.canvas) return <hr key={index} />;
    const align = block.alignment === 'center' ? 'text-center' : block.alignment === 'right' ? 'text-right' : '';
    return <p key={index} className={`whitespace-pre-line ${align} ${block.bold ? 'font-bold' : ''} ${block.pageBreak ? 'break-before-page pt-4' : ''}`}
      style={{ fontSize: block.fontSize ? `${block.fontSize}pt` : undefined, marginTop: block.spaceAbove ? `${block.spaceAbove}pt` : undefined }}>
      {Array.isArray(block.text) ? block.text.map((run, i) => run.bold ? <strong key={i}>{run.text}</strong> : <span key={i}>{run.text}</span>) : block.text}
    </p>;
  })}</>;
}

export default function EncroachmentReportPreview({ targetId, entry, signature, register }: {
  targetId: string; entry?: GEntry; signature?: string; register?: { rows: GEntry[]; year: string };
}) {
  const blocks: ReportBlock[] = entry ? gFormDocument(entry, signature).content :
    register ? registerIvDocument(register.rows, register.year).content : [];
  return <article id={targetId} data-entry-id={entry?.id} data-landscape-report={register ? true : undefined} className="space-y-2 rounded border bg-white p-4 text-sm print:border-none print:p-0">
    <ReportBlocks blocks={blocks} />
  </article>;
}
