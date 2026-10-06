"use client";

import { useSyncExternalStore } from "react";

/**
 * Light local progress tracking. Deliberately tiny: bookmarked entries, recently
 * viewed entries and recall-card results. No streaks, no XP, no analytics, and
 * nothing ever leaves the device.
 *
 * Shaped as an external store so SSR can render a stable empty snapshot and the
 * client reconciles after hydration without a mismatch.
 */

export const STORAGE_KEY = "bio.progress.v1";

export type RecentEntry = { slug: string; at: number };

/** Result of one recall card: known or not, and when it was rated. */
export type CardState = { known: boolean; at: number };

export type ProgressState = {
  bookmarked: string[];
  recent: RecentEntry[];
  /** Card id -> result. Card ids are free-form; `${slug}#${index}` is a good default. */
  cards: Record<string, CardState>;
};

export const EMPTY_PROGRESS: ProgressState = {
  bookmarked: [],
  recent: [],
  cards: {},
};

const RECENT_LIMIT = 12;

let state: ProgressState = EMPTY_PROGRESS;
let hydrated = false;
const listeners = new Set<() => void>();

function isCardState(value: unknown): value is CardState {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as CardState).known === "boolean" &&
    typeof (value as CardState).at === "number"
  );
}

/**
 * Defensive read: the store is versioned by key, but a hand-edited or partially
 * written value must degrade to empty rather than crash a page. An older
 * `reviewed` key is deliberately ignored — reviewed progress was removed.
 */
function readStorage(): ProgressState {
  if (typeof window === "undefined") return EMPTY_PROGRESS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<ProgressState>;

    const cards: Record<string, CardState> = {};
    if (parsed.cards && typeof parsed.cards === "object") {
      for (const [id, value] of Object.entries(parsed.cards)) {
        if (isCardState(value)) cards[id] = { known: value.known, at: value.at };
      }
    }

    return {
      bookmarked: Array.isArray(parsed.bookmarked)
        ? parsed.bookmarked.filter((slug): slug is string => typeof slug === "string")
        : [],
      recent: Array.isArray(parsed.recent)
        ? (parsed.recent as RecentEntry[]).filter(
            (r) => r && typeof r.slug === "string" && typeof r.at === "number",
          )
        : [],
      cards,
    };
  } catch {
    // Corrupted or unavailable storage must never break the page.
    return EMPTY_PROGRESS;
  }
}

function persist() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Quota or private-mode failures are non-fatal.
  }
}

function emit() {
  for (const l of listeners) l();
}

function setState(next: ProgressState) {
  state = next;
  persist();
  emit();
}

function subscribe(listener: () => void) {
  // First subscriber hydrates from storage.
  if (!hydrated && typeof window !== "undefined") {
    hydrated = true;
    state = readStorage();
    queueMicrotask(emit);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ProgressState {
  return state;
}

function getServerSnapshot(): ProgressState {
  return EMPTY_PROGRESS;
}

/* ------------------------------------------------------------------ *
 * Mutations (usable from event handlers and effects)
 * ------------------------------------------------------------------ */

export function toggleBookmark(slug: string) {
  const has = state.bookmarked.includes(slug);
  setState({
    ...state,
    bookmarked: has
      ? state.bookmarked.filter((s) => s !== slug)
      : [slug, ...state.bookmarked],
  });
}

export function pushRecent(slug: string) {
  const recent = [
    { slug, at: Date.now() },
    ...state.recent.filter((r) => r.slug !== slug),
  ].slice(0, RECENT_LIMIT);
  setState({ ...state, recent });
}

/** Record the result of one recall card, e.g. `rateCard("atp#0", true)`. */
export function rateCard(id: string, known: boolean) {
  setState({
    ...state,
    cards: { ...state.cards, [id]: { known, at: Date.now() } },
  });
}

/** Forget every card result, keeping bookmarks and recent history. */
export function resetCards() {
  setState({ ...state, cards: {} });
}

export function clearProgress() {
  setState(EMPTY_PROGRESS);
}

/* ------------------------------------------------------------------ *
 * Hooks and selectors
 * ------------------------------------------------------------------ */

export function useProgress(): ProgressState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function isBookmarked(s: ProgressState, slug: string): boolean {
  return s.bookmarked.includes(slug);
}

export function isCardKnown(s: ProgressState, id: string): boolean {
  return s.cards[id]?.known ?? false;
}

/** How many of the given card ids have been rated as known. */
export function knownCardCount(s: ProgressState, ids: string[]): number {
  let n = 0;
  for (const id of ids) if (s.cards[id]?.known) n++;
  return n;
}
