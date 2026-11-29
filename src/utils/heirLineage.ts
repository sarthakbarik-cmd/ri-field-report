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
