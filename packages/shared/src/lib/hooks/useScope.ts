import { useSyncExternalStore } from 'react';
import { useAuth } from '@shared/store/AuthContext';
import { useSurface } from '@shared/lib/surface';
import { safeStorage } from '@shared/lib/storage';
import { cacheInvalidate } from '@shared/lib/cache';
import { SESSION_ORG_STORAGE_KEY } from '@shared/api/client';

export interface Scope {
  isPowerUser: boolean;
  isOrgAdmin: boolean;
  /** The session society: picked in the admin header (Superadmin) or the user's own society. */
  organizationId: string | undefined;
  scopedCommunityId: string | undefined;
  canViewOrg: boolean;
  canViewCommunity: boolean;
  /** Page-level society picker: never — the society always comes from the session. */
  showOrgFilter: boolean;
  showCommunityFilter: boolean;
  /** Superadmin on the admin portal: may change the session society in the header. */
  canSwitchOrg: boolean;
}

// ---------------------------------------------------------------- session society (admin header)
// Kept in localStorage; ApiClient sends it as X-Organization-Id on every request.

const listeners = new Set<() => void>();
let sessionOrgId: string | null = safeStorage.get(SESSION_ORG_STORAGE_KEY);

/** Change the session society (admin header). Cleared on login/logout. */
export function setSessionOrganizationId(id: string | null) {
  if (id === sessionOrgId) return;
  sessionOrgId = id;
  if (id) safeStorage.set(SESSION_ORG_STORAGE_KEY, id);
  else safeStorage.remove(SESSION_ORG_STORAGE_KEY);
  cacheInvalidate();
  listeners.forEach((l) => l());
}

export function useSessionOrganizationId(): string | null {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => sessionOrgId,
  );
}

// ---------------------------------------------------------------- scope

export function useScope(): Scope {
  const { user, roles } = useAuth();
  const surface = useSurface();
  const sessionOrg = useSessionOrganizationId();
  const perms = user?.permissions ?? [];

  const isPowerUser = roles.some((r) => /^(poweruser|superadmin)$/i.test(r));
  const isOrgAdmin = !isPowerUser && roles.some((r) => /organizationadmin/i.test(r));

  const canViewOrg = isPowerUser || perms.includes('Organization:0');
  const canViewCommunity = isPowerUser || isOrgAdmin || perms.includes('Community:0');

  const scopedCommunityId = !isPowerUser && !isOrgAdmin ? user?.communityId ?? undefined : undefined;

  const canSwitchOrg = surface === 'admin' && isPowerUser;

  return {
    isPowerUser,
    isOrgAdmin,
    organizationId: (canSwitchOrg ? sessionOrg : null) ?? user?.organizationId ?? undefined,
    scopedCommunityId,
    canViewOrg,
    canViewCommunity,
    showOrgFilter: false,
    showCommunityFilter: (isPowerUser || isOrgAdmin) && canViewCommunity,
    canSwitchOrg,
  };
}
