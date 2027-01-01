import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "./App";
import { ApiError } from "./api";
import { restoreQueries } from "./lib/persistQueries";
import "./index.css";

// A trainer's share link is its own page: no login, navigation, Whoop sync or offline cache.
const Shared = lazy(() => import("./screens/Shared").then((m) => ({ default: m.Shared })));
const shareToken = /^\/share\/([^/]+)\/?$/.exec(location.pathname)?.[1] ?? null;

const isRateLimited = (e: unknown) => e instanceof ApiError && e.status === 429;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      // One retry for a network blip or server error, none for a 4xx. A rate-limited request
      // (429) gets two, each after Cloudflare's 10 s block has passed: sooner is blocked too.
      retry: (failures, e) => {
        if (isRateLimited(e)) return failures < 2;
        return failures < 1 && !(e instanceof ApiError && e.status >= 400 && e.status < 500);
      },
      // The random part keeps a page's blocked requests from all coming back at once.
      retryDelay: (_, e) => (isRateLimited(e) ? 11_000 + Math.random() * 4_000 : 1_000),
    },
  },
});

if (!shareToken) restoreQueries(queryClient);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      {shareToken ? (
        <Suspense fallback={null}>
          <Shared token={shareToken} />
        </Suspense>
      ) : (
        <BrowserRouter>
          <App />
        </BrowserRouter>
      )}
    </QueryClientProvider>
  </React.StrictMode>,
);

if (!shareToken && "serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
