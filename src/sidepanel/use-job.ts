import { useEffect, useRef, useState } from "react";
import type { JobRequest, JobView } from "../shared/job";

export interface JobMessage {
  type: "job-state";
  job: JobView | null;
  log?: { message: string; level: "info" | "error" };
  finished?: { type: JobRequest["type"]; seriesId?: string; error?: string };
}

/** Follows the job running in the service worker, including one started before the panel opened. */
export function useJob(onMessage?: (message: JobMessage) => void): JobView | null {
  const [job, setJob] = useState<JobView | null>(null);
  const callback = useRef(onMessage);
  callback.current = onMessage;
  useEffect(() => {
    let updated = false;
    const listener = (message: JobMessage) => {
      if (message.type !== "job-state") return;
      updated = true;
      setJob(message.job);
      callback.current?.(message);
    };
    chrome.runtime.onMessage.addListener(listener);
    void chrome.runtime.sendMessage({ type: "job-status" }).then((status: JobView | null) => {
      if (!updated) setJob(status ?? null);
    });
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);
  return job;
}

export const startJob = (request: JobRequest) =>
  chrome.runtime.sendMessage({ type: "job-start", request }) as Promise<{ ok: boolean; error?: string }>;
export const stopJob = () => chrome.runtime.sendMessage({ type: "job-stop" });
export const jobError = (error: string | undefined, lang: "pl" | "en") =>
  error === "busy"
    ? lang === "pl" ? "Trwa inny test — poczekaj lub go zatrzymaj." : "Another test is running — wait or stop it."
    : (error ?? "Error");
