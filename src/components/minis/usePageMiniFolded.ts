import { useAuth } from '@/features/auth/AuthContext';
import { isImpersonating } from '@/features/auth/orgRoles';
import { useRailDismissed } from '@/components/setup/useRailDismissed';
import { MINIS, resolveMiniRole, type RegisteredPageKey } from '@/lib/minis';

/**
 * A page mini's folded state, shared by the mini and any button that opens it (the run of
 * show's Guide button): both read the same flag, so either one updates the other.
 * `available` is false when the viewer's role has no mini on this page.
 */
export function usePageMiniFolded(page: RegisteredPageKey, foldedByDefault = false) {
  const { hasRole, isSuperAdmin, roles, viewAsRole, viewAsUser, currentOrg } = useAuth();
  const [folded, fold, unfold] = useRailDismissed(`mini.${page}`, currentOrg?.id ?? null, {
    defaultDismissed: foldedByDefault,
  });
  const role = resolveMiniRole(MINIS[page], {
    hasRole,
    isSuperAdmin,
    impersonating: isImpersonating({ isSuperAdmin, roles, viewAsRole, viewAsUser }),
  });
  return { folded, fold, unfold, role, available: role !== null && !!MINIS[page].variants[role] };
}
