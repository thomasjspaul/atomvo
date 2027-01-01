import { createContext, lazy, Suspense, useContext, useEffect, useState, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { BottomNav } from "./components/BottomNav";
import { LogMealSheet } from "./screens/LogMeal";
import { Today } from "./screens/Today";
import { useActiveWorkout, useSettings, useWhoopAutoSync } from "./lib/queries";
import { rememberedStartPage, rememberStartPage, startPath } from "./lib/startPage";

const History = lazy(() => import("./screens/History").then((m) => ({ default: m.History })));
const Workout = lazy(() => import("./screens/Workout").then((m) => ({ default: m.Workout })));
const Progress = lazy(() => import("./screens/Progress").then((m) => ({ default: m.Progress })));
const Memory = lazy(() => import("./screens/Memory").then((m) => ({ default: m.Memory })));
const Settings = lazy(() => import("./screens/Settings").then((m) => ({ default: m.Settings })));
const Favourites = lazy(() =>
  import("./screens/Favourites").then((m) => ({ default: m.Favourites })),
);

const LogSheetContext = createContext<{ open: () => void }>({ open: () => {} });
export const useLogSheet = () => useContext(LogSheetContext);

export function App() {
  const [logOpen, setLogOpen] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useWhoopAutoSync();
  const startPage = useSettings().data?.settings.start_page;
  useEffect(() => {
    if (startPage) rememberStartPage(startPage);
  }, [startPage]);

  const logButtons = (
    <div className="fixed inset-x-0 z-40 flex justify-center gap-2 bottom-[calc(4.75rem+env(safe-area-inset-bottom))]">
      <button
        onClick={() => setLogOpen(true)}
        className="rounded-full bg-[var(--pro)] px-5 py-3 text-sm font-semibold text-black shadow-lg shadow-black/30 active:brightness-95"
      >
        ＋ Log meal
      </button>
      <button
        onClick={() => navigate("/workout")}
        className="rounded-full bg-[var(--pro)] px-5 py-3 text-sm font-semibold text-black shadow-lg shadow-black/30 active:brightness-95"
      >
        ＋ Log gym
      </button>
    </div>
  );

  return (
    <LogSheetContext.Provider value={{ open: () => setLogOpen(true) }}>
      <div className="mx-auto min-h-full max-w-md">
        <main className="px-4 pt-safe pb-[calc(9.5rem+env(safe-area-inset-bottom))]">
          <Suspense fallback={<div className="py-16 text-center text-sm text-[var(--text-dim)]">Loading…</div>}>
            <Routes>
              <Route path="/" element={<StartRedirect />} />
              <Route path="/food" element={<Today />} />
              <Route path="/history" element={<History />} />
              <Route path="/workout" element={<Workout />} />
              <Route path="/progress" element={<Progress />} />
              <Route path="/memory" element={<Memory />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/favourites" element={<Favourites />} />
            </Routes>
          </Suspense>
        </main>

        {pathname === "/workout" ? (
          <GymLogButtons>{logButtons}</GymLogButtons>
        ) : (
          logButtons
        )}

        <BottomNav />
        <LogMealSheet open={logOpen} onClose={() => setLogOpen(false)} />
      </div>
    </LogSheetContext.Provider>
  );
}

/** Gym tab: no floating buttons over the sets while a workout is in progress. */
function GymLogButtons({ children }: { children: ReactNode }) {
  return useActiveWorkout().data?.session ? null : children;
}

/** "/" (where the installed app opens) → the opening page picked in Settings. */
function StartRedirect() {
  const settings = useSettings();
  const page =
    rememberedStartPage() ??
    settings.data?.settings.start_page ??
    (settings.isError ? "food" : null);
  return page ? <Navigate to={startPath(page)} replace /> : null;
}

export function Screen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h1 className="mb-3 mt-1 text-xl font-semibold">{title}</h1>
      {children}
    </>
  );
}
