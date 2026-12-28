import { cache } from "react";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { Tenant, TenantMember } from "@/lib/generated/prisma/client";

export const ACTIVE_TENANT_COOKIE = "active_tenant_id";

export type CurrentTenant = {
  tenant: Tenant;
  membership: TenantMember;
};

/**
 * Resolves the "active" tenant for a signed-in Clerk user.
 *
 * Resolution order:
 * 1. The `active_tenant_id` cookie, if it points to a tenant the user
 *    actually belongs to.
 * 2. Otherwise, the user's first tenant membership (by creation date), and
 *    the cookie is (best-effort) updated to match.
 *
 * Returns `null` if the user has no tenant memberships at all, so callers
 * can redirect to `/onboarding`.
 */
export const getCurrentTenant = cache(async function getCurrentTenant(
  clerkUserId: string,
): Promise<CurrentTenant | null> {
  const cookieStore = await cookies();
  const activeTenantId = cookieStore.get(ACTIVE_TENANT_COOKIE)?.value;

  if (activeTenantId) {
    const membership = await prisma.tenantMember.findUnique({
      where: { clerkUserId_tenantId: { clerkUserId, tenantId: activeTenantId } },
      include: { tenant: true },
    });

    if (membership) {
      return { tenant: membership.tenant, membership };
    }
  }

  const fallbackMembership = await prisma.tenantMember.findFirst({
    where: { clerkUserId },
    include: { tenant: true },
    orderBy: { createdAt: "asc" },
  });

  if (!fallbackMembership) {
    return null;
  }

  trySetActiveTenantCookie(cookieStore, fallbackMembership.tenantId);

  return { tenant: fallbackMembership.tenant, membership: fallbackMembership };
});

/**
 * Cookie mutations are only allowed from Server Actions and Route Handlers.
 * `getCurrentTenant` is also called from Server Components during render, so
 * we best-effort set the cookie and silently ignore the "cannot set cookie
 * outside a Server Action / Route Handler" error in that context.
 */
function trySetActiveTenantCookie(
  cookieStore: Awaited<ReturnType<typeof cookies>>,
  tenantId: string,
) {
  try {
    cookieStore.set(ACTIVE_TENANT_COOKIE, tenantId, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  } catch {
    // Called from a Server Component render — cookie will be set next time
    // this resolves from a Server Action or Route Handler instead.
  }
}
