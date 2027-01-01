import { useState } from "react";
import { Card } from "../ui";
import { kgToLb } from "../../lib/format";
import {
  METRIC_COLOR,
  PART_KEYS,
  segmentChange,
  segmentSeries,
  type Metric,
  type Part,
  type WatchKey,
} from "../../lib/segments";
import type { BodySegmentKey, InsightsBodyDay } from "../../types";
import { SegmentTrend } from "./SegmentTrend";

// Right half as seen on screen; the left half is the same shapes mirrored around x = 170.
const ARM =
  "M211 67C221 70 226 82 227 98C229 116 236 132 239 150C240 162 243 172 242 183C240 193 232 193 231 184C230 172 226 161 222 150C215 134 210 119 208 103C212 92 213 79 211 67Z";
const LEG =
  "M202 181C206 201 204 222 200 240C203 256 201 273 196 290L195 305C200 309 204 313 201 316L184 316C181 311 184 301 183 290C178 273 179 256 180 242C177 224 173 207 172 194C184 191 194 187 202 181Z";
const TORSO =
  "M161 45L179 45C179 55 185 59 198 62C206 64 208 71 208 79C208 92 205 100 203 110C199 124 196 134 196 146C196 158 200 166 201 177C192 184 181 188 170 190C159 188 148 184 139 177C140 166 144 158 144 146C144 134 141 124 137 110C135 100 132 92 132 79C132 71 134 64 142 62C155 59 161 55 161 45Z";

/** Where each label sits and which point on the body its line touches. Left is drawn on the left, as in the Wyze app. */
const CALLOUTS: {
  key: BodySegmentKey;
  part: Part;
  label: string;
  x: number;
  y: number;
  end: boolean; // right-hand column
  line: string;
  dot: [number, number];
}[] = [
  { key: "left_arm", part: "arms", label: "Left arm", x: 0, y: 74, end: false, line: "M66 88H119", dot: [119, 88] },
  { key: "right_arm", part: "arms", label: "Right arm", x: 340, y: 74, end: true, line: "M274 88H221", dot: [221, 88] },
  { key: "trunk", part: "torso", label: "Torso", x: 340, y: 148, end: true, line: "M282 162H252L220 140H170", dot: [170, 140] },
  { key: "left_leg", part: "legs", label: "Left leg", x: 0, y: 224, end: false, line: "M66 238H151", dot: [151, 238] },
  { key: "right_leg", part: "legs", label: "Right leg", x: 340, y: 224, end: true, line: "M274 238H189", dot: [189, 238] },
];

/** The newest per-limb reading on a body outline; tap a part to see its trend below. */
export function BodyMap({
  body,
  latest,
  imperial,
  watch,
  onWatch,
}: {
  body: InsightsBodyDay[];
  latest: InsightsBodyDay;
  imperial: boolean;
  watch: WatchKey[];
  onWatch: (v: WatchKey[]) => void;
}) {
  const [metric, setMetric] = useState<Metric>("fat");
  const [part, setPart] = useState<Part>("torso");
  const u = imperial ? "lb" : "kg";
  const color = METRIC_COLOR[metric];
  const fmt = (kg: number) => (imperial ? kgToLb(kg) : kg).toFixed(1);
  const key: WatchKey = `${part}:${metric}`;
  const watched = watch.includes(key);

  const region = (p: Part) => ({
    fill: color,
    fillOpacity: part === p ? 0.55 : 0.16,
    stroke: color,
    strokeWidth: 1.5,
    strokeLinejoin: "round" as const,
    style: { cursor: "pointer" },
    onClick: () => setPart(p),
  });

  return (
    <Card>
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-sm font-medium">Body map</h2>
        <span className="text-[11px] text-[var(--text-dim)]">
          {new Date(`${latest.date}T00:00:00Z`).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
            timeZone: "UTC",
          })}
        </span>
      </div>
      <div className="mx-auto mb-3 flex max-w-60 gap-1 rounded-xl bg-[var(--surface-2)] p-1 text-sm">
        {(["fat", "muscle"] as const).map((m) => (
          <button
            key={m}
            aria-pressed={metric === m}
            onClick={() => {
              setMetric(m);
              setPart(m === "fat" ? "torso" : "legs");
            }}
            className={`flex-1 rounded-lg py-1.5 capitalize ${
              metric === m ? "bg-[var(--surface)] font-medium" : "text-[var(--text-dim)]"
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      <svg viewBox="0 0 340 322" className="mx-auto block w-full max-w-md" role="group" aria-label={`${metric} by body part`}>
        <ellipse cx="170" cy="24" rx="15" ry="19" fill="none" stroke="var(--text-dim)" strokeWidth="1.5" />
        <path d={TORSO} {...region("torso")} />
        {["", "translate(340 0) scale(-1 1)"].map((t) => (
          <g key={t} transform={t || undefined}>
            <path d={ARM} {...region("arms")} />
            <path d={LEG} {...region("legs")} />
          </g>
        ))}

        {CALLOUTS.map((c) => {
          const s = latest.segments?.[c.key];
          const kg = metric === "fat" ? s?.fat_kg : s?.muscle_kg;
          const ch = segmentChange(segmentSeries(body, [c.key], metric));
          const delta = ch?.clear ? `${ch.kg < 0 ? "▼" : "▲"} ${fmt(Math.abs(ch.kg))}` : ch ? "steady" : "";
          const on = part === c.part;
          return (
            <g
              key={c.key}
              role="button"
              tabIndex={0}
              aria-pressed={on}
              aria-label={`${c.label} ${metric}: ${kg == null ? "no reading" : `${fmt(kg)} ${u}`}. Show trend`}
              style={{ cursor: "pointer" }}
              onClick={() => setPart(c.part)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                setPart(c.part);
              }}
            >
              <rect x={c.end ? 262 : 0} y={c.y - 14} width="78" height="52" fill="transparent" />
              <path d={c.line} fill="none" stroke="var(--text-dim)" strokeWidth="1" />
              <circle cx={c.dot[0]} cy={c.dot[1]} r="4" fill={color} stroke="var(--surface)" strokeWidth="2" />
              <g textAnchor={c.end ? "end" : "start"}>
                <text x={c.x} y={c.y} fontSize="11" fill={on ? "var(--text)" : "var(--text-dim)"}>
                  {c.label}
                </text>
                <text x={c.x} y={c.y + 18} fontSize="16" fontWeight="600" fill="var(--text)">
                  {kg == null ? "–" : fmt(kg)}
                  <tspan fontSize="11" fontWeight="400" fill="var(--text-dim)"> {u}</tspan>
                </text>
                <text x={c.x} y={c.y + 32} fontSize="10" fill="var(--text-dim)">
                  {delta}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
      <p className="mb-3 mt-1 text-center text-[11px] text-[var(--text-dim)]">
        Arrows show the change over the range picked above. Tap a part for its trend.
      </p>

      <SegmentTrend
        body={body}
        part={part}
        metric={metric}
        imperial={imperial}
        action={
          <button
            className="shrink-0 rounded-lg border border-[var(--border)] px-2 py-1"
            onClick={() => onWatch(watched ? watch.filter((k) => k !== key) : [...watch, key])}
          >
            <span className="block text-[11px]">{watched ? "Stop watching" : "Watch this"}</span>
          </button>
        }
      />
      {metric === "fat" && PART_KEYS[part][0] === "trunk" && (
        <p className="mt-2 text-[11px] text-[var(--text-dim)]">
          Torso is the whole trunk: chest, back and belly. For belly fat itself, a weekly waist
          measurement (below) is the better check.
        </p>
      )}
    </Card>
  );
}
