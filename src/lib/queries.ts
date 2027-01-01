import { useEffect } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { useGymSource } from "./gymSource";
import type { BodyDay } from "./strength";
import type {
  BodyMeasurement,
  ExerciseCleanupSuggestion,
  ExerciseRename,
  LoggedExercise,
  StrengthPoint,
  ActiveWorkoutResponse,
  DayResponse,
  ExerciseCatalogEntry,
  ExerciseCatalogItem,
  ExercisePickGroupsResponse,
  MuscleBalanceResponse,
  MuscleProgressResponse,
  DuplicatePair,
  SetCoachResponse,
  ShareLink,
  SharedWorkoutDetail,
  SharedWorkoutSummary,
  WorkoutSession,
  ExerciseProgressResponse,
  ExerciseSearchResponse,
  ExerciseSuggestion,
  ExerciseSuggestResponse,
  FavouritesResponse,
  GymsResponse,
  LogMealResponse,
  MealsListResponse,
  MemoryResponse,
  InsightsResponse,
  SettingsResponse,
  StatsResponse,
  TargetHistoryResponse,
  Weight,
  WeightTrendPoint,
  WeightsResponse,
  WhoopImportResult,
  WhoopStatus,
  CardioSummary,
  WorkoutHistoryResponse,
  WorkoutSessionDetail,
  WorkoutTemplate,
  WorkoutTemplatesResponse,
  WyzeCodeTicket,
  WyzeConnectResult,
  WyzeImportResult,
  WyzeStatus,
} from "../types";

type TemplateItemInput = {
  name: string;
  catalog_id?: string | null;
  target_sets?: number | null;
  target_reps?: string | null;
  target_rpe?: number | null;
  position?: number;
  alternatives?: { name: string; catalog_id?: string | null }[];
};

export function useDay(date?: string) {
  return useQuery({
    queryKey: ["day", date ?? "today"],
    queryFn: () => api.get<DayResponse>(`/api/day${date ? `?date=${date}` : ""}`),
  });
}

export function useMeals(date: string) {
  return useQuery({
    queryKey: ["meals", date],
    queryFn: () => api.get<MealsListResponse>(`/api/meals?date=${date}`),
  });
}

export function useStats(range: 14 | 30 | 90 | 180 | 365 | 730, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["stats", range],
    queryFn: () => api.get<StatsResponse>(`/api/stats?range=${range}`),
  });
}

export type InsightRange = "30" | "90" | "180" | "365" | "all";

export function useInsights(range: InsightRange, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["insights", range],
    queryFn: () => api.get<InsightsResponse>(`/api/insights?range=${range}`),
  });
}

export function useSettings() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: () => api.get<SettingsResponse>("/api/settings"),
  });
}

export function useFavourites() {
  return useQuery({
    queryKey: ["favourites"],
    queryFn: () => api.get<FavouritesResponse>("/api/favourites"),
  });
}

export function useMemory() {
  return useQuery({
    queryKey: ["memory"],
    queryFn: () => api.get<MemoryResponse>("/api/memory"),
  });
}

export function useWeights() {
  return useQuery({
    queryKey: ["weights"],
    queryFn: () => api.get<WeightsResponse>("/api/weights"),
  });
}

export function useWeightTrend(days = 90) {
  return useQuery({
    queryKey: ["weight-trend", days],
    queryFn: () => api.get<{ trend: WeightTrendPoint[] }>(`/api/weights/trend?days=${days}`),
  });
}

export function useTargetHistory() {
  return useQuery({
    queryKey: ["target-history"],
    queryFn: () => api.get<TargetHistoryResponse>("/api/targets/history"),
  });
}

/** Invalidate everything that a new/changed entry can affect. */
export function useInvalidateAll() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["day"] }),
      qc.invalidateQueries({ queryKey: ["meals"] }),
      qc.invalidateQueries({ queryKey: ["stats"] }),
      qc.invalidateQueries({ queryKey: ["insights"] }),
      qc.invalidateQueries({ queryKey: ["memory"] }),
      qc.invalidateQueries({ queryKey: ["favourites"] }),
      qc.invalidateQueries({ queryKey: ["target-history"] }),
      qc.invalidateQueries({ queryKey: ["workout"] }),
      qc.invalidateQueries({ queryKey: ["workouts"] }),
    ]);
}

export function useLogMeal() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (form: FormData) => api.postForm<LogMealResponse>("/api/meals", form),
    onSuccess: invalidate,
  });
}

export function useLogFavourite() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, occurred_at }: { id: string; occurred_at?: string }) =>
      api.post(`/api/favourites/${id}/log`, occurred_at ? { occurred_at } : {}),
    onSuccess: invalidate,
  });
}

type FavouriteInput = {
  name: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  creatine_g?: number | null;
};

/** Create (no id) or update (with id) a favourite. */
export function useUpsertFavourite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: FavouriteInput & { id?: string }) =>
      id ? api.patch(`/api/favourites/${id}`, body) : api.post("/api/favourites", body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["favourites"] });
      qc.invalidateQueries({ queryKey: ["day"] });
    },
  });
}

export function useDeleteFavourite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/api/favourites/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["favourites"] });
      qc.invalidateQueries({ queryKey: ["day"] });
    },
  });
}

export function useLogHydration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      volume_ml: number;
      kind?: "water" | "caffeine";
      occurred_at?: string;
    }) => api.post("/api/hydration", body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["day"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
    },
  });
}

export function useDeleteHydration() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/api/hydration/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["day"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
    },
  });
}

export function useImportWhoop() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (form: FormData) =>
      api.postForm<WhoopImportResult>("/api/import/whoop", form),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["day"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["insights"] });
    },
  });
}

export function useWhoopStatus() {
  return useQuery({
    queryKey: ["whoop-status"],
    queryFn: () => api.get<WhoopStatus>("/api/whoop/status"),
  });
}

export function useCardio(weeks = 9) {
  const { base, shared } = useGymSource();
  return useQuery({
    queryKey: ["cardio", weeks, base],
    queryFn: () =>
      api.get<CardioSummary>(`${shared ? base : "/api/whoop"}/cardio?weeks=${weeks}`),
    staleTime: 5 * 60_000,
  });
}

export function useWhoopSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api.post<{ from: string; workouts: number; cycles: number }>("/api/whoop/sync"),
    onSettled: () => {
      for (const k of ["whoop-status", "day", "stats", "insights", "cardio"]) {
        qc.invalidateQueries({ queryKey: [k] });
      }
    },
  });
}

const WHOOP_KEYS = ["whoop-status", "day", "stats", "insights", "cardio"];
const WYZE_KEYS = ["wyze-status", "day", "stats", "insights", "settings", "weights", "weight-trend"];

/**
 * On app open and whenever it returns to the foreground, ask the Worker to sync
 * (it only does so if the last sync is 15+ min old), then refresh the queries
 * that use the data once the background sync has had time to finish.
 */
function useSyncOnOpen(path: string, keys: string[]) {
  const qc = useQueryClient();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const touch = () => {
      if (document.visibilityState !== "visible") return;
      api
        .post<{ started: boolean }>(path)
        .then((r) => {
          if (!r.started) return;
          clearTimeout(timer);
          timer = setTimeout(() => {
            for (const k of keys) {
              qc.invalidateQueries({ queryKey: [k] });
            }
          }, 20_000);
        })
        .catch(() => {}); // not connected / offline: nothing to do
    };
    touch();
    document.addEventListener("visibilitychange", touch);
    return () => {
      document.removeEventListener("visibilitychange", touch);
      clearTimeout(timer);
    };
  }, [qc, path, keys]);
}

export function useAutoSync() {
  useSyncOnOpen("/api/whoop/touch", WHOOP_KEYS);
  useSyncOnOpen("/api/wyze/touch", WYZE_KEYS);
}

export function useWhoopDisconnect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ ok: true }>("/api/whoop/disconnect"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["whoop-status"] }),
  });
}

export function useImportWyze() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (form: FormData) =>
      api.postForm<WyzeImportResult>("/api/import/wyze", form),
    onSuccess: () => {
      for (const k of ["day", "stats", "insights", "settings", "weights", "weight-trend"]) {
        qc.invalidateQueries({ queryKey: [k] });
      }
    },
  });
}

export function useWyzeStatus() {
  return useQuery({
    queryKey: ["wyze-status"],
    queryFn: () => api.get<WyzeStatus>("/api/wyze/status"),
  });
}

/** Password step, then (with 2FA) the code step. Nothing typed here is cached or stored. */
export function useWyzeConnect() {
  const qc = useQueryClient();
  return useMutation({
    gcTime: 0,
    mutationFn: (b: { email: string; password: string; key_id: string; api_key: string }) =>
      api.post<WyzeConnectResult>("/api/wyze/connect", b),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wyze-status"] }),
  });
}

export function useWyzeConnectCode() {
  const qc = useQueryClient();
  return useMutation({
    gcTime: 0,
    mutationFn: (b: { email: string; password: string; code: string; ticket: WyzeCodeTicket }) =>
      api.post<WyzeConnectResult>("/api/wyze/connect/code", b),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wyze-status"] }),
  });
}

export function useWyzeSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ new: number }>("/api/wyze/sync"),
    onSettled: () => {
      for (const k of WYZE_KEYS) qc.invalidateQueries({ queryKey: [k] });
    },
  });
}

export function useWyzeDisconnect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ ok: true }>("/api/wyze/disconnect"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wyze-status"] }),
  });
}

// ---- gym ----------------------------------------------------------------

export function useActiveWorkout() {
  return useQuery({
    queryKey: ["workout", "active"],
    queryFn: () => api.get<ActiveWorkoutResponse>("/api/workouts/active"),
  });
}

export function useWorkoutSession(id: string | null) {
  return useQuery({
    queryKey: ["workout", id],
    queryFn: () => api.get<WorkoutSessionDetail>(`/api/workouts/${id}`),
    enabled: !!id,
  });
}

export function useWorkoutHistory(from?: string, to?: string, limit?: number) {
  const qs = new URLSearchParams();
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  if (limit) qs.set("limit", String(limit));
  const suffix = qs.toString();
  return useQuery({
    queryKey: ["workouts", from ?? null, to ?? null, limit ?? null],
    queryFn: () =>
      api.get<WorkoutHistoryResponse>(`/api/workouts${suffix ? `?${suffix}` : ""}`),
  });
}

export function useGyms() {
  return useQuery({
    queryKey: ["gyms"],
    queryFn: () => api.get<GymsResponse>("/api/gyms"),
  });
}

export function useExerciseSuggest(q: string) {
  return useQuery({
    queryKey: ["exercise-suggest", q],
    queryFn: () =>
      api.get<ExerciseSuggestResponse>(`/api/exercises?q=${encodeURIComponent(q)}`),
    enabled: q.trim().length >= 2,
    staleTime: 5 * 60_000,
  });
}

export function useRecentExercises() {
  return useQuery({
    queryKey: ["exercise-recent"],
    queryFn: () => api.get<{ exercises: ExerciseSuggestion[] }>("/api/exercises/recent"),
  });
}

export function useExercisePickGroups() {
  return useQuery({
    queryKey: ["exercise-pick-groups"],
    queryFn: () => api.get<ExercisePickGroupsResponse>("/api/exercises/pick-groups"),
  });
}

/** The whole exercise catalog, searched and filtered in the browser. */
export function useExerciseCatalog() {
  return useQuery({
    queryKey: ["exercise-catalog"],
    queryFn: () => api.get<{ exercises: ExerciseCatalogItem[] }>("/api/exercises/catalog"),
    staleTime: 30 * 60_000,
  });
}

/** AI exercise ideas for a typed search. Only runs when `enabled` (an explicit tap). */
export function useExerciseAiSearch(q: string, enabled: boolean) {
  return useQuery({
    queryKey: ["exercise-suggest", "ai", q],
    queryFn: () =>
      api.get<ExerciseSuggestResponse>(`/api/exercises?q=${encodeURIComponent(q)}&ai=1`),
    enabled: enabled && q.trim().length >= 2,
    staleTime: 30 * 60_000,
  });
}

/** AI exercise ideas for one muscle group. Only runs when `enabled` (an explicit tap). */
export function useExercisesByMuscleAi(muscle: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["exercise-by-muscle", muscle],
    queryFn: () =>
      api.get<ExerciseSuggestResponse>(
        `/api/exercises/by-muscle?muscle=${encodeURIComponent(muscle ?? "")}&ai=1`,
      ),
    enabled: enabled && !!muscle,
    staleTime: 30 * 60_000,
  });
}

export function useExerciseDetail(id: string | null) {
  return useQuery({
    queryKey: ["exercise", id],
    queryFn: () => api.get<ExerciseCatalogEntry>(`/api/exercises/${id}`),
    enabled: !!id,
  });
}

function useInvalidateWorkouts() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["workout"] }),
      qc.invalidateQueries({ queryKey: ["workouts"] }),
      qc.invalidateQueries({ queryKey: ["exercise-recent"] }),
      qc.invalidateQueries({ queryKey: ["exercise-pick-groups"] }),
    ]);
}

// Session-editing endpoints (sets, exercises) already return the full, freshly
// computed session in their response body. Write it straight into the cache
// instead of invalidating + refetching — that second round trip (plus the
// N+1 last-performance/alternatives lookups it repeats server-side) is what
// made every set edit feel laggy on mobile.
function useSyncSession() {
  const qc = useQueryClient();
  return (session: WorkoutSessionDetail) => {
    qc.setQueryData<ActiveWorkoutResponse>(["workout", "active"], (old) =>
      old?.session?.id === session.id ? { session } : old,
    );
    qc.setQueryData(["workout", session.id], session);
  };
}

export function useStartWorkout() {
  const invalidate = useInvalidateWorkouts();
  return useMutation({
    mutationFn: (body?: {
      gym_id?: string;
      title?: string;
      tracking_date?: string;
      units?: WorkoutSession["units"];
    }) =>
      api.post<{ session: WorkoutSessionDetail; resumed: boolean }>(
        "/api/workouts",
        body ?? {},
      ),
    onSuccess: invalidate,
  });
}

export function usePatchWorkout() {
  const invalidate = useInvalidateWorkouts();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Record<string, unknown>) =>
      api.patch<WorkoutSessionDetail>(`/api/workouts/${id}`, body),
    onSuccess: invalidate,
  });
}

/** Switch a workout between lb and kg. Shown at once; the server catches up. */
export function useSetWorkoutUnits() {
  const qc = useQueryClient();
  const sync = useSyncSession();
  return useMutation({
    mutationFn: ({ id, units }: { id: string; units: NonNullable<WorkoutSession["units"]> }) =>
      api.patch<WorkoutSessionDetail>(`/api/workouts/${id}`, { units }),
    onMutate: ({ id, units }) => {
      qc.setQueryData<ActiveWorkoutResponse>(["workout", "active"], (old) =>
        old?.session?.id === id ? { session: { ...old.session, units } } : old,
      );
      qc.setQueryData<WorkoutSessionDetail>(["workout", id], (old) => old && { ...old, units });
    },
    onSuccess: sync,
    onError: () => qc.invalidateQueries({ queryKey: ["workout"] }),
  });
}

/**
 * Between-sets AI coaching for one exercise. The answer lives in the query cache, so it's
 * still there after looking at another page mid-workout.
 */
export function useSetCoach(sessionId: string, exId: string) {
  const qc = useQueryClient();
  const key = ["set-coach", exId];
  const saved = useQuery<{ advice: SetCoachResponse; afterSet: number } | null>({
    queryKey: key,
    queryFn: () => null,
    enabled: false,
    gcTime: 2 * 3_600_000,
  });
  const m = useMutation({
    mutationFn: ({ set_ids }: { set_ids: string[]; afterSet: number }) =>
      api.post<SetCoachResponse>(`/api/workouts/${sessionId}/exercises/${exId}/coach`, { set_ids }),
    onSuccess: (advice, { afterSet }) => qc.setQueryData(key, { advice, afterSet }),
  });
  return { data: saved.data ?? null, ask: m.mutate, isAsking: m.isPending, error: m.error };
}

export function useFinishWorkout() {
  const invalidate = useInvalidateWorkouts();
  return useMutation({
    mutationFn: (id: string) => api.post<WorkoutSessionDetail>(`/api/workouts/${id}/finish`),
    onSuccess: invalidate,
  });
}

export function useDeleteWorkout() {
  const invalidate = useInvalidateWorkouts();
  return useMutation({
    mutationFn: (id: string) => api.del(`/api/workouts/${id}`),
    onSuccess: invalidate,
  });
}

export function useAddSessionExercise() {
  const sync = useSyncSession();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      sessionId,
      ...body
    }: { sessionId: string } & Record<string, unknown>) =>
      api.post<WorkoutSessionDetail>(`/api/workouts/${sessionId}/exercises`, body),
    onSuccess: (session) => {
      sync(session);
      qc.invalidateQueries({ queryKey: ["exercise-recent"] });
      qc.invalidateQueries({ queryKey: ["exercise-catalog"] });
      // Fill in description + muscle groups in the background. Refetch rather
      // than write the response into the cache: a set logged while the AI was
      // thinking would otherwise be clobbered by the older snapshot.
      const added = session.exercises.reduce<WorkoutSessionDetail["exercises"][number] | null>(
        (a, e) => (a == null || e.position >= a.position ? e : a),
        null,
      );
      if (added && !added.description) {
        api
          .post(`/api/workouts/${session.id}/exercises/${added.id}/enrich`)
          .then(() => qc.invalidateQueries({ queryKey: ["workout"] }))
          .catch(() => {});
      }
    },
  });
}

export function usePatchSessionExercise() {
  const sync = useSyncSession();
  return useMutation({
    mutationFn: ({
      sessionId,
      exId,
      ...body
    }: { sessionId: string; exId: string } & Record<string, unknown>) =>
      api.patch<WorkoutSessionDetail>(
        `/api/workouts/${sessionId}/exercises/${exId}`,
        body,
      ),
    onSuccess: sync,
  });
}

/** Mark an exercise's weight as off (or not) for this workout, and which machine it was. */
export function useSetWeightOff() {
  const qc = useQueryClient();
  const sync = useSyncSession();
  return useMutation({
    mutationFn: ({
      sessionId,
      exId,
      ...body
    }: {
      sessionId: string;
      exId: string;
      weight_off: boolean;
      machine?: string | null;
    }) =>
      api.patch<WorkoutSessionDetail>(`/api/workouts/${sessionId}/exercises/${exId}`, body),
    onSuccess: (session) => {
      sync(session);
      // Strength numbers leave marked sets out. Refetched when next viewed.
      for (const key of ["strength", "exercise-search", "exercise-progress"])
        qc.invalidateQueries({ queryKey: [key], refetchType: "none" });
      qc.invalidateQueries({ queryKey: ["workouts", "muscle-progress"], refetchType: "none" });
    },
  });
}

export function useDeleteSessionExercise() {
  const sync = useSyncSession();
  return useMutation({
    mutationFn: ({ sessionId, exId }: { sessionId: string; exId: string }) =>
      api.del<WorkoutSessionDetail>(`/api/workouts/${sessionId}/exercises/${exId}`),
    onSuccess: sync,
  });
}

export function useAddSet() {
  const sync = useSyncSession();
  return useMutation({
    mutationFn: ({
      sessionId,
      exId,
      ...body
    }: { sessionId: string; exId: string } & Record<string, unknown>) =>
      api.post<WorkoutSessionDetail>(
        `/api/workouts/${sessionId}/exercises/${exId}/sets`,
        body,
      ),
    onSuccess: sync,
  });
}

export function usePatchSet() {
  const sync = useSyncSession();
  return useMutation({
    mutationFn: ({
      sessionId,
      setId,
      ...body
    }: { sessionId: string; setId: string } & Record<string, unknown>) =>
      api.patch<WorkoutSessionDetail>(`/api/workouts/${sessionId}/sets/${setId}`, body),
    onSuccess: sync,
  });
}

export function useDeleteSet() {
  const sync = useSyncSession();
  return useMutation({
    mutationFn: ({ sessionId, setId }: { sessionId: string; setId: string }) =>
      api.del<WorkoutSessionDetail>(`/api/workouts/${sessionId}/sets/${setId}`),
    onSuccess: sync,
  });
}

export function useUpsertGym() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id?: string; name: string; location?: string }) =>
      id ? api.patch(`/api/gyms/${id}`, body) : api.post("/api/gyms", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["gyms"] }),
  });
}

export function useSelectGym() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post(`/api/gyms/${id}/select`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["gyms"] });
      qc.invalidateQueries({ queryKey: ["settings"] });
    },
  });
}

export function useExerciseSearch(q: string, days: number) {
  return useQuery({
    queryKey: ["exercise-search", q, days],
    queryFn: () =>
      api.get<ExerciseSearchResponse>(
        `/api/workouts/exercise-search?q=${encodeURIComponent(q)}&days=${days}`,
      ),
  });
}

export function useMuscleBalance(days: number) {
  const { base } = useGymSource();
  return useQuery({
    queryKey: ["workouts", "muscle-balance", days, base],
    queryFn: () => api.get<MuscleBalanceResponse>(`${base}/muscle-balance?days=${days}`),
  });
}

export function useMuscleProgress(range: InsightRange) {
  const { base } = useGymSource();
  return useQuery({
    queryKey: ["workouts", "muscle-progress", range, base],
    queryFn: () => api.get<MuscleProgressResponse>(`${base}/muscle-progress?range=${range}`),
  });
}

export function useExerciseProgress(name: string, catalogId: string | null, days: number) {
  const qs = new URLSearchParams({ name, days: String(days) });
  if (catalogId) qs.set("catalog_id", catalogId);
  return useQuery({
    queryKey: ["exercise-progress", name, catalogId, days],
    queryFn: () => api.get<ExerciseProgressResponse>(`/api/workouts/progress?${qs}`),
    enabled: !!(name || catalogId),
  });
}

export function useWorkoutTemplates() {
  return useQuery({
    queryKey: ["workout-templates"],
    queryFn: () => api.get<WorkoutTemplatesResponse>("/api/workout-templates"),
  });
}

export function useUpsertTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...body
    }: {
      id?: string;
      name: string;
      description?: string | null;
    }) =>
      id
        ? api.patch<WorkoutTemplate>(`/api/workout-templates/${id}`, body)
        : api.post<WorkoutTemplate>("/api/workout-templates", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workout-templates"] }),
  });
}

export function useReplaceTemplateItems() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, items }: { id: string; items: TemplateItemInput[] }) =>
      api.put<WorkoutTemplate>(`/api/workout-templates/${id}/items`, { items }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workout-templates"] }),
  });
}

export function useDeleteTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/api/workout-templates/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workout-templates"] }),
  });
}

export function useStartTemplate() {
  const invalidate = useInvalidateWorkouts();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      templateId,
      ...body
    }: {
      templateId: string;
      tracking_date?: string;
      units?: WorkoutSession["units"];
    }) =>
      api.post<{ session: WorkoutSessionDetail; resumed: boolean }>("/api/workouts", {
        template_id: templateId,
        ...body,
      }),
    onSuccess: () => {
      invalidate();
      qc.invalidateQueries({ queryKey: ["workout-templates"] });
    },
  });
}

export function useCanonicalizeExercise() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      canonical_name: string;
      primary_muscle?: string | null;
      equipment?: string | null;
      category?: string | null;
      alternatives?: string[];
      description?: string | null;
    }) => api.post<ExerciseCatalogEntry>("/api/exercises", body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["exercise-catalog"] });
      qc.invalidateQueries({ queryKey: ["exercise-suggest"] });
      qc.invalidateQueries({ queryKey: ["exercise-recent"] });
    },
  });
}

export function useAddWeight() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<Weight>("/api/weights", body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["weights"] });
      qc.invalidateQueries({ queryKey: ["weight-trend"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["settings"] });
      qc.invalidateQueries({ queryKey: ["day"] });
      qc.invalidateQueries({ queryKey: ["target-history"] });
    },
  });
}

export function useMeasurements(range: InsightRange) {
  return useQuery({
    queryKey: ["measurements", range],
    queryFn: () =>
      api.get<{ measurements: BodyMeasurement[] }>(`/api/measurements?range=${range}`),
  });
}

export function useAddMeasurement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { waist_cm: number }) => api.post<BodyMeasurement>("/api/measurements", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["measurements"] }),
  });
}

export function useDeleteMeasurement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/api/measurements/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["measurements"] }),
  });
}

export function useStrengthPoints(range: InsightRange) {
  const { base } = useGymSource();
  return useQuery({
    queryKey: ["strength", range, base],
    queryFn: () => api.get<{ points: StrengthPoint[] }>(`${base}/strength?range=${range}`),
  });
}

/** Scale readings for the strength chart. On a share link they're relative, not real weights. */
export function useBodyDays(range: InsightRange) {
  const { base, shared } = useGymSource();
  return useQuery({
    queryKey: shared ? ["shared-body", range, base] : ["insights", range],
    queryFn: () =>
      api.get<{ body: BodyDay[] }>(
        shared ? `${base}/body?range=${range}` : `/api/insights?range=${range}`,
      ),
    select: (d) => d.body,
  });
}

export function useKeyLifts() {
  const { base, shared } = useGymSource();
  return useQuery({
    queryKey: shared ? ["key-lifts", base] : ["key-lifts"],
    queryFn: () => api.get<{ lifts: string[] | null }>(`${base}/key-lifts`),
  });
}

// ---- share link: owner side, then what the link's page reads ----

export function useShareLink() {
  return useQuery({
    queryKey: ["share-link"],
    queryFn: () => api.get<{ link: ShareLink | null }>("/api/share-link"),
  });
}

export function useCreateShareLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ link: ShareLink | null }>("/api/share-link"),
    onSuccess: (d) => qc.setQueryData(["share-link"], d),
  });
}

export function useRevokeShareLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.del<{ link: null }>("/api/share-link"),
    onSuccess: (d) => qc.setQueryData(["share-link"], d),
  });
}

export function useSharedInfo(token: string) {
  return useQuery({
    queryKey: ["shared", token],
    queryFn: () => api.get<{ units: "imperial" | "metric" }>(`/api/share/${token}`),
    // Each fetch counts as a visit, so load it once per page open.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

export function useSharedWorkouts(token: string, limit: number) {
  return useQuery({
    queryKey: ["shared", token, "workouts", limit],
    queryFn: () =>
      api.get<{ sessions: SharedWorkoutSummary[] }>(`/api/share/${token}/workouts?limit=${limit}`),
    placeholderData: keepPreviousData,
  });
}

export function useSharedWorkout(token: string, id: string | null) {
  return useQuery({
    queryKey: ["shared", token, "workout", id],
    queryFn: () => api.get<SharedWorkoutDetail>(`/api/share/${token}/workouts/${id}`),
    enabled: !!id,
  });
}

export function useSetKeyLifts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (lifts: string[] | null) =>
      api.put<{ lifts: string[] | null }>("/api/workouts/key-lifts", { lifts }),
    onSuccess: (data) => qc.setQueryData(["key-lifts"], data),
  });
}

export function useExerciseNames() {
  return useQuery({
    queryKey: ["exercise-names"],
    queryFn: () =>
      api.get<{
        logged: LoggedExercise[];
        duplicates: DuplicatePair[];
        renames: ExerciseRename[];
      }>("/api/exercise-names"),
  });
}

export function useSuggestExerciseNames() {
  return useMutation({
    mutationFn: () =>
      api.post<{ suggestions: ExerciseCleanupSuggestion[]; partial?: boolean }>(
        "/api/exercise-names/suggest",
      ),
  });
}

// After a rename/undo: refetch only what the clean-up sheet and the Gym tab show right
// now; everything else is marked stale and refetches when next viewed. Refetching every
// exercise/workout query at once sent a burst big enough to hit Cloudflare's rate limit (429).
const REFETCH_NOW = new Set(["exercise-names", "strength", "key-lifts"]);
function invalidateExerciseData(qc: ReturnType<typeof useQueryClient>) {
  const affected = (k: string) =>
    k.startsWith("exercise") || k.startsWith("workout") || k === "strength" || k === "key-lifts" || k === "insights";
  qc.invalidateQueries({ predicate: (q) => REFETCH_NOW.has(String(q.queryKey[0])) });
  qc.invalidateQueries({
    predicate: (q) => {
      const k = String(q.queryKey[0] ?? "");
      return affected(k) && !REFETCH_NOW.has(k);
    },
    refetchType: "none",
  });
}

export function useApplyExerciseRename() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      from: string[];
      to_name: string;
      catalog_id?: string | null;
      retire?: boolean;
    }) =>
      api.post<{ id: string; to_name: string; exercises: number; sets: number }>(
        "/api/exercise-names/apply",
        body,
      ),
    onSuccess: () => invalidateExerciseData(qc),
  });
}

/** Mark a suggested duplicate pair as two different exercises. */
export function useMarkDistinct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { a: string; b: string }) =>
      api.post<{ ok: true }>("/api/exercise-names/distinct", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["exercise-names"] }),
  });
}

export function useUndoExerciseRename() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<{ ok: true }>(`/api/exercise-names/${id}/undo`),
    onSuccess: () => invalidateExerciseData(qc),
  });
}
