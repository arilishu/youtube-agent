import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { getCurrentTenant } from "@/lib/tenant";
import { OnboardingWizard } from "@/components/onboarding/OnboardingWizard";

export default async function OnboardingPage() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const currentTenant = await getCurrentTenant(userId);
  if (currentTenant) {
    redirect("/dashboard");
  }

  return (
    <div className="flex flex-1 flex-col bg-slate-50 px-4 py-16">
      <div className="mx-auto mb-10 max-w-2xl text-center">
        <h1 className="text-2xl font-bold text-slate-900">Set up your workspace</h1>
        <p className="mt-2 text-slate-600">
          A few quick steps and YouTube Agent will start tracking your niche.
        </p>
      </div>
      <OnboardingWizard />
    </div>
  );
}
