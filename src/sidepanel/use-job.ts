import type { Language } from "../shared/i18n";
import { useEffect, useRef, useState } from "react";
import type { JobRequest, JobView } from "../shared/job";
import { tr } from "../shared/i18n";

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
export const jobError = (error: string | undefined, lang: Language) =>
  error === "busy"
    ? tr(lang, { en: "Another test is running — wait or stop it.", pl: "Trwa inny test — poczekaj lub go zatrzymaj.", de: "Ein anderer Test läuft – warte oder stoppe ihn.", fr: "Un autre test est en cours — patientez ou arrêtez-le.", es: "Hay otra prueba en curso: espera o detenla.", pt: "Outro teste está em andamento — aguarde ou interrompa-o.", ja: "別のテストを実行中です。待つか停止してください。", it: "È in corso un altro test: attendi o fermalo.", tr: "Başka bir test çalışıyor — bekleyin veya durdurun." })
    : (error ?? "Error");
