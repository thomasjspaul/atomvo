import { Card } from "../ui";
import type { Metric, Part, WatchKey } from "../../lib/segments";
import type { InsightsBodyDay } from "../../types";
import { SegmentTrend } from "./SegmentTrend";

/** The body-part trends the user has pinned, e.g. torso fat and leg muscle. */
export function WatchingCard({
  body,
  imperial,
  watch,
}: {
  body: InsightsBodyDay[];
  imperial: boolean;
  watch: WatchKey[];
}) {
  return (
    <Card className="space-y-4">
      <h2 className="text-sm font-medium">Watching</h2>
      {watch.length === 0 && (
        <p className="text-xs text-[var(--text-dim)]">
          Tap a part on the body map, then “Watch this”, to keep its trend here.
        </p>
      )}
      {watch.map((k) => {
        const [part, metric] = k.split(":") as [Part, Metric];
        return <SegmentTrend key={k} body={body} part={part} metric={metric} imperial={imperial} />;
      })}
      {watch.length > 0 && (
        <p className="text-[11px] text-[var(--text-dim)]">
          Dots are single readings, which swing with water and food; the line is the trend. ✓ means
          less fat or more muscle.
        </p>
      )}
    </Card>
  );
}
