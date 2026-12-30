/** In-panel replacements for alert()/confirm() and the running-job progress. */
import { useEffect, useRef, useState } from "react";
import type { JobView } from "../shared/job";
import { reportFailure } from "../shared/review-prompt";
import type { Language } from "./i18n";
import { tr } from "../shared/i18n";

export interface ToastOptions {
  tone?: "ok" | "info" | "error";
  actionLabel?: string;
  onAction?: () => unknown;
  timeout?: number;
}
type Toast = ToastOptions & { id: number; message: string };

const UNDO_MS = 8000;
let toasts: Toast[] = [];
let nextId = 0;
const listeners = new Set<(items: Toast[]) => void>();
const publish = (items: Toast[]) => {
  toasts = items.slice(-3);
  listeners.forEach(listener => listener(toasts));
};
export const toast = (message: string, options: ToastOptions = {}) => {
  if (options.tone === "error") reportFailure();
  publish([...toasts, { ...options, message, id: ++nextId }]);
};
const dismiss = (id: number) => publish(toasts.filter(item => item.id !== id));

const DB_CHANGED = "dql-db-changed";
export const notifyDbChanged = () => window.dispatchEvent(new Event(DB_CHANGED));
/** Keeps a view current after an undo made while another tab was open. */
export function useDbChanged(reload: () => unknown) {
  const callback = useRef(reload);
  callback.current = reload;
  useEffect(() => {
    const listener = () => void callback.current();
    window.addEventListener(DB_CHANGED, listener);
    return () => window.removeEventListener(DB_CHANGED, listener);
  }, []);
}

/** Deletes at once and offers to put exactly the same record back. */
export async function removeWithUndo(lang: Language, message: string, remove: () => Promise<unknown>, restore: () => Promise<unknown>) {
  try {
    await remove();
  } catch (error) {
    toast(String(error), { tone: "error" });
    return;
  }
  notifyDbChanged();
  toast(message, {
    tone: "info",
    timeout: UNDO_MS,
    actionLabel: tr(lang, { en: "Undo", pl: "Cofnij", de: "Rückgängig", fr: "Annuler", es: "Deshacer", pt: "Desfazer", ja: "元に戻す", it: "Annulla", tr: "Geri al" }),
    onAction: async () => {
      try {
        await restore();
        notifyDbChanged();
        toast(tr(lang, { en: "Restored.", pl: "Przywrócono.", de: "Wiederhergestellt.", fr: "Restauré.", es: "Restaurado.", pt: "Restaurado.", ja: "復元しました。", it: "Ripristinato.", tr: "Geri yüklendi." }), { timeout: 3000 });
      } catch (error) {
        toast(String(error), { tone: "error" });
      }
    },
  });
}

function ToastItem({ item, lang }: { item: Toast; lang: Language }) {
  const [held, setHeld] = useState(false);
  const timeout = item.timeout ?? (item.tone === "error" ? 0 : 5000);
  useEffect(() => {
    // Never disappears from under the pointer or keyboard focus.
    if (held || !timeout) return;
    const timer = setTimeout(() => dismiss(item.id), timeout);
    return () => clearTimeout(timer);
  }, [held, timeout, item.id]);
  return (
    <div
      className={`toast toast-${item.tone ?? "ok"}`}
      role={item.tone === "error" ? "alert" : undefined}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span>{item.message}</span>
      {item.actionLabel && (
        <button
          className="toast-action"
          onClick={() => {
            dismiss(item.id);
            void item.onAction?.();
          }}
        >
          {item.actionLabel}
        </button>
      )}
      <button className="toast-close" aria-label={tr(lang, { en: "Close", pl: "Zamknij", de: "Schließen", fr: "Fermer", es: "Cerrar", pt: "Fechar", ja: "閉じる", it: "Chiudi", tr: "Kapat" })} onClick={() => dismiss(item.id)}>
        ×
      </button>
    </div>
  );
}

export function Toasts({ lang }: { lang: Language }) {
  const [items, setItems] = useState(toasts);
  useEffect(() => {
    listeners.add(setItems);
    return () => void listeners.delete(setItems);
  }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map(item => (
        <ToastItem key={item.id} item={item} lang={lang} />
      ))}
    </div>
  );
}

export function FieldError({ message }: { message?: string }) {
  return message ? <p className="field-error" role="alert">{message}</p> : null;
}

/** Asks inside the panel before a bulk, irreversible operation. */
export function ConfirmButton({ label, question, lang, className, disabled, onConfirm }: {
  label: string;
  question: string;
  lang: Language;
  className?: string;
  disabled?: boolean;
  onConfirm: () => unknown;
}) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button className={className} disabled={disabled} onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  return (
    <div className="confirm-box" role="alertdialog" aria-label={question} onKeyDown={event => event.key === "Escape" && setOpen(false)}>
      <span>{question}</span>
      <div className="button-row">
        <button
          className="danger"
          onClick={() => {
            setOpen(false);
            void onConfirm();
          }}
        >
          {tr(lang, { en: "Yes, delete", pl: "Tak, usuń", de: "Ja, löschen", fr: "Oui, supprimer", es: "Sí, eliminar", pt: "Sim, excluir", ja: "はい、削除します", it: "Sì, elimina", tr: "Evet, sil" })}
        </button>
        <button autoFocus onClick={() => setOpen(false)}>
          {tr(lang, { en: "Cancel", pl: "Anuluj", de: "Abbrechen", fr: "Annuler", es: "Cancelar", pt: "Cancelar", ja: "キャンセル", it: "Annulla", tr: "İptal" })}
        </button>
      </div>
    </div>
  );
}

export function formatDuration(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return seconds % 60 ? `${minutes} min ${seconds % 60} s` : `${minutes} min`;
}

export function JobProgress({ job, lang }: { job: JobView; lang: Language }) {
  return (
    <div className="job-progress" role="status">
      <progress max={job.total} value={job.done} aria-label={tr(lang, { en: "Progress", pl: "Postęp", de: "Fortschritt", fr: "Progression", es: "Progreso", pt: "Progresso", ja: "進行状況", it: "Avanzamento", tr: "İlerleme" })} />
      <small>
        {job.done}/{job.total} · {job.name}
        {job.etaMs && job.done < job.total ? ` · ${tr(lang, { en: "about", pl: "pozostało ok.", de: "etwa", fr: "environ", es: "aprox.", pt: "cerca de", ja: "約", it: "circa", tr: "yaklaşık" })} ${formatDuration(job.etaMs)}${tr(lang, { en: " left", pl: "", de: " verbleibend", fr: " restantes", es: " restantes", pt: " restantes", ja: "（残り）", it: " rimanenti", tr: " kaldı" })}` : ""}
      </small>
      {job.url && <small className="job-url">{job.url}</small>}
    </div>
  );
}
