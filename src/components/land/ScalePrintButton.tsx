import { useEffect, useRef, useState } from 'react';
import { Printer } from 'lucide-react';
import type { RIProfile } from '../../types';
import type { RoRRecord, VillageRef } from '../../lib/landSearch/bhulekhIndex';
import { villageSheet, type PlotFeature } from '../../lib/landSearch/orsac';
import type { PrintInput } from '../../lib/scalePrint/print';
import { odiaProfileLabels } from '../../utils/profileOdia';

/** Opens "Print to scale" for some plots of a village in the RI circle: a plot on the map, a whole khata, or a demarcation case. */
export function ScalePrintButton({ profile, language, village, plots, khata, known, trace, label, className }: {
  profile: RIProfile; language: 'en' | 'or'; village: VillageRef;
  /** Plot numbers, or the plot tapped on the map. */
  plots: string[] | PlotFeature;
  khata?: PrintInput['khata'];
  /** RoRs already read on this screen, so they are not asked for again. */
  known?: { khata: string; record: RoRRecord }[];
  trace?: Omit<NonNullable<PrintInput['trace']>, 'missing'>;
  label: string; className: string;
}) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const [state, setState] = useState<{ busy?: boolean; message?: string }>({});
  const life = useRef<AbortController | null>(null);
  const close = useRef<(() => void) | null>(null);
  useEffect(() => () => { life.current?.abort(); close.current?.(); }, []);
  const target = `${village.village}/${khata?.no ?? ''}/${Array.isArray(plots) ? plots.join(',') : plots.properties.revenue_plot}`;
  useEffect(() => { life.current?.abort(); setState({}); }, [target]);

  const open = async () => {
    const call = new AbortController();
    life.current?.abort(); life.current = call;
    setState({ busy: true });
    try {
      const [{ openPrint }, sheet] = await Promise.all([import('../../lib/scalePrint/print'), villageSheet(village.district, village.tahasil, village.village, call.signal)]);
      if (call.signal.aborted) return;
      const chosen = Array.isArray(plots) ? sheet.filter(f => plots.includes(f.properties.revenue_plot ?? '')) : [plots];
      if (!chosen.length) {
        setState({ message: !sheet.length ? t('This village is not in the 4kGeo map yet.', 'ଏହି ଗ୍ରାମ 4kGeo ମାନଚିତ୍ରରେ ନାହିଁ।')
          : khata ? t('None of the plots of this khata are on the 4kGeo map.', 'ଏହି ଖତିୟାନର କୌଣସି ପ୍ଲଟ 4kGeo ମାନଚିତ୍ରରେ ନାହିଁ।')
            : t('This plot is not on the 4kGeo map of the village.', 'ଏହି ପ୍ଲଟ ଗ୍ରାମର 4kGeo ମାନଚିତ୍ରରେ ନାହିଁ।') });
        return;
      }
      const missing = Array.isArray(plots) ? plots.filter(plot => !chosen.some(f => f.properties.revenue_plot === plot)) : [];
      const names = language === 'or' ? odiaProfileLabels(profile) : { district: profile.district, tahasil: profile.tahasil, circle: profile.riCircle };
      const records = new Map((known ?? []).filter(item => item.record.complete)
        .map(item => [`${village.district}/${village.tahasil}/${village.village}/${item.khata}`, item.record] as const));
      setState({});
      close.current = openPrint({
        village, plots: chosen, khata, sheet, records, lang: language,
        place: language === 'or' ? `ତହସିଲ ${names.tahasil}, ଜିଲ୍ଲା ${names.district}` : `${names.tahasil} tahasil, ${names.district}`,
        hint: names.circle ? `${t('RI circle', 'ରାଜସ୍ୱ ମଣ୍ଡଳ')} ${names.circle}` : '',
        ...(trace ? { trace: { ...trace, missing } } : {}),
      }, () => { close.current = null; });
    } catch {
      if (!call.signal.aborted) setState({ message: t('The village map could not be loaded. Please try again.', 'ଗ୍ରାମ ନକ୍ସା ଆସିଲା ନାହିଁ। ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।') });
    }
  };

  return <>
    <button type="button" className={className} disabled={state.busy} onClick={() => void open()} data-scale-print>
      <Printer aria-hidden="true" className="h-3.5 w-3.5" />{state.busy ? t('Loading the village map…', 'ଗ୍ରାମ ନକ୍ସା ଆସୁଛି…') : label}</button>
    {state.message && <span className="self-center text-sm text-amber-800" role="status">{state.message}</span>}
  </>;
}
