import { START_PAGES, type StartPage } from "../../shared/types";

export const START_PAGE_OPTIONS: { value: StartPage; label: string; path: string }[] = [
  { value: "food", label: "Food", path: "/food" },
  { value: "gym", label: "Gym", path: "/workout" },
  { value: "favourites", label: "Favourites", path: "/favourites" },
  { value: "progress", label: "Progress", path: "/progress" },
  { value: "memory", label: "Memory", path: "/memory" },
];

// Remembered on the device so the app opens on the right page at once instead of waiting
// for Settings to load. The saved setting stays the source of truth (see StartRedirect).
const KEY = "atomvo.start_page";

export function rememberStartPage(p: StartPage): void {
  try {
    localStorage.setItem(KEY, p);
  } catch {
    /* private mode: falls back to waiting for Settings */
  }
}

export function rememberedStartPage(): StartPage | null {
  try {
    const v = localStorage.getItem(KEY);
    return START_PAGES.find((p) => p === v) ?? null;
  } catch {
    return null;
  }
}

export const startPath = (p: StartPage): string =>
  START_PAGE_OPTIONS.find((o) => o.value === p)?.path ?? "/food";
