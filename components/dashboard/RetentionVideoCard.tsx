interface CurvePoint {
  elapsedVideoTimeRatio: number;
  audienceWatchRatio: number;
}

const SPARKLINE_WIDTH = 160;
const SPARKLINE_HEIGHT = 48;

/** Builds an SVG `<polyline points="...">` value straight from the stored curve JSON — no charting library. */
function buildSparklinePoints(curve: CurvePoint[]): string {
  if (curve.length === 0) return "";

  return [...curve]
    .sort((a, b) => a.elapsedVideoTimeRatio - b.elapsedVideoTimeRatio)
    .map((point) => {
      const x = Math.min(1, Math.max(0, point.elapsedVideoTimeRatio)) * SPARKLINE_WIDTH;
      const y =
        SPARKLINE_HEIGHT - Math.min(1, Math.max(0, point.audienceWatchRatio)) * SPARKLINE_HEIGHT;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export function RetentionVideoCard({
  videoTitle,
  avgViewPercentage,
  ctr,
  curve,
  aiSuggestion,
  analyzedAt,
}: {
  videoTitle: string;
  avgViewPercentage: number | null;
  ctr: number | null;
  curve: CurvePoint[];
  aiSuggestion: string | null;
  analyzedAt: string;
}) {
  const points = buildSparklinePoints(curve);
  const isLowRetention = avgViewPercentage != null && avgViewPercentage < 40;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-4">
        <p className="text-sm font-semibold text-slate-900">{videoTitle}</p>
        {isLowRetention && (
          <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
            Retention Alert
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-400">
        Analyzed{" "}
        {new Date(analyzedAt).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        })}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
        <div>
          <p className="text-xs uppercase text-slate-400">Avg. view %</p>
          <p className="mt-1 font-semibold text-slate-900">
            {avgViewPercentage != null ? `${avgViewPercentage.toFixed(1)}%` : "—"}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase text-slate-400">CTR</p>
          <p className="mt-1 font-semibold text-slate-900">
            {ctr != null ? `${(ctr * 100).toFixed(2)}%` : "—"}
          </p>
        </div>
      </div>

      <div className="mt-4">
        <p className="text-xs uppercase text-slate-400">Retention curve</p>
        {points ? (
          <svg
            viewBox={`0 0 ${SPARKLINE_WIDTH} ${SPARKLINE_HEIGHT}`}
            className="mt-2 h-12 w-full text-blue-600"
          >
            <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        ) : (
          <p className="mt-2 text-xs text-slate-400">No curve data.</p>
        )}
      </div>

      {aiSuggestion && (
        <div className="mt-4 rounded-md bg-slate-50 p-3 text-sm text-slate-700">{aiSuggestion}</div>
      )}
    </div>
  );
}
