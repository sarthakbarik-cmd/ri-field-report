import { useState } from 'react';
import type { PersonSharedFields } from '../../types';
import { HEIR_RELATIONSHIPS, HeirEntryHeader, HeirMemberCard, HeirTreePreview, quickHeirPreset, type DeceasedSex } from '../common/HeirEntryControls';
import { RevenueLineGenealogyTree, genealogyRootState, type GenericGenealogyNode } from '../common/RevenueLineGenealogyTree';
import { RtGenealogyVaultModal } from '../common/RtGenealogyVaultModal';
import { useAuth } from '../../lib/AuthContext';
import { convertSavedToLegalHeirs } from '../../services/rtGenealogyRegistryService';
import { linkNamedBranches, orderHeirCards } from '../../utils/heirLineage';

type Member = Omit<GenericGenealogyNode, 'age'> & PersonSharedFields & { age?: string | number; phone?: string; address?: string; maritalStatus?: string; isPrimaryContact?: boolean; proofReference?: string; statusVerified?: boolean };
/** rootSex: the deceased's sex as set by the RI, for the wife / husband quick-add button. */
export type MutationFamily = { root: string; rootSex?: DeceasedSex; members: Member[] };
type Language = 'or' | 'en';
const relationships: string[] = [...HEIR_RELATIONSHIPS];
const field = 'block w-full rounded-lg border border-emerald-900/25 bg-white p-2';

export function LrmsGenealogy({ language, family, onChange, required = false, evidence = false, rootStatus, asOf }: {
  /** The enquiry date, when the case has one: typed ages are ages on it (otherwise today). */
  asOf?: string;
  language: Language; evidence?: boolean; rootStatus?: string; family: MutationFamily | undefined; required?: boolean; onChange: (value: MutationFamily | undefined) => void;
}) {
  const { user } = useAuth();
  const [vault, setVault] = useState(false);
  const t = (en: string, or: string) => language === 'or' ? or : en;

  function add(deceased: boolean, relationship = '', parent?: Member, preset?: Partial<Member>) {
    if (!family) return;
    onChange({ ...family, members: [...family.members, {
      id: crypto.randomUUID(), name: '', relationship, isDeceased: deceased,
      parentHeirId: parent?.id, fatherOrHusbandName: parent?.name, ...preset,
    }] });
  }

  function update(id: string, change: Partial<Member>, link = false) {
    if (!family) return;
    const members = family.members.map(member => member.id === id ? { ...member, ...change } : member);
    onChange({ ...family, members: link ? linkNamedBranches(members, family.root) : members });
  }

  return <section className="space-y-3 rounded-xl border border-emerald-900/15 p-4">
    <h3 className="font-bold">{t('Succession genealogy', 'ଉତ୍ତରାଧିକାର ବଂଶାବଳୀ')}</h3>
    {!required && <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(family)} onChange={event => {
      if (event.target.checked) onChange({ root: '', members: [] });
      else if (!family?.members.length || window.confirm(t('Remove the genealogy from this case?', 'ଏହି ମାମଲାରୁ ବଂଶାବଳୀ ହଟାଇବେ କି?'))) onChange(undefined);
    }} />{t('Include a family tree for a succession claim', 'ଉତ୍ତରାଧିକାର ଦାବି ପାଇଁ ବଂଶାବଳୀ ଯୋଡ଼ନ୍ତୁ')}</label>}
    {family && <>
      <label className="block">{evidence ? t('Family root name', 'ପରିବାର ମୂଳ ବ୍ୟକ୍ତିଙ୍କ ନାମ') : t('Name of deceased buyer or recorded tenant', 'ମୃତ କ୍ରେତା ବା ରେକର୍ଡଭୁକ୍ତ ରୟତଙ୍କ ନାମ')}
        <input className={field} value={family.root} onChange={event => onChange({ ...family, root: event.target.value })} />
      </label>
      {user && <button type="button" className="rounded-lg border px-3 py-2" onClick={() => setVault(true)}>
        {t('Browse RT Genealogy Vault', 'ବଂଶାବଳୀ ଭଣ୍ଡାର ଦେଖନ୍ତୁ')}
      </button>}
       {evidence ? <RevenueLineGenealogyTree rootName={family.root} rootSubtitle={rootStatus || 'ଯାଞ୍ଚ ବାକି'} rootState={genealogyRootState(rootStatus)}
        nodes={family.members.filter(member => member.name.trim()).map(member => ({
          ...member, statusVerified: Boolean(member.statusVerified), age: Number(member.age) || undefined,
        }))} compact /> : <HeirTreePreview rootName={family.root} members={family.members} />}
      <HeirEntryHeader screen="lrms" onAdd={deceased => add(deceased)} deceasedSex={family.rootSex}
        onDeceasedSex={rootSex => onChange({ ...family, rootSex })}
        onQuickAdd={kind => add(false, '', undefined, quickHeirPreset(kind, { sex: family.rootSex, name: family.root }))} />
      {orderHeirCards(family.members).map(({ member }, index) => <div key={member.id}>
        <HeirMemberCard screen="lrms" member={member} members={family.members} index={index + 1} rootName={family.root} asOf={asOf} options={evidence ? [...relationships, 'Unverified'] : relationships}
          onName={name => update(member.id, { name })} onRelative={fatherOrHusbandName => update(member.id, { fatherOrHusbandName })}
          onRelationship={relationship => update(member.id, { relationship })} onDetails={details => update(member.id, details)}
          onStatus={isDeceased => update(member.id, { isDeceased })} onBlur={() => update(member.id, {}, true)}
          onParent={parentHeirId => update(member.id, { parentHeirId })}
          onApplicant={() => update(member.id, { isApplicant: !member.isApplicant })}
          onContact={() => update(member.id, { isPrimaryContact: !member.isPrimaryContact })}
          onRemove={() => {
            if (family.members.some(item => item.parentHeirId === member.id)) {
              window.alert(t('Remove the members under this branch first.', 'ପ୍ରଥମେ ଏହି ଶାଖାର ସଦସ୍ୟଙ୍କୁ ହଟାନ୍ତୁ।'));
              return;
            }
            onChange({ ...family, members: family.members.filter(item => item.id !== member.id) });
          }}
          branch={{ spouse: () => add(false, 'Wife', member), son: () => add(false, 'Son', member), daughter: () => add(false, 'Daughter', member) }} />
        {evidence && <div className="grid gap-2 p-2 sm:grid-cols-2">
          <label>Verified living status<select className={field} value={member.statusVerified ? member.isDeceased ? 'Deceased' : 'Alive' : 'Unverified'}
            onChange={event => update(member.id, { statusVerified: event.target.value !== 'Unverified', isDeceased: event.target.value === 'Deceased' })}>
            <option>Unverified</option><option>Alive</option><option>Deceased</option></select></label>
          <label>Proof reference<input className={field} value={member.proofReference ?? ''}
            onChange={event => update(member.id, { proofReference: event.target.value })} /></label>
        </div>}
      </div>)}
      <RtGenealogyVaultModal isOpen={vault} language={language} onClose={() => setVault(false)}
        currentRtName={family.root} onSelectGenealogy={saved => {
          if (family.members.length && !window.confirm(t('Replace this case’s family tree with the selected Vault entry?', 'ଏହି ମାମଲାର ବଂଶାବଳୀ ବଦଳାଇବେ କି?'))) return;
          onChange({ root: saved.rtName, members: convertSavedToLegalHeirs(saved, undefined, asOf).map(member => ({
            ...member, age: member.age || undefined,
          })) });
          setVault(false);
        }} />
    </>}
  </section>;
}

export function MutationGenealogyPage({ family, language, caseNumber }: { family?: MutationFamily; language: Language; caseNumber: string }) {
  const members = family?.members.filter(member => member.name.trim()) ?? [];
  if (!family?.root.trim() || !members.length) return null;
  const t = (en: string, or: string) => language === 'or' ? or : en;
  return <section data-report-page-break className="space-y-3 border-t pt-4 print:break-before-page">
    <h2 className="text-center text-lg font-bold">{t('Succession genealogy', 'ଉତ୍ତରାଧିକାର ବଂଶାବଳୀ')}</h2>
    <p className="text-center">{t('Mutation Case No.', 'ମ୍ୟୁଟେସନ୍ ମାମଲା ସଂଖ୍ୟା')} {caseNumber}</p>
    <RevenueLineGenealogyTree rootName={family.root} rootSubtitle={t('Deceased', 'ମୃତ')}
      nodes={members.map(member => ({ ...member, age: Number(member.age) || undefined }))} isPrintVersion compact />
    <p><strong>{t('Living heirs', 'ଜୀବିତ ଉତ୍ତରାଧିକାରୀ')}</strong>
      {' · '}{members.filter(member => !member.isDeceased).map(member => member.name).join(', ') || '—'}</p>
  </section>;
}
