import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// n8n-facing API routes authenticate with a shared secret header instead of
// a Clerk session, so they must never be gated behind Clerk auth.
const isAgentApiRoute = createRouteMatcher(["/api/agent(.*)"]);

// Everything under /dashboard and /onboarding requires a signed-in user.
// Every other route (landing page, privacy/terms, sign-in/sign-up, agent API)
// stays public.
const isProtectedRoute = createRouteMatcher(["/dashboard(.*)", "/onboarding(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  if (isAgentApiRoute(req)) {
    return;
  }

  if (isProtectedRoute(req)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
