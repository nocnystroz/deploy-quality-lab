export type Engine = "browser" | "fetch";
export type Aggregate = "p50" | "median" | "p75" | "p90";
export type SeriesKind = "before" | "after" | "custom";
export type Action =
  | { type: "click"; selector: string; timeoutMs: number; optional?: boolean }
  | { type: "wait"; durationMs: number }
  | { type: "scroll"; x: number; y: number };

export interface Thresholds {
  /** Maximum allowed aggregate value in milliseconds. */
  totalMs?: number;
  ttfbMs?: number;
  lcpMs?: number;
  /** Largest allowed increase over reference, in percent. */
  regressionPercent?: number;
}

export interface TestProfile {
  id: string;
  name: string;
  urls: string[];
  engine: Engine;
  runs: number;
  aggregate: Aggregate;
  disableCache: boolean;
  userAgent?: string;
  blockedPatterns: string[];
  actions: Action[];
  network?: { downloadKbps: number; uploadKbps: number; latencyMs: number };
  cpuSlowdown?: number;
  viewport?: {
    width: number;
    height: number;
    deviceScaleFactor: number;
    mobile: boolean;
  };
  /** Unrecorded attempts used to stabilise a test environment before measured runs. */
  warmupRuns: number;
  /** Pause between completed attempts, in milliseconds. */
  runIntervalMs: number;
  /** Maximum duration of one navigation or HTTP request, in milliseconds. */
  requestTimeoutMs: number;
  thresholds: Thresholds;
  /** Stores a compact CDP diagnostic log with the run; never sent off-device. */
  debugMode?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Metrics {
  totalMs: number;
  ttfbMs?: number;
  domContentLoadedMs?: number;
  loadMs?: number;
  fcpMs?: number;
  lcpMs?: number;
  cls?: number;
  inpMs?: number;
  transferBytes?: number;
  status?: number;
}

export interface Artifact {
  kind: "har" | "trace" | "debug" | "screenshot";
  filename: string;
  mimeType: string;
  content: string;
}

export interface TestRun {
  id: string;
  url: string;
  index: number;
  startedAt: string;
  durationMs: number;
  metrics?: Metrics;
  error?: string;
  artifacts?: Artifact[];
}

export interface Series {
  id: string;
  profileId: string;
  profileName: string;
  /** Immutable test configuration used to create this series. */
  profileSnapshot: TestProfile;
  kind: SeriesKind;
  label: string;
  createdAt: string;
  runs: TestRun[];
  aggregate: Aggregate;
  summary?: Metrics;
  thresholdFailures: string[];
  referenceSeriesId?: string;
  /** How metrics were measured; missing means 1 (legacy). Different versions are not comparable. */
  metricsVersion?: number;
  /** Chrome traces from separate, unmeasured diagnostic runs, one per URL. */
  diagnostics?: { url: string; artifacts: Artifact[]; error?: string }[];
  /** Smoke run executed as part of this series. */
  smokeRunId?: string;
  /** A smoke suite was requested, so a missing run makes the result incomplete. */
  smokeExpected?: boolean;
}

export interface SmokeCase {
  id: string;
  name: string;
  path: string;
  expectedStatus: number;
  /** Redirect target, tested when expectedStatus is 3xx. */
  expectedLocation?: string;
  /** Error checks are on unless ignored. Suites saved or exported before the checks existed get them ignored (DB upgrade, JSON import). */
  ignoreJsErrors?: boolean;
  ignoreConsoleErrors?: boolean;
  ignoreFailedRequests?: boolean;
  expectedText?: string;
  expectedSelector?: string;
  seoChecks?: SeoCheck[];
  textChecks?: TextCheck[];
  actions: Action[];
}

export interface TextCheck {
  id: string;
  name: string;
  source: "css" | "xpath" | "regex";
  query: string;
  /** Optional element attribute; otherwise the element text is extracted. */
  attribute?: string;
  minLength?: number;
  maxLength?: number;
}

export type SeoCheck =
  | "title"
  | "metaDescription"
  | "canonical"
  | "hreflang"
  | "robots"
  | "htmlLang"
  | "h1"
  | "indexable"
  | "canonicalSelf"
  | "hreflangXDefault"
  | "hreflangReciprocal"
  | "titleLength"
  | "metaDescriptionLength"
  | "robotsTxt"
  | "sitemapXml";

export interface SeoRules {
  titleMinLength: number;
  titleMaxLength: number;
  descriptionMinLength: number;
  descriptionMaxLength: number;
}

export interface SmokeSuite {
  id: string;
  name: string;
  baseUrl: string;
  blockedPatterns: string[];
  requestTimeoutMs: number;
  seoRules?: SeoRules;
  cases: SmokeCase[];
  /** Periodic background runs of the saved suite; missing means off. */
  schedule?: { periodMinutes: number };
  createdAt: string;
  updatedAt: string;
}

export interface SmokeCheckResult {
  id: string;
  caseId: string;
  caseName: string;
  url: string;
  status: "passed" | "failed";
  durationMs: number;
  actualStatus?: number;
  redirect?: { status: number; location: string };
  jsErrors?: string[];
  consoleErrors?: string[];
  failedRequests?: string[];
  framework?: "nextjs" | "react" | "unknown";
  /** Timing and network delta for SPA interactions such as router navigation. */
  interactions?: {
    action: string;
    durationMs: number;
    routeChanged: boolean;
    resources: number;
    transferBytes: number;
  }[];
  failures: string[];
  artifacts?: Artifact[];
}

export interface SmokeRun {
  id: string;
  suiteId: string;
  suiteName: string;
  suiteSnapshot: SmokeSuite;
  status: "passed" | "failed" | "stopped";
  /** Missing means a manual run made before triggers were recorded. */
  trigger?: "manual" | "schedule" | "flow";
  createdAt: string;
  results: SmokeCheckResult[];
}
