// Matches names typed in English or Odia against Odia names from Bhulekh.
// Both sides are reduced to a rough "sound skeleton" (consonant classes only),
// so spellings like Mohanty / ମହାନ୍ତି or Behera / ବେହେରା meet in the middle.

const consonants: Record<string, string> = {
  'କ': 'k', 'ଖ': 'kh', 'ଗ': 'g', 'ଘ': 'gh', 'ଙ': 'ng', 'ଚ': 'ch', 'ଛ': 'chh', 'ଜ': 'j', 'ଝ': 'jh', 'ଞ': 'ny',
  'ଟ': 't', 'ଠ': 'th', 'ଡ': 'd', 'ଢ': 'dh', 'ଣ': 'n', 'ତ': 't', 'ଥ': 'th', 'ଦ': 'd', 'ଧ': 'dh', 'ନ': 'n',
  'ପ': 'p', 'ଫ': 'ph', 'ବ': 'b', 'ଭ': 'bh', 'ମ': 'm', 'ଯ': 'j', 'ର': 'r', 'ଲ': 'l', 'ଳ': 'l', 'ଶ': 's',
  'ଷ': 's', 'ସ': 's', 'ହ': 'h', 'ଡ଼': 'r', 'ଢ଼': 'rh', 'ୟ': 'y', 'ୱ': 'w', 'ଵ': 'v',
};
const vowels: Record<string, string> = {
  'ଅ': 'a', 'ଆ': 'a', 'ଇ': 'i', 'ଈ': 'i', 'ଉ': 'u', 'ଊ': 'u', 'ଋ': 'ru', 'ଏ': 'e', 'ଐ': 'ai', 'ଓ': 'o', 'ଔ': 'au',
};
const signs: Record<string, string> = {
  'ା': 'a', 'ି': 'i', 'ୀ': 'i', 'ୁ': 'u', 'ୂ': 'u', 'ୃ': 'ru', 'େ': 'e', 'ୈ': 'ai', 'ୋ': 'o', 'ୌ': 'au',
};
const nukta = '଼';
const virama = '୍';

export const hasOdia = (text: string) => /[଀-୿]/.test(text);

/** Rough Odia → Latin spelling, for display hints and matching. */
export function odiaToLatin(text: string): string {
  const chars = [...text.normalize('NFC').replace(/ଡ଼/g, 'ଡ଼').replace(/ଢ଼/g, 'ଢ଼')];
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    let ch = chars[i];
    if (chars[i + 1] === nukta) { ch += nukta; i++; }
    if (consonants[ch] !== undefined) {
      out += consonants[ch];
      const next = chars[i + 1];
      if (next === virama) { if (ch === 'ଙ' || ch === 'ଞ') out = out.slice(0, -consonants[ch].length) + 'n'; i++; continue; }
      if (next && signs[next] !== undefined) { out += signs[next]; i++; continue; }
      out += 'a';
    } else if (vowels[ch] !== undefined) out += vowels[ch];
    else if (ch === 'ଂ' || ch === 'ଁ') out += 'n';
    else if (ch === 'ଃ') out += 'h';
    else if (ch >= '୦' && ch <= '୯') out += String(ch.charCodeAt(0) - 0x0b66);
    else if (!/[଀-୿]/.test(ch)) out += ch;
  }
  return out;
}

/** Readable hint such as "Gudhuli" for ଗୁଧୁଳି (approximate). */
export function latinHint(text: string): string {
  return odiaToLatin(text)
    .split(/(\s+)/)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
}

/** Sound skeleton of one word: consonant classes only, repeats collapsed. */
export function skeleton(word: string): string {
  let s = (hasOdia(word) ? odiaToLatin(word) : word).toLowerCase();
  s = s.replace(/chh|ch/g, '\u0001').replace(/sh/g, 's').replace(/ph/g, 'p').replace(/bh/g, 'b').replace(/th/g, 't')
    .replace(/dh/g, 'd').replace(/kh/g, 'k').replace(/gh/g, 'g').replace(/jh/g, 'j').replace(/rh/g, 'r')
    .replace(/ng/g, 'n').replace(/ny/g, 'n').replace(/x/g, 'ks').replace(/q/g, 'k').replace(/c/g, 'k')
    .replace(/\u0001/g, 'c').replace(/[vw]/g, 'b').replace(/z/g, 'j').replace(/f/g, 'p')
    .replace(/[aeiouy]/g, '').replace(/[^a-z]/g, '');
  return s.replace(/(.)\1+/g, '$1');
}

const words = (text: string) => text.normalize('NFC').split(/[\s,.;:()/-]+/).filter(Boolean);

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

const spelled = (word: string) => (hasOdia(word) ? odiaToLatin(word) : word).toLowerCase()
  .replace(/[^a-z]/g, '').replace(/aa+/g, 'a').replace(/ee+/g, 'i').replace(/oo+/g, 'u').replace(/ya?$/, 'i').replace(/(.)\1+/g, '$1').replace(/(?<=.)a$/, '');

function wordScore(query: string, name: string): number {
  if (hasOdia(query) && name.startsWith(query)) return name === query ? 4 : 3;
  const q = skeleton(query), n = skeleton(name);
  if (!q) return 0;
  // One-sound queries (e.g. "Das" → "ds" is fine, but "Ray" → "r") need the vowels to agree too.
  if (q.length < 2) return spelled(query) === spelled(name) ? 3 : 0;
  if (q === n) return spelled(query) === spelled(name) ? 3.5 : 3;
  if (q.length >= 2 && n.startsWith(q)) return 2;
  if (q.length >= 3 && editDistanceAtMostOne(q, n)) return 1;
  return 0;
}

/** Score how well a typed query matches a name (0 = no match). Every query word must match a different name word. */
export function matchScore(query: string, name: string): number {
  const qs = words(query), ns = words(name);
  if (!qs.length || !ns.length) return 0;
  const used = new Set<number>();
  let total = 0;
  for (const q of qs) {
    let best = 0, bestIndex = -1;
    ns.forEach((n, index) => {
      if (used.has(index)) return;
      const score = wordScore(q, n);
      if (score > best) { best = score; bestIndex = index; }
    });
    if (!best) return 0;
    used.add(bestIndex);
    total += best;
  }
  return total;
}
