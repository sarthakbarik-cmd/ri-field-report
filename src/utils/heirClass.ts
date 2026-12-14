import type { DeceasedReligion, LegalHeirMember } from '../types';
import { canonicalHeirRelationship } from './heirLineage';

/**
 * Arranges legal heirs by the Hindu Succession Act, 1956: section 8 and the Schedule (Class I, Class II
 * entries I–IX, agnates, cognates) when the deceased is male, section 15 when female. The Act covers Hindus,
 * Sikhs, Jains and Buddhists, and not Scheduled Tribes (section 2(2)) or other religions; for those no class is
 * given. The classes guide the RI: the app never removes an heir.
 */

export type HeirClass = {
  key: string;
  /** Lower ranks inherit first. */
  rank: number;
  /** Short form for the printed table. */
  short: string;
  english: string;
  odia: string;
};

const MALE: Record<string, HeirClass> = {
  class1: { key: 'class1', rank: 1, short: 'I', english: 'Class I', odia: 'ପ୍ରଥମ ଶ୍ରେଣୀ' },
  class2_1: { key: 'class2_1', rank: 2, short: 'II-I', english: 'Class II · entry I', odia: 'ଦ୍ୱିତୀୟ ଶ୍ରେଣୀ · ୧' },
  class2_2: { key: 'class2_2', rank: 3, short: 'II-II', english: 'Class II · entry II', odia: 'ଦ୍ୱିତୀୟ ଶ୍ରେଣୀ · ୨' },
  agnate: { key: 'agnate', rank: 11, short: 'Agnate', english: 'Agnate', odia: 'ପିତୃକୁଳ (Agnate)' },
  cognate: { key: 'cognate', rank: 12, short: 'Cognate', english: 'Cognate', odia: 'ମାତୃକୁଳ (Cognate)' },
};

const FEMALE: Record<string, HeirClass> = {
  a: { key: 's15a', rank: 1, short: '15(a)', english: 'Sec. 15(1)(a) · children & husband', odia: '୧୫(କ) · ସନ୍ତାନ ଓ ସ୍ୱାମୀ' },
  b: { key: 's15b', rank: 2, short: '15(b)', english: 'Sec. 15(1)(b) · heirs of husband', odia: '୧୫(ଖ) · ସ୍ୱାମୀଙ୍କ ଉତ୍ତରାଧିକାରୀ' },
  c: { key: 's15c', rank: 3, short: '15(c)', english: 'Sec. 15(1)(c) · mother & father', odia: '୧୫(ଗ) · ମା ଓ ବାପା' },
  d: { key: 's15d', rank: 4, short: '15(d)', english: 'Sec. 15(1)(d) · heirs of father', odia: '୧୫(ଘ) · ବାପାଙ୍କ ଉତ୍ତରାଧିକାରୀ' },
  e: { key: 's15e', rank: 5, short: '15(e)', english: 'Sec. 15(1)(e) · heirs of mother', odia: '୧୫(ଙ) · ମାଙ୍କ ଉତ୍ତରାଧିକାରୀ' },
};

const maleRelationships = new Set(['Son', 'Husband', 'Grandson', 'Great-Grandson', 'Father', 'Brother', 'Son-in-law']);
const femaleRelationships = new Set(['Daughter', 'Wife', 'Widow', 'Daughter-in-law', 'Granddaughter', 'Granddaughter-in-law',
  'Great-Granddaughter', 'Great-Granddaughter-in-law', 'Mother', 'Sister']);

/** The heir's sex: as entered, or read from the relationship. */
export function heirSex(member: Pick<LegalHeirMember, 'sex' | 'relationship'>): 'Male' | 'Female' | undefined {
  if (member.sex) return member.sex;
  const relation = canonicalHeirRelationship(member.relationship);
  return maleRelationships.has(relation) ? 'Male' : femaleRelationships.has(relation) ? 'Female' : undefined;
}

/** Whether the Hindu Succession Act classes apply. */
export function usesSuccessionClasses(religion?: DeceasedReligion) {
  return religion === 'Hindu';
}

/** The heir's class, or undefined when it cannot be told from the relationship (or the Act does not apply). */
export function heirClassOf(member: Pick<LegalHeirMember, 'relationship' | 'successionClass'>,
  gender?: 'Male' | 'Female', religion?: DeceasedReligion): HeirClass | undefined {
  if (!usesSuccessionClasses(religion) || !gender) return undefined;
  const relation = canonicalHeirRelationship(member.relationship);
  if (gender === 'Male') {
    if (['Son', 'Daughter', 'Wife', 'Widow', 'Mother', 'Grandson', 'Granddaughter', 'Daughter-in-law',
      'Great-Grandson', 'Great-Granddaughter', 'Granddaughter-in-law'].includes(relation)) return MALE.class1;
    if (relation === 'Father') return MALE.class2_1;
    if (relation === 'Brother' || relation === 'Sister') return MALE.class2_2;
  } else {
    if (['Son', 'Daughter', 'Grandson', 'Granddaughter', 'Great-Grandson', 'Great-Granddaughter', 'Husband'].includes(relation)) return FEMALE.a;
    if (relation === 'Daughter-in-law' || relation === 'Granddaughter-in-law') return FEMALE.b;
    if (relation === 'Mother' || relation === 'Father') return FEMALE.c;
    if (relation === 'Brother' || relation === 'Sister') return FEMALE.d;
  }
  if (member.successionClass) return successionClassChoices(gender).find(choice => choice.key === member.successionClass);
  return undefined;
}

/** Classes the RI can pick for a relative the relationship list does not cover ("Other"). */
export function successionClassChoices(gender: 'Male' | 'Female'): HeirClass[] {
  return gender === 'Male' ? Object.values(MALE) : Object.values(FEMALE);
}

const relationshipOrder = ['Wife', 'Widow', 'Husband', 'Son', 'Daughter', 'Mother', 'Daughter-in-law', 'Grandson', 'Granddaughter',
  'Granddaughter-in-law', 'Great-Grandson', 'Great-Granddaughter', 'Father', 'Brother', 'Sister'];

/** Heirs in order of inheritance: by class, then by relationship; heirs without a class come last. */
export function sortHeirsByClass<T extends Pick<LegalHeirMember, 'relationship' | 'successionClass'>>(heirs: readonly T[],
  gender?: 'Male' | 'Female', religion?: DeceasedReligion): T[] {
  if (!usesSuccessionClasses(religion) || !gender) return [...heirs];
  const relationRank = (heir: T) => {
    const index = relationshipOrder.indexOf(canonicalHeirRelationship(heir.relationship));
    return index < 0 ? relationshipOrder.length : index;
  };
  return heirs.map((heir, index) => ({ heir, index }))
    .sort((a, b) => (heirClassOf(a.heir, gender, religion)?.rank ?? 99) - (heirClassOf(b.heir, gender, religion)?.rank ?? 99)
      || relationRank(a.heir) - relationRank(b.heir) || a.index - b.index)
    .map(({ heir }) => heir);
}

/**
 * Advice for the RI: heirs in a later class who do not inherit while a living heir of an earlier class exists.
 * Returns the lower-class heirs' ids and the class that excludes them.
 */
export function laterClassHeirs<T extends Pick<LegalHeirMember, 'id' | 'relationship' | 'successionClass'>>(heirs: readonly T[],
  gender?: 'Male' | 'Female', religion?: DeceasedReligion): { first: HeirClass | undefined; excluded: T[] } {
  const ranked = heirs.map(heir => ({ heir, heirClass: heirClassOf(heir, gender, religion) })).filter(entry => entry.heirClass);
  if (!ranked.length) return { first: undefined, excluded: [] };
  const first = ranked.reduce((best, entry) => entry.heirClass!.rank < best.heirClass!.rank ? entry : best).heirClass!;
  return { first, excluded: ranked.filter(entry => entry.heirClass!.rank > first.rank).map(entry => entry.heir) };
}

export const religionChoices: { value: DeceasedReligion; english: string; odia: string }[] = [
  { value: 'Hindu', english: 'Hindu / Sikh / Jain / Buddhist', odia: 'ହିନ୍ଦୁ / ଶିଖ / ଜୈନ / ବୌଦ୍ଧ' },
  { value: 'ScheduledTribe', english: 'Scheduled Tribe', odia: 'ଅନୁସୂଚିତ ଜନଜାତି' },
  { value: 'Muslim', english: 'Muslim', odia: 'ମୁସଲମାନ' },
  { value: 'Christian', english: 'Christian', odia: 'ଖ୍ରୀଷ୍ଟିଆନ' },
  { value: 'Parsi', english: 'Parsi', odia: 'ପାର୍ସୀ' },
  { value: 'Other', english: 'Other', odia: 'ଅନ୍ୟ' },
];

/** Why the classes are not shown, for a religion the Act does not cover. */
export function noClassReason(religion: DeceasedReligion): { english: string; odia: string } | undefined {
  if (religion === 'ScheduledTribe') return {
    english: 'The Hindu Succession Act does not apply to Scheduled Tribes (section 2(2)). Heirs follow the tribe’s customary law; they are listed in the order entered.',
    odia: 'ହିନ୍ଦୁ ଉତ୍ତରାଧିକାର ଆଇନ ଅନୁସୂଚିତ ଜନଜାତିଙ୍କ ପାଇଁ ପ୍ରଯୁଜ୍ୟ ନୁହେଁ (ଧାରା ୨(୨))। ପ୍ରଥାଗତ ଆଇନ ଅନୁସାରେ; ଲେଖାଯାଇଥିବା କ୍ରମରେ ଦେଖାଯାଉଛି।',
  };
  if (religion === 'Muslim') return {
    english: 'Muslim personal law applies, not the Hindu Succession Act classes. Heirs are listed in the order entered.',
    odia: 'ମୁସଲମାନ ବ୍ୟକ୍ତିଗତ ଆଇନ ପ୍ରଯୁଜ୍ୟ; ଶ୍ରେଣୀ ଦେଖାଯାଉନାହିଁ। ଲେଖାଯାଇଥିବା କ୍ରମରେ ଦେଖାଯାଉଛି।',
  };
  if (religion === 'Christian' || religion === 'Parsi' || religion === 'Other') return {
    english: 'The Indian Succession Act, 1925 (or the applicable personal law) applies, not the Hindu Succession Act classes. Heirs are listed in the order entered.',
    odia: 'ଭାରତୀୟ ଉତ୍ତରାଧିକାର ଆଇନ, ୧୯୨୫ (ବା ପ୍ରଯୁଜ୍ୟ ଆଇନ) ଲାଗୁ; ଶ୍ରେଣୀ ଦେଖାଯାଉନାହିଁ। ଲେଖାଯାଇଥିବା କ୍ରମରେ ଦେଖାଯାଉଛି।',
  };
  return undefined;
}
