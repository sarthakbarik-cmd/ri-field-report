// G-form plot particulars now come from the shared land lookup: plot → khata from Bhulekh's plot lists,
// then kisam and area from the Bhulekh RoR (no BhuNaksha server call).
import type { RIProfile } from '../../types';
import { LandLookup, type VerifiedPlot } from '../land/LandLookup';

export type { VerifiedPlot };

export function GFormPlotLookup({ uid, profile, onMatch, onPending, language = 'en', initialVillage }: {
  uid: string; profile: RIProfile; onMatch?: (plot: VerifiedPlot) => void; onPending?: (pending: boolean) => void;
  referenceOnly?: boolean; language?: 'en' | 'or';
  /** Village code to start with (the last form's village); the cursor then waits in the plot box. */
  initialVillage?: string;
}) {
  return <LandLookup uid={uid} profile={profile} language={language} purpose="verifiedPlot" onMatch={onMatch} onPending={onPending}
    initialVillage={initialVillage} focusPlot={Boolean(initialVillage)} />;
}
