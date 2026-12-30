import type { Language } from "./i18n";
import { tr } from "./i18n";
/** Turns CDP events of one tab into network records, page errors and the main document's redirect chain. */
export interface NetworkRecord {
  id: string;
  url: string;
  method: string;
  started: number;
  type?: string;
  status?: number;
  mimeType?: string;
  finished?: number;
  bytes?: number;
  error?: string;
}

export interface MainDocument {
  /** Status of the first response; a 3xx when the address redirects. */
  firstStatus?: number;
  /** Target of the first redirect. */
  location?: string;
  /** Status and headers of the final response. */
  status?: number;
  headers: Record<string, string>;
}

const LIMIT = 50;

export function createPageMonitor(mainFrameId: string | undefined) {
  const records: NetworkRecord[] = [];
  const jsErrors = new Set<string>();
  const consoleErrors = new Set<string>();
  const failedRequests = new Set<string>();
  const main: MainDocument = { headers: {} };
  let mainId: string | undefined;
  const add = (set: Set<string>, value: string) => {
    if (set.size < LIMIT) set.add(value.slice(0, 300));
  };
  const byId = (id: string): NetworkRecord | undefined => [...records].reverse().find(record => record.id === id);
  const fromExtension = (url?: string) => Boolean(url?.startsWith("chrome-extension://"));

  function handle(method: string, params: any): void {
    if (method === "Network.requestWillBeSent") {
      const redirect = params.redirectResponse;
      const previous = byId(params.requestId);
      if (redirect && previous) {
        Object.assign(previous, { status: redirect.status, finished: params.timestamp });
        if (params.requestId === mainId && main.firstStatus === undefined) {
          main.firstStatus = redirect.status;
          main.location = params.request.url;
        } else if (params.requestId !== mainId && redirect.status >= 400) add(failedRequests, `${redirect.status} ${previous.url}`);
      }
      // Only the first navigation of the main frame; later ones come from scenario actions.
      if (!mainId && params.type === "Document" && params.requestId === params.loaderId && params.frameId === mainFrameId) mainId = params.requestId;
      records.push({ id: params.requestId, url: params.request.url, method: params.request.method, started: params.timestamp, type: params.type });
    } else if (method === "Network.responseReceived") {
      const record = byId(params.requestId);
      const { status, mimeType, headers, url } = params.response;
      if (record) Object.assign(record, { status, mimeType });
      if (params.requestId === mainId) {
        main.status = status;
        main.firstStatus ??= status;
        main.headers = headers ?? {};
      } else if (status >= 400) add(failedRequests, `${status} ${url ?? record?.url}`);
    } else if (method === "Network.loadingFinished") {
      const record = byId(params.requestId);
      if (record) Object.assign(record, { finished: params.timestamp, bytes: params.encodedDataLength });
    } else if (method === "Network.loadingFailed") {
      const record = byId(params.requestId);
      if (record) Object.assign(record, { finished: params.timestamp, error: params.errorText });
      // Aborted requests and intentional blocking are not page defects; 4xx/5xx are already listed.
      const ignored = params.canceled || params.blockedReason === "inspector" || params.errorText === "net::ERR_BLOCKED_BY_CLIENT";
      if (!ignored && params.requestId !== mainId && record && !(record.status && record.status >= 400))
        add(failedRequests, `${params.errorText} ${record.url}`);
    } else if (method === "Runtime.exceptionThrown") {
      const details = params.exceptionDetails;
      if (fromExtension(details.url)) return;
      const message = details.exception?.description?.split("\n")[0] ?? details.exception?.value ?? details.text;
      add(jsErrors, `${message}${details.url ? ` (${details.url}:${(details.lineNumber ?? 0) + 1})` : ""}`);
    } else if (method === "Runtime.consoleAPICalled") {
      if (params.type !== "error" && params.type !== "assert") return;
      if (fromExtension(params.stackTrace?.callFrames?.[0]?.url)) return;
      add(consoleErrors, (params.args ?? []).map((arg: any) => String(arg.value ?? arg.description ?? arg.type)).join(" ") || params.type);
    } else if (method === "Log.entryAdded") {
      const { entry } = params;
      // Network entries repeat what failedRequests already holds.
      if (entry.level === "error" && entry.source !== "network" && !fromExtension(entry.url)) add(consoleErrors, entry.text);
    }
  }

  return {
    handle,
    records,
    /** Copy of the findings so far, taken before the checks issue requests of their own. */
    snapshot: () => ({
      jsErrors: [...jsErrors],
      consoleErrors: [...consoleErrors],
      failedRequests: [...failedRequests],
      main: { ...main },
    }),
  };
}

const sameUrl = (left: string, right: string, base: string) => {
  try {
    const normalize = (value: string) => {
      const url = new URL(value, base);
      url.hash = "";
      return url.href;
    };
    return normalize(left) === normalize(right);
  } catch {
    return false;
  }
};

/**
 * A 3xx expected status tests the first response (and optionally where it points);
 * any other expected status tests the final response.
 */
export function statusFailures(main: MainDocument, expectedStatus: number, expectedLocation: string | undefined, baseUrl: string, lang: Language = "en"): string[] {
  const none = tr(lang, { en: "no response", pl: "brak odpowiedzi", de: "keine Antwort", fr: "aucune réponse", es: "sin respuesta", pt: "sem resposta", ja: "応答なし", it: "nessuna risposta", tr: "yanıt yok" });
  if (expectedStatus < 300 || expectedStatus > 399)
    return main.status === expectedStatus ? [] : [tr(lang, { en: `Expected HTTP ${expectedStatus}, got ${main.status ?? none}.`, pl: `Oczekiwano HTTP ${expectedStatus}, otrzymano: ${main.status ?? none}.`, de: `HTTP ${expectedStatus} erwartet, erhalten: ${main.status ?? none}.`, fr: `HTTP ${expectedStatus} attendu, reçu : ${main.status ?? none}.`, es: `Se esperaba HTTP ${expectedStatus}, se obtuvo ${main.status ?? none}.`, pt: `Esperado HTTP ${expectedStatus}, recebido ${main.status ?? none}.`, ja: `HTTP ${expectedStatus} を期待しましたが、${main.status ?? none} でした。`, it: `Atteso HTTP ${expectedStatus}, ricevuto ${main.status ?? none}.`, tr: `HTTP ${expectedStatus} bekleniyordu, ${main.status ?? none} alındı.` })];
  if (main.firstStatus !== expectedStatus)
    return [tr(lang, { en: `Expected redirect ${expectedStatus}, got ${main.firstStatus ?? none}.`, pl: `Oczekiwano przekierowania ${expectedStatus}, otrzymano: ${main.firstStatus ?? none}.`, de: `Weiterleitung ${expectedStatus} erwartet, erhalten: ${main.firstStatus ?? none}.`, fr: `Redirection ${expectedStatus} attendue, reçu : ${main.firstStatus ?? none}.`, es: `Se esperaba una redirección ${expectedStatus}, se obtuvo ${main.firstStatus ?? none}.`, pt: `Esperado redirecionamento ${expectedStatus}, recebido ${main.firstStatus ?? none}.`, ja: `リダイレクト ${expectedStatus} を期待しましたが、${main.firstStatus ?? none} でした。`, it: `Atteso reindirizzamento ${expectedStatus}, ricevuto ${main.firstStatus ?? none}.`, tr: `${expectedStatus} yönlendirmesi bekleniyordu, ${main.firstStatus ?? none} alındı.` })];
  const failures: string[] = [];
  if (expectedLocation && !sameUrl(expectedLocation, main.location ?? "", baseUrl))
    failures.push(tr(lang, { en: `Expected redirect to ${expectedLocation}, got ${main.location ?? "no target"}.`, pl: `Oczekiwano przekierowania na ${expectedLocation}, otrzymano: ${main.location ?? "brak celu"}.`, de: `Weiterleitung nach ${expectedLocation} erwartet, erhalten: ${main.location ?? "kein Ziel"}.`, fr: `Redirection vers ${expectedLocation} attendue, reçu : ${main.location ?? "aucune cible"}.`, es: `Se esperaba una redirección a ${expectedLocation}, se obtuvo ${main.location ?? "sin destino"}.`, pt: `Esperado redirecionamento para ${expectedLocation}, recebido ${main.location ?? "sem destino"}.`, ja: `${expectedLocation} へのリダイレクトを期待しましたが、${main.location ?? "転送先なし"} でした。`, it: `Atteso reindirizzamento a ${expectedLocation}, ricevuto ${main.location ?? "nessuna destinazione"}.`, tr: `${expectedLocation} adresine yönlendirme bekleniyordu, ${main.location ?? "hedef yok"} alındı.` }));
  if (main.status === undefined || main.status >= 400)
    failures.push(tr(lang, { en: `Redirect target returned ${main.status ?? none}.`, pl: `Cel przekierowania zwrócił: ${main.status ?? none}.`, de: `Weiterleitungsziel lieferte ${main.status ?? none}.`, fr: `La cible de la redirection a renvoyé ${main.status ?? none}.`, es: `El destino de la redirección devolvió ${main.status ?? none}.`, pt: `O destino do redirecionamento retornou ${main.status ?? none}.`, ja: `リダイレクト先が ${main.status ?? none} を返しました。`, it: `La destinazione del reindirizzamento ha restituito ${main.status ?? none}.`, tr: `Yönlendirme hedefi ${main.status ?? none} döndürdü.` }));
  return failures;
}

const valueDirectives = ["unavailable_after", "max-snippet", "max-image-preview", "max-video-preview"];

/** Directives of X-Robots-Tag that forbid indexing or following for every robot or for Googlebot. */
export function xRobotsTagDirectives(headers: Record<string, string>): string[] {
  return Object.entries(headers)
    .filter(([name]) => name.toLowerCase() === "x-robots-tag")
    // CDP joins repeated headers with a newline; a user-agent prefix scopes one header line.
    .flatMap(([, value]) => value.toLowerCase().split("\n"))
    .flatMap(line => {
      const scoped = /^\s*([a-z0-9_-]+)\s*:(.*)$/.exec(line);
      if (scoped && !valueDirectives.includes(scoped[1])) {
        if (scoped[1] !== "googlebot") return [];
        line = scoped[2];
      }
      return line.split(",").map(directive => directive.trim()).filter(directive => /^(noindex|nofollow|none)$/.test(directive));
    });
}

export const xRobotsTagBlocks = (headers: Record<string, string>) => xRobotsTagDirectives(headers).length > 0;

const MAX_LISTED = 10;

export function errorFailures(
  found: { jsErrors: string[]; consoleErrors: string[]; failedRequests: string[] },
  ignore: { ignoreJsErrors?: boolean; ignoreConsoleErrors?: boolean; ignoreFailedRequests?: boolean },
  lang: Language = "en",
): string[] {
  const list = (label: string, items: string[], ignored?: boolean) =>
    ignored ? [] : [
      ...items.slice(0, MAX_LISTED).map(item => `${label}: ${item}`),
      ...(items.length > MAX_LISTED ? [`${label}: ${tr(lang, { en: `+${items.length - MAX_LISTED} more`, pl: `i jeszcze ${items.length - MAX_LISTED}`, de: `+${items.length - MAX_LISTED} weitere`, fr: `+${items.length - MAX_LISTED} de plus`, es: `+${items.length - MAX_LISTED} más`, pt: `+${items.length - MAX_LISTED} a mais`, ja: `ほか ${items.length - MAX_LISTED} 件`, it: `+${items.length - MAX_LISTED} altri`, tr: `+${items.length - MAX_LISTED} tane daha` })}`] : []),
    ];
  return [
    ...list(tr(lang, { en: "JS error", pl: "Błąd JS", de: "JS-Fehler", fr: "Erreur JS", es: "Error de JS", pt: "Erro de JS", ja: "JS エラー", it: "Errore JS", tr: "JS hatası" }), found.jsErrors, ignore.ignoreJsErrors),
    ...list(tr(lang, { en: "Console error", pl: "Błąd konsoli", de: "Konsolenfehler", fr: "Erreur de console", es: "Error de consola", pt: "Erro de console", ja: "コンソールエラー", it: "Errore di console", tr: "Konsol hatası" }), found.consoleErrors, ignore.ignoreConsoleErrors),
    ...list(tr(lang, { en: "Failed request", pl: "Nieudane żądanie", de: "Fehlgeschlagene Anfrage", fr: "Requête échouée", es: "Solicitud fallida", pt: "Requisição com falha", ja: "失敗したリクエスト", it: "Richiesta non riuscita", tr: "Başarısız istek" }), found.failedRequests, ignore.ignoreFailedRequests),
  ];
}
