// Every module's Bhulekh lookup now uses the one shared land lookup (Khata · Plot · Village · Owner name · Map).
import type { RIProfile } from '../../types';
import { LandLookup, type CorrectionKhata, type KhataSelection } from '../land/LandLookup';

export type { CorrectionKhata, KhataSelection };

type Plot = { plot: string; kisam: string; area: string };

export function BhulekhKhataLookup({ uid, profile, onPlot, onKhata, onCorrection, initialVillage = '', initialKhata = '', language = 'en', collapsePlots }: {
  uid: string; profile: RIProfile; referenceOnly?: boolean; language?: 'en' | 'or';
  /** Show the plot rows closed, one click to open. */
  collapsePlots?: boolean;
  initialVillage?: string; initialKhata?: string;
  onPlot?: (record: KhataSelection & Plot) => void;
  onKhata?: (record: KhataSelection) => void;
  onCorrection?: (record: CorrectionKhata) => void;
}) {
  const purpose = onCorrection ? 'correction' : onKhata ? 'khata' : onPlot ? 'plot' : 'reference';
  return <LandLookup uid={uid} profile={profile} language={language} purpose={purpose}
    initialVillage={initialVillage} initialKhata={initialKhata} onCorrection={onCorrection} onKhata={onKhata} onPlot={onPlot} collapsePlots={collapsePlots} />;
}
