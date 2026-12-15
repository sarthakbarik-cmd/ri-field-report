import { useCallback, useEffect, useRef } from 'react';
import { useAuth } from './AuthContext';
import { heirFieldOn, type HeirField, type HeirScreen } from '../utils/heirFields';
import type { HeirFieldChoices } from '../utils/heirFields';

/**
 * The heir details a screen shows, from the RI's profile (so the choice follows them to every device).
 * Signed out, the defaults apply and changes are not kept.
 */
export function useHeirFields(screen: HeirScreen) {
  const { userProfile, updateProfile } = useAuth();
  const choices = userProfile?.heirFields;
  // Changes made before the previous save comes back build on it, so quick clicks are all kept.
  const latest = useRef<HeirFieldChoices>(choices);
  const pending = useRef(0);
  useEffect(() => { if (!pending.current) latest.current = choices; }, [choices]);
  const on = useCallback((field: HeirField) => heirFieldOn(choices, screen, field), [choices, screen]);
  const set = useCallback((field: HeirField, value: boolean) => {
    if (!userProfile) return Promise.resolve();
    const next = { ...latest.current, [screen]: { ...latest.current?.[screen], [field]: value } };
    latest.current = next;
    pending.current += 1;
    return updateProfile({ heirFields: next }).finally(() => { pending.current -= 1; });
  }, [screen, userProfile, updateProfile]);
  return { on, set, canSave: Boolean(userProfile) };
}
