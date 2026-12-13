import { useNavKey } from '../../lib/navigation';
import { useState } from 'react';
import { LrmsMutation } from './LrmsMutation';
import { PreSettlementMutation } from './PreSettlementMutation';

const workflows = [
  { id: 'mutation', en: 'Mutation', or: 'ଦାଖଲ ଖାରଜ', Component: LrmsMutation },
  { id: 'rule34g', en: 'Pre-Settlement Deed · Rule 34(g)', or: 'ବନ୍ଦୋବସ୍ତ ପୂର୍ବ ଦଲିଲ · ନିୟମ ୩୪(ଗ)', Component: PreSettlementMutation },
] as const;

export function LrmsWorkspace({ language }: { language: 'en' | 'or' }) {
  const [selected, setSelected] = useState<(typeof workflows)[number]['id']>('mutation');
  const [visited, setVisited] = useState<string[]>(['mutation']);
  useNavKey('lrms.workflow', selected, id => {
    setSelected(id);
    setVisited(previous => previous.includes(id) ? previous : [...previous, id]);
  });
  return <>
    <nav className="mx-auto flex max-w-6xl flex-wrap gap-2 px-4 pt-4" aria-label="LRMS case workflow">
      {workflows.map(workflow => <button type="button" key={workflow.id} aria-current={selected === workflow.id ? 'page' : undefined}
        className="rounded-lg border px-3 py-2 aria-[current=page]:bg-emerald-800 aria-[current=page]:text-white"
        onClick={() => {
          setSelected(workflow.id);
          setVisited(previous => previous.includes(workflow.id) ? previous : [...previous, workflow.id]);
        }}>{workflow[language]}</button>)}
    </nav>
    {workflows.filter(workflow => visited.includes(workflow.id)).map(({id, Component}) =>
      <div key={id} hidden={selected !== id}><Component language={language} /></div>)}
  </>;
}
