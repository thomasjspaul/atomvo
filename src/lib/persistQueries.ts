import { dehydrate, hydrate, type DehydratedState, type QueryClient } from "@tanstack/react-query";
import type { DayResponse } from "../types";
import { todayISO } from "./day";

// Keeps the last loaded data on the device, so a refresh shows it at once while fresh data
// loads behind it, instead of a blank screen until the server answers.
const KEY = "atomvo.queries";
const MAX_AGE_MS = 24 * 60 * 60_000;
// This file's built name changes with the code, so data saved by an older version (maybe in
// an older shape) is dropped.
const BUILD = import.meta.url;

// What the opening screens show. Searches, single workouts and AI results aren't kept.
const KEEP = new Set([
  "settings",
  "day",
  "favourites",
  "workouts",
  "workout-templates",
  "cardio",
  "memory",
  "stats",
  "insights",
  "weights",
  "weight-trend",
  "strength",
  "key-lifts",
]);

const keep = (key: readonly unknown[]) =>
  KEEP.has(String(key[0])) || (key[0] === "workout" && key[1] === "active");

/** Load the saved data into the client, then keep the saved copy up to date. */
export function restoreQueries(qc: QueryClient): void {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as {
      build: string;
      state: DehydratedState;
    } | null;
    if (saved?.build === BUILD) {
      const queries = saved.state.queries.filter(({ queryKey, state }) => {
        if (Date.now() - state.dataUpdatedAt > MAX_AGE_MS) return false;
        // "Today" saved yesterday would show yesterday's meals as today's.
        if (queryKey[0] === "day" && queryKey[1] === "today")
          return (state.data as DayResponse).tracking_date === todayISO();
        return true;
      });
      hydrate(qc, { mutations: [], queries });
    }
  } catch {
    /* no storage or unreadable: load from the server as usual */
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    clearTimeout(timer);
    timer = undefined;
    try {
      const state = dehydrate(qc, {
        shouldDehydrateMutation: () => false,
        shouldDehydrateQuery: (q) => q.state.status === "success" && keep(q.queryKey),
      });
      localStorage.setItem(KEY, JSON.stringify({ build: BUILD, state }));
    } catch {
      try {
        localStorage.removeItem(KEY); // over the storage limit: don't leave an old copy
      } catch {
        /* no storage */
      }
    }
  };
  qc.getQueryCache().subscribe((e) => {
    if (e.type === "updated" && e.action.type === "success" && keep(e.query.queryKey))
      timer ??= setTimeout(save, 1000);
  });
  // A refresh right after a change must not bring back the data from before it.
  window.addEventListener("pagehide", () => timer !== undefined && save());
}
