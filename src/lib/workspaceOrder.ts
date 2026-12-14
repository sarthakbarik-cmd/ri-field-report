import { useEffect, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { isDefaultOrder, orderModules } from '../modules';

/**
 * The RI's own workspace order is kept on their profile in the cloud, so it follows them to every device. A copy
 * on this device shows it straight away while the profile loads; it is only a layout preference, not case data.
 */
const cacheKey = (uid: string) => `ri-workspace-order:${uid}`;

function readCache(uid?: string): string[] | undefined {
  if (!uid) return undefined;
  try {
    const value = JSON.parse(localStorage.getItem(cacheKey(uid)) ?? 'null');
    return Array.isArray(value) && value.every(item => typeof item === 'string') ? value : undefined;
  } catch {
    return undefined;
  }
}

function writeCache(uid: string, order?: string[]) {
  try {
    if (order?.length) localStorage.setItem(cacheKey(uid), JSON.stringify(order));
    else localStorage.removeItem(cacheKey(uid));
  } catch {
    // Storage full or blocked: the order still comes from the profile.
  }
}

export function useWorkspaceOrder() {
  const { user, userProfile, updateProfile } = useAuth();
  const uid = user?.uid;
  const saved = userProfile ? userProfile.workspaceOrder : readCache(uid);
  const savedKey = JSON.stringify(saved ?? []);

  useEffect(() => {
    if (uid && userProfile) writeCache(uid, userProfile.workspaceOrder);
  }, [uid, userProfile, savedKey]);

  const ordered = useMemo(() => orderModules(saved), [savedKey]);

  /** Saves an order to the RI's profile; the default order is saved as "none" so later default changes apply. */
  async function save(order: string[]) {
    await updateProfile({ workspaceOrder: isDefaultOrder(order) ? [] : order });
  }

  return { modules: ordered, save, canSave: !!user };
}
