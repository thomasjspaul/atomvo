import { Hono } from "hono";
import type { AppContext } from "../env";
import { lbToKg } from "../nutrition";
import { optNum } from "../util";
import { recomputeTarget } from "../service";
import { insertWeight } from "./weights";

export const ingest = new Hono<AppContext>();

/**
 * POST /api/ingest/weight  — for Home Assistant or a script to send a weigh-in. Auth: `X-Ingest-Secret` header (see auth.ts / ingestAuth),
 * with the Access service-token policy as the outer layer.
 *
 * Body: { weight_lb? , weight_kg? , body_fat_pct? , bmr? , muscle_mass_lb? ,
 *         muscle_mass_kg? , measured_at? }
 */
ingest.post("/weight", async (c) => {
  const b = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!b) return c.json({ error: "invalid JSON body" }, 400);

  const kg = optNum(b.weight_kg);
  const lb = optNum(b.weight_lb);
  const weightKg = kg ?? (lb != null ? lbToKg(lb) : null);
  if (weightKg == null || weightKg <= 0 || weightKg > 400) {
    return c.json({ error: "weight_lb or weight_kg required" }, 400);
  }

  const muscleKg =
    optNum(b.muscle_mass_kg) ??
    (optNum(b.muscle_mass_lb) != null ? lbToKg(optNum(b.muscle_mass_lb)!) : null);

  const w = await insertWeight(c.env, {
    weight_kg: weightKg,
    measured_at: b.measured_at ? String(b.measured_at) : undefined,
    body_fat_pct: optNum(b.body_fat_pct),
    bmr_kcal: optNum(b.bmr ?? b.bmr_kcal),
    muscle_mass_kg: muscleKg,
    source: "wyze_ha",
    raw: b,
  });

  await recomputeTarget(c.env, "manual").catch(() => null);
  return c.json({ ok: true, weight: w });
});
