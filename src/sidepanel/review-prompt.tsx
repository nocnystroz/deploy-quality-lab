/** Nienachalna prośba o ocenę: pasek na dole panelu po udanej akcji oraz stały link w stopce. */
import { useEffect, useState } from "react";
import { bugReportUrl, storeReviewUrl } from "../shared/feedback-link";
import { actionEvents, isReviewDue, markRated, recordUse, REVIEW_KEY, snooze, updateReviewState, type ReviewState } from "../shared/review-prompt";
import { copy, type Language } from "./i18n";

const rate = () => void updateReviewState(markRated);
// Po błędzie nie prosimy o nic do ponownego otwarcia panelu.
let failed = false;
actionEvents.addEventListener("failure", () => { failed = true; });

export function ReviewBar({ lang }: { lang: Language }) {
  const [state, setState] = useState<ReviewState>({});
  const [asked, setAsked] = useState(false);
  const url = storeReviewUrl();
  const t = copy[lang];

  useEffect(() => {
    const onSuccess = () => void updateReviewState(current => recordUse(current)).then(next => {
      setState(next);
      setAsked(!failed && isReviewDue(next));
    });
    const onFailure = () => setAsked(false);
    // Kliknięcie w drugim oknie albo w stopce chowa pasek od razu.
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "local" && changes[REVIEW_KEY]) setState((changes[REVIEW_KEY].newValue ?? {}) as ReviewState);
    };
    void updateReviewState(current => recordUse(current)).then(setState);
    actionEvents.addEventListener("success", onSuccess);
    actionEvents.addEventListener("failure", onFailure);
    chrome.storage.onChanged.addListener(onChanged);
    return () => {
      actionEvents.removeEventListener("success", onSuccess);
      actionEvents.removeEventListener("failure", onFailure);
      chrome.storage.onChanged.removeListener(onChanged);
    };
  }, []);

  if (!url || !asked || !isReviewDue(state)) return null;
  const later = () => void updateReviewState(current => snooze(current));
  return (
    <aside className="review-bar" aria-label={t.reviewQuestion}>
      <span>{t.reviewQuestion}</span>
      <a href={url} target="_blank" rel="noopener noreferrer" onClick={rate}>{t.rate}</a>
      <a href={bugReportUrl(lang, chrome.runtime.getManifest().version, navigator.userAgent)} target="_blank" rel="noopener noreferrer" onClick={later}>
        {t.reportBug}
      </a>
      <button aria-label={t.close} title={t.close} onClick={later}>✕</button>
    </aside>
  );
}

export function RateLink({ lang }: { lang: Language }) {
  const url = storeReviewUrl();
  return url ? <a href={url} target="_blank" rel="noopener noreferrer" onClick={rate}>{copy[lang].rate}</a> : null;
}
