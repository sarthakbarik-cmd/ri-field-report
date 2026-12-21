import React from 'react';
import { AutoFitScaleContainer } from './AutoFitScaleContainer';

export interface GenericGenealogyNode {
  id: string;
  name: string;
  relationship: string;
  isDeceased?: boolean;
  statusVerified?: boolean;
  parentHeirId?: string | null;
  fatherOrHusbandName?: string;
  isApplicant?: boolean;
  age?: number;
  isMinor?: boolean;
}

export type GenealogyRootState = 'deceased' | 'alive' | 'unverified';

export interface RevenueLineGenealogyTreeProps {
  rootName: string;
  /** Kept for callers; the top box shows only the name (agreed 21 Dec 2026). */
  rootSubtitle?: string;
  /** Kept for callers; father's name is not printed in the tree. */
  rootDetails?: string;
  /** Whether the person at the top has died. Defaults to deceased. */
  rootState?: GenealogyRootState;
  nodes: GenericGenealogyNode[];
  isPrintVersion?: boolean;
  compact?: boolean;
  maxNodeWidth?: number;
  showGenerationLabels?: boolean;
  className?: string;
}

/** Maps a status word such as 'Alive', 'Deceased' or 'Unverified' to the top box's state. */
export function genealogyRootState(status?: string): GenealogyRootState {
  const text = (status ?? '').trim();
  if (/^(alive|ଜୀବିତ)$/i.test(text)) return 'alive';
  if (/^(deceased|ମୃତ)$/i.test(text)) return 'deceased';
  return 'unverified';
}

// Relationships drawn under the person they are married to, not as their child.
const spouseRelations = new Set(['wife', 'widow', 'husband', 'ସ୍ତ୍ରୀ', 'ବିଧବା ପତ୍ନୀ', 'ବିଧବା', 'ସ୍ୱାମୀ', 'ପତ୍ନୀ']);
// In-laws are spouses only when entered under the son or daughter they married.
const inLawRelations = new Set(['daughter-in-law', 'son-in-law', 'ବୋହୂ', 'ଜ୍ୱାଇଁ']);

export function isSpouseOf(node: Pick<GenericGenealogyNode, 'relationship'>, underPerson: boolean) {
  const relation = (node.relationship ?? '').trim().toLowerCase();
  return spouseRelations.has(relation) || (underPerson && inLawRelations.has(relation));
}

/** The surname most names share (their last word), when at least two names end with it. */
export function familySurname(names: string[]) {
  const counts = new Map<string, number>();
  for (const name of names) {
    const words = name.trim().split(/\s+/);
    if (words.length < 2) continue;
    const last = words[words.length - 1];
    counts.set(last, (counts.get(last) ?? 0) + 1);
  }
  let best = '';
  let count = 1;
  counts.forEach((value, key) => { if (value > count) { best = key; count = value; } });
  return best;
}

export function withoutSurname(name: string, surname: string) {
  const words = name.trim().split(/\s+/);
  return surname && words.length > 1 && words[words.length - 1] === surname ? words.slice(0, -1).join(' ') : name.trim();
}

/** Letters that take up width: Odia vowel signs and the virama sit on the letter before them. */
const visibleLength = (text: string) => text.replace(/[\p{M}\u0B4D\u200C\u200D]/gu, '').length;
/** Rough printed width of a text, in multiples of the font size; Odia letters run wider than English ones. */
const textEm = (text: string) => [...text.replace(/[\p{M}\u0B4D\u200C\u200D]/gu, '')]
  .reduce((sum, char) => sum + (/[\u0B00-\u0B7F]/u.test(char) ? 0.86 : char === ' ' ? 0.3 : 0.6), 0);

interface Person {
  id: string;
  name: string;
  relationship: string;
  isDeceased: boolean;
  statusVerified?: boolean;
  isApplicant: boolean;
  isRoot: boolean;
}

interface Box extends Person { x: number; y: number; w: number; h: number; depth: number; spouse: boolean }
interface Line { x1: number; y1: number; x2: number; y2: number }
interface Placed { width: number; height: number; anchor: number; boxes: Box[]; lines: Line[]; leaf: boolean }

// Sizes in SVG units; A4 print width is about 700 (see AutoFitScaleContainer).
const PAGE_WIDTH = 700;
const BOX_H = 38;
const COUPLE_GAP = 10; // short line between a person and the spouse below
const STEM = 16; // from the couple down to the children's bar
const DROP = 14; // from the bar down to a child on the upper level
const LANE_GAP = 12; // extra drop for the lower level in a large family
const GAP = 12; // space between neighbouring boxes on one level
const LINE_CLEAR = 6; // a long drop stays this far from the box beside it
const PADDING = 12;
const SURNAME_LINE = 22;
const MARK_SPACE = 15;

/**
 * RevenueLineGenealogyTree
 * Family tree as drawn in the RI's office (agreed 21 Dec 2026):
 * - a wife or husband sits under the person, joined by a short line; the children hang from the bar below;
 * - small families hang in one straight row; when that is wider than the page, the drops alternate
 *   short and long so neighbouring boxes overlap sideways on two levels;
 * - if even that is too wide, names lose the shared family surname, which is printed once above;
 * - the dead have a dashed box and a tick mark with a dot before the name; boxes show only name and relationship.
 */
export const RevenueLineGenealogyTree: React.FC<RevenueLineGenealogyTreeProps> = ({
  rootName,
  rootState = 'deceased',
  nodes,
  isPrintVersion = false,
  maxNodeWidth = 110,
  showGenerationLabels = false,
  compact = false,
  className = '',
}) => {
  const ids = new Set(nodes.map(node => node.id));
  const parentOf = (node: GenericGenealogyNode) => node.parentHeirId && ids.has(node.parentHeirId) ? node.parentHeirId : null;
  const rootId = 'root-rt-node';
  const rootPerson: Person = {
    id: rootId, name: rootName || 'Deceased Person', relationship: '', isRoot: true, isApplicant: false,
    isDeceased: rootState === 'deceased', statusVerified: rootState === 'unverified' ? false : undefined,
  };
  const toPerson = (node: GenericGenealogyNode): Person => ({
    id: node.id, name: node.name || '---', relationship: node.relationship || 'Heir', isRoot: false,
    isDeceased: Boolean(node.isDeceased), statusVerified: node.statusVerified, isApplicant: Boolean(node.isApplicant),
  });
  const spousesOf = (id: string) => nodes.filter(node => (parentOf(node) ?? rootId) === id && isSpouseOf(node, id !== rootId)).map(toPerson);
  const childrenOf = (id: string) => nodes.filter(node => (parentOf(node) ?? rootId) === id && !isSpouseOf(node, id !== rootId));
  const showPending = !isPrintVersion;

  const build = (shortNames: string | null) => {
    const label = (person: Person) => shortNames ? withoutSurname(person.name, shortNames) : person.name;
    const boxWidth = (person: Person) => {
      const name = textEm(label(person)) * (person.isRoot ? 12 : 10.5) + (person.isDeceased ? MARK_SPACE : 0);
      const relation = textEm(person.relationship) * 8.5 + (showPending && person.statusVerified === false ? 52 : 0);
      const cap = Math.max(140, maxNodeWidth + 10) + (person.isRoot ? 40 : 0);
      return Math.max(person.isRoot ? 120 : 80, Math.min(cap, Math.max(name, relation) + 22));
    };

    const place = (person: Person, depth: number, seen: Set<string>): Placed => {
      const spouses = spousesOf(person.id);
      const stack = [person, ...spouses];
      const blockW = Math.max(...stack.map(boxWidth));
      const blockH = stack.length * BOX_H + (stack.length - 1) * COUPLE_GAP;
      const kids = childrenOf(person.id).filter(child => !seen.has(child.id));
      const nextSeen = new Set([...seen, person.id, ...kids.map(child => child.id)]);
      const placedKids = kids.map(child => place(toPerson(child), depth + 1, nextSeen));

      const boxes: Box[] = [];
      const lines: Line[] = [];
      let width = blockW;
      let height = blockH;
      let blockLeft = 0;

      if (placedKids.length) {
        // Straight row first; alternate levels only when the straight row is wider than the page.
        const straight = placedKids.reduce((sum, kid) => sum + kid.width, 0) + GAP * (placedKids.length - 1);
        const stagger = placedKids.length > 2 && straight > PAGE_WIDTH;
        const lefts: number[] = [];
        const lanes: number[] = [];
        if (!stagger) {
          let x = 0;
          placedKids.forEach(kid => { lefts.push(x); lanes.push(0); x += kid.width + GAP; });
        } else {
          const laneRight = [-Infinity, -Infinity];
          let lastCenter = -Infinity;
          let lastHalf = 0;
          let lastLane = 1;
          placedKids.forEach(kid => {
            let left: number;
            let lane: number;
            if (kid.leaf) {
              lane = 1 - lastLane;
              const half = kid.width / 2;
              const center = Math.max(laneRight[lane] + GAP + half, lastCenter + Math.max(lastHalf, half) + LINE_CLEAR, half);
              left = center - half;
              laneRight[lane] = center + half;
            } else {
              // A child with a family of its own takes both levels, so nothing sits over its family.
              lane = 0;
              left = Math.max(laneRight[0] + GAP, laneRight[1] + GAP, lastCenter + LINE_CLEAR, 0);
              laneRight[0] = laneRight[1] = left + kid.width;
            }
            lefts.push(left);
            lanes.push(lane);
            lastCenter = left + kid.anchor;
            lastHalf = kid.leaf ? kid.width / 2 : 0;
            lastLane = lane;
          });
        }
        const centers = placedKids.map((kid, index) => lefts[index] + kid.anchor);
        const rowRight = Math.max(...placedKids.map((kid, index) => lefts[index] + kid.width));
        const blockCenter = (centers[0] + centers[centers.length - 1]) / 2;
        const shift = Math.max(0, blockW / 2 - blockCenter);
        width = Math.max(rowRight + shift, blockCenter + shift + blockW / 2);
        blockLeft = blockCenter + shift - blockW / 2;
        const barY = blockH + STEM;
        const stemX = blockCenter + shift;
        lines.push({ x1: stemX, y1: blockH, x2: stemX, y2: barY });
        if (placedKids.length > 1) lines.push({ x1: centers[0] + shift, y1: barY, x2: centers[centers.length - 1] + shift, y2: barY });
        placedKids.forEach((kid, index) => {
          const top = barY + DROP + lanes[index] * (BOX_H + LANE_GAP);
          const dx = lefts[index] + shift;
          lines.push({ x1: centers[index] + shift, y1: barY, x2: centers[index] + shift, y2: top });
          kid.boxes.forEach(box => boxes.push({ ...box, x: box.x + dx, y: box.y + top }));
          kid.lines.forEach(line => lines.push({ x1: line.x1 + dx, y1: line.y1 + top, x2: line.x2 + dx, y2: line.y2 + top }));
          height = Math.max(height, top + kid.height);
        });
      }

      const center = blockLeft + blockW / 2;
      stack.forEach((member, index) => {
        const y = index * (BOX_H + COUPLE_GAP);
        boxes.push({ ...member, x: center, y, w: blockW, h: BOX_H, depth, spouse: index > 0 });
        if (index) lines.push({ x1: center, y1: y - COUPLE_GAP, x2: center, y2: y });
      });
      return { width, height, anchor: center, boxes, lines, leaf: stack.length === 1 && !placedKids.length };
    };
    return { tree: place(rootPerson, 0, new Set()), label };
  };

  let { tree, label } = build(null);
  let surname = '';
  if (tree.width > PAGE_WIDTH) {
    surname = familySurname([rootPerson.name, ...nodes.map(node => node.name || '')]);
    if (surname) ({ tree, label } = build(surname));
  }
  const top = PADDING + (surname ? SURNAME_LINE : 0);
  const boxes = tree.boxes.map(box => ({ ...box, x: box.x + PADDING, y: box.y + top }));
  const lines = tree.lines.map(line => ({ x1: line.x1 + PADDING, y1: line.y1 + top, x2: line.x2 + PADDING, y2: line.y2 + top }));
  const totalWidth = Math.max(compact ? 0 : 340, tree.width + PADDING * 2);
  const totalHeight = tree.height + top + PADDING;

  // Generation labels only make sense when each generation sits on one level.
  const generationTops = new Map<number, Set<number>>();
  boxes.forEach(box => {
    if (box.depth > 0 && !box.spouse) generationTops.set(box.depth, (generationTops.get(box.depth) ?? new Set()).add(box.y));
  });
  const generationsLevel = [...generationTops.values()].every(tops => tops.size === 1);
  const labelOffset = showGenerationLabels && generationsLevel && generationTops.size ? 56 : 0;

  const odiaDigits = ['୦', '୧', '୨', '୩', '୪', '୫', '୬', '୭', '୮', '୯'];
  const toOdia = (num: number) => String(num).split('').map(d => odiaDigits[Number(d)] ?? d).join('');

  const deadMark = (x: number, y: number) => <g>
    <path d={`M${x} ${y - 1.5} l4 5.5 l7.5 -11`} fill="none" stroke="#0f172a" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
    <circle cx={x + 4} cy={y + 0.2} r={1.1} fill="#0f172a" />
  </g>;

  const renderBox = (box: Box) => {
    const name = label(box);
    const pending = showPending && box.statusVerified === false;
    const nameSize = box.isRoot ? (visibleLength(name) > 24 ? 10.5 : 12) : (visibleLength(name) > 18 ? 9.5 : 10.5);
    const textX = box.x + (box.isDeceased ? MARK_SPACE / 2 : 0);
    const nameY = box.y + (box.isRoot && !pending ? BOX_H / 2 : BOX_H / 2 - 6);
    return <g key={box.id} className="select-none">
      <rect x={box.x - box.w / 2} y={box.y} width={box.w} height={box.h} rx={4}
        fill={box.isApplicant ? '#fef3c7' : '#ffffff'}
        stroke={box.isApplicant ? '#d97706' : '#1e293b'}
        strokeWidth={box.isApplicant ? 1.6 : box.isRoot ? 1.6 : 1.1}
        strokeDasharray={box.isDeceased ? '4,3' : undefined} />
      {box.isDeceased && deadMark(textX - textEm(name) * nameSize / 2 - MARK_SPACE + 2, nameY)}
      <text x={textX} y={nameY} textAnchor="middle" dominantBaseline="central" fill="#0f172a" fontSize={`${nameSize}px`}
        fontWeight={box.isRoot || box.isApplicant ? 'bold' : '600'}>{name}</text>
      {(!box.isRoot || pending) && <text x={box.x} y={box.y + BOX_H / 2 + 8} textAnchor="middle" dominantBaseline="central"
        fill="#334155" fontSize="8.5px" fontWeight="500">
        {box.relationship}
        {pending && <tspan className="print:hidden" fill="#b45309">{box.relationship ? ' · ' : ''}ଯାଞ୍ଚ ବାକି</tspan>}
      </text>}
    </g>;
  };

  const minX = compact ? Math.min(...boxes.map(box => box.x - box.w / 2)) - 8 : 0;
  const maxX = compact ? Math.max(...boxes.map(box => box.x + box.w / 2)) + 8 : totalWidth;
  const minY = compact ? (surname ? PADDING : Math.min(...boxes.map(box => box.y)) - 8) : 0;
  const maxY = compact ? Math.max(...boxes.map(box => box.y + box.h)) + 8 : totalHeight;
  const left = minX - labelOffset;
  const graphic = <svg viewBox={`${left} ${minY} ${maxX - left} ${maxY - minY}`} width={maxX - left} height={maxY - minY}
    className="overflow-visible block mx-auto font-sans" style={{ maxWidth: '100%', ...(compact ? { height: 'auto' } : {}) }}
    data-genealogy-tree={surname ? 'first-names' : 'full-names'}>
    {surname && <text x={(minX + maxX) / 2} y={PADDING + 8} textAnchor="middle" dominantBaseline="central" fill="#0f172a"
      fontSize="10.5px" fontWeight="600">{`ଉପନାମ (Surname): ${surname}`}</text>}
    {lines.map((line, index) => <line key={`line-${index}`} {...line} stroke="#1e293b" strokeWidth={1.3} />)}
    {labelOffset > 0 && [...generationTops.entries()].map(([depth, tops]) =>
      <text key={`gen-${depth}`} x={left + 6} y={[...tops][0] + BOX_H / 2} dominantBaseline="central" fill="#334155" fontSize="10px" fontWeight="700">
        {`କ୍ର.ନଂ ${toOdia(depth)}`}
      </text>)}
    {boxes.map(renderBox)}
  </svg>;
  return <div className={`w-full overflow-hidden ${className}`}>
    {compact ? graphic : <AutoFitScaleContainer maxHeight={280} className="w-full">{graphic}</AutoFitScaleContainer>}
  </div>;
};
