/** Kiedy poprosić o ocenę w Chrome Web Store. Stan tylko w chrome.storage.local, nic nie jest wysyłane. */
export const REVIEW_KEY = "reviewPrompt";
const DAY = 24 * 60 * 60 * 1000;
export const MIN_AGE_MS = 7 * DAY;
export const MIN_USE_DAYS = 5;
export const SNOOZE_MS = 30 * DAY;

export interface ReviewState {
  firstUsedAt?: number;
  /** Różne lokalne dni użycia; więcej niż MIN_USE_DAYS nie jest potrzebne. */
  days?: string[];
  snoozedUntil?: number;
  rated?: boolean;
}

export function recordUse(state: ReviewState, now = Date.now()): ReviewState {
  const day = new Date(now).toLocaleDateString("sv");
  const days = state.days ?? [];
  return {
    ...state,
    firstUsedAt: state.firstUsedAt ?? now,
    days: days.includes(day) || days.length >= MIN_USE_DAYS ? days : [...days, day],
  };
}

export const isReviewDue = (state: ReviewState, now = Date.now()) =>
  !state.rated &&
  state.firstUsedAt !== undefined &&
  now - state.firstUsedAt >= MIN_AGE_MS &&
  (state.days?.length ?? 0) >= MIN_USE_DAYS &&
  now >= (state.snoozedUntil ?? 0);

export const snooze = (state: ReviewState, now = Date.now()): ReviewState => ({ ...state, snoozedUntil: now + SNOOZE_MS });
export const markRated = (state: ReviewState): ReviewState => ({ ...state, rated: true });

export async function updateReviewState(change: (state: ReviewState) => ReviewState): Promise<ReviewState> {
  const stored = await chrome.storage.local.get(REVIEW_KEY);
  const next = change((stored[REVIEW_KEY] ?? {}) as ReviewState);
  await chrome.storage.local.set({ [REVIEW_KEY]: next });
  return next;
}

/** Sygnały z panelu: udana akcja użytkownika (eksport, kopiowanie) albo błąd. */
export const actionEvents = new EventTarget();
export const reportSuccess = () => void actionEvents.dispatchEvent(new Event("success"));
export const reportFailure = () => void actionEvents.dispatchEvent(new Event("failure"));
