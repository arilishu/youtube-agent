import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { getCurrentTenant } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";
import { channelRecentVideosByChannelId, YoutubeQuotaExceededError } from "@/lib/youtube";
import { parseVariants } from "@/lib/thumbnail-tests";
import { CreateThumbnailTestForm } from "@/components/dashboard/CreateThumbnailTestForm";
import { ThumbnailTestCard } from "@/components/dashboard/ThumbnailTestCard";

export default async function ThumbnailsPage() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const currentTenant = await getCurrentTenant(userId);
  if (!currentTenant) {
    redirect("/onboarding");
  }

  const tenantId = currentTenant.tenant.id;

  const [tests, config] = await Promise.all([
    prisma.thumbnailTest.findMany({ where: { tenantId }, orderBy: { id: "desc" } }),
    prisma.tenantConfig.findUnique({ where: { tenantId } }),
  ]);

  let recentVideos: { videoId: string; title: string }[] = [];
  let videoFetchWarning: string | null = null;
  if (config?.youtubeChannelId) {
    try {
      const videos = await channelRecentVideosByChannelId(config.youtubeChannelId);
      recentVideos = videos.map((video) => ({ videoId: video.videoId, title: video.title }));
    } catch (err) {
      videoFetchWarning =
        err instanceof YoutubeQuotaExceededError
          ? "YouTube quota is exhausted for today — enter a video ID manually below."
          : "Could not load recent videos from YouTube — enter a video ID manually below.";
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-900">Thumbnail A/B tests</h1>
      <p className="mt-1 text-sm text-slate-500">
        Track manual thumbnail experiments. YouTube Agent never changes your thumbnails — you swap
        them yourself in YouTube Studio and record the CTR impact here.
      </p>

      <div className="mt-6 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-medium text-slate-700">New test</h2>
        {!config?.youtubeChannelId && (
          <p className="mt-1 text-xs text-slate-400">
            Connect your YouTube channel in Settings to pick from your recent videos, or enter a
            video ID manually below.
          </p>
        )}
        {videoFetchWarning && <p className="mt-1 text-xs text-amber-600">{videoFetchWarning}</p>}
        <div className="mt-4">
          <CreateThumbnailTestForm videos={recentVideos} />
        </div>
      </div>

      <div className="mt-6 space-y-4">
        {tests.map((test) => (
          <ThumbnailTestCard
            key={test.id}
            test={{
              id: test.id,
              videoTitle: test.videoTitle,
              youtubeVideoId: test.youtubeVideoId,
              status: test.status,
              variants: parseVariants(test.variants),
              winner: test.winner,
              ctrDelta: test.ctrDelta,
            }}
          />
        ))}
        {tests.length === 0 && (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-500">
            No thumbnail tests yet. Create one above.
          </div>
        )}
      </div>
    </div>
  );
}
