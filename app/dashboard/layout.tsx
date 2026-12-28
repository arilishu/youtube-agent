import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { SignOutButton } from "@clerk/nextjs";
import { getCurrentTenant } from "@/lib/tenant";
import { DashboardSidebar } from "@/components/dashboard/DashboardSidebar";

export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    redirect("/onboarding");
  }

  return (
    <div className="flex flex-1 bg-slate-50">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white p-6 sm:flex sm:flex-col">
        <div className="mb-8">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Workspace
          </p>
          <p className="mt-1 truncate text-base font-semibold text-slate-900">
            {currentTenant.tenant.name}
          </p>
        </div>
        <DashboardSidebar />
        <div className="mt-auto pt-6">
          <SignOutButton>
            <button className="w-full rounded-md border border-slate-300 px-3 py-2 text-left text-sm font-medium text-slate-600 hover:bg-slate-100">
              Sign out
            </button>
          </SignOutButton>
        </div>
      </aside>
      <main className="flex-1 px-6 py-8 sm:px-10">{children}</main>
    </div>
  );
}
