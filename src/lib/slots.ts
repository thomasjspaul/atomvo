import { useMemo } from "react";
import { useExerciseCatalog } from "./queries";
import { matchesSlot, tagExercise, type ExerciseTags, type SlotCriteria } from "../../shared/muscles";
import type { ExerciseCatalogItem } from "../types";

export type TaggedExercise = ExerciseCatalogItem & { tags: ExerciseTags };

/** The exercise catalog with muscle sub-group / movement tags, computed once per load. */
export function useTaggedCatalog(): { exercises: TaggedExercise[]; isLoading: boolean } {
  const catalog = useExerciseCatalog();
  const exercises = useMemo(
    () =>
      (catalog.data?.exercises ?? []).map((e) => {
        // Name rules first (reviewed, consistent); AI tags fill the gaps.
        const rules = tagExercise(e.name, e.muscle);
        const tags =
          !rules.movement && e.ai_tags && (e.ai_tags.movement || e.ai_tags.targets.length)
            ? e.ai_tags
            : rules;
        return { ...e, tags };
      }),
    [catalog.data],
  );
  return { exercises, isLoading: catalog.isLoading };
}

/**
 * Catalog exercises that fit a slot, best first: ones whose main tag is one of
 * the slot's muscles, then ones you've done (most recent first), then by name.
 */
export function slotMatches(
  exercises: TaggedExercise[],
  crit: SlotCriteria,
  equipment?: string | null,
): TaggedExercise[] {
  const out = exercises.filter(
    (e) =>
      matchesSlot(e.tags, e.muscle, crit) && (!equipment || e.equipment === equipment),
  );
  const primaryHit = (e: TaggedExercise) =>
    !crit.targets.length || (e.tags.targets[0] && crit.targets.includes(e.tags.targets[0]))
      ? 0
      : 1;
  return out.sort(
    (a, b) =>
      primaryHit(a) - primaryHit(b) ||
      (b.last_done ?? "").localeCompare(a.last_done ?? "") ||
      a.name.length - b.name.length ||
      a.name.localeCompare(b.name),
  );
}

/** Movements that actually occur among exercises tagged with any of `targets`. */
export function movementsFor(exercises: TaggedExercise[], targets: string[]): Set<string> {
  const out = new Set<string>();
  for (const e of exercises) {
    if (e.tags.movement && e.tags.targets.some((t) => targets.includes(t))) out.add(e.tags.movement);
  }
  return out;
}
