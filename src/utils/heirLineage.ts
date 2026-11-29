type LineageMember = { id: string; parentHeirId?: string | null };

export function lineageCandidates<T extends LineageMember>(members: readonly T[], memberId: string): T[] {
  const byId = new Map(members.map(member => [member.id, member]));
  return members.filter(candidate => {
    const seen = new Set([memberId]);
    let ancestor: T | undefined = candidate;
    while (ancestor) {
      if (seen.has(ancestor.id)) return false;
      seen.add(ancestor.id);
      ancestor = ancestor.parentHeirId ? byId.get(ancestor.parentHeirId) : undefined;
    }
    return true;
  });
}

type NamedMember = LineageMember & {
  name: string;
  relationship: string;
  fatherOrHusbandName?: string;
  isDeceased?: boolean;
  livingStatus?: string;
};

const branchRelationships = new Set(['Son', 'Daughter', 'Wife', 'Widow', 'Husband',
  'Daughter-in-law', 'Son-in-law', 'Grandson', 'Granddaughter', 'Granddaughter-in-law',
  'Great-Grandson', 'Great-Granddaughter', 'Great-Granddaughter-in-law',
  'ପୁଅ', 'ଝିଅ', 'ସ୍ତ୍ରୀ', 'ବିଧବା ପତ୍ନୀ', 'ସ୍ୱାମୀ', 'ବୋହୂ', 'ନାତି', 'ନାତୁଣୀ']);
const indirectRelationships = new Set(['Daughter-in-law', 'Son-in-law', 'Grandson', 'Granddaughter',
  'Granddaughter-in-law', 'Great-Grandson', 'Great-Granddaughter', 'Great-Granddaughter-in-law',
  'ବୋହୂ', 'ନାତି', 'ନାତୁଣୀ']);

function lineageName(name = '') {
  return name.normalize('NFC').trim().replace(/^(?:(?:†|late\b|ସ୍ୱର୍ଗତ)\s*)+/iu, '')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

export function inferredBranch<T extends NamedMember>(members: T[], member: T, rootName: string) {
  const relative = lineageName(member.fatherOrHusbandName);
  const root = lineageName(rootName);
  const indirect = indirectRelationships.has(member.relationship);
  const canLink = Boolean(member.name.trim()) && !member.parentHeirId && branchRelationships.has(member.relationship);
  const choices = canLink && relative && relative !== root
    ? lineageCandidates(members, member.id).filter(candidate =>
      (candidate.isDeceased || candidate.livingStatus === 'Deceased') && lineageName(candidate.name) === relative)
    : [];
  return { needsBranch: canLink && (indirect || choices.length > 0), choices };
}

export function linkNamedBranches<T extends NamedMember>(members: T[], rootName: string) {
  let linked = members;
  for (const member of members) {
    const { choices } = inferredBranch(linked, member, rootName);
    if (choices.length === 1) {
      linked = linked.map(row => row.id === member.id ? { ...row, parentHeirId: choices[0].id } : row);
    }
  }
  return linked;
}
