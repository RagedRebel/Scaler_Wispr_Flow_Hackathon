import type { Language } from "./languages";
export const BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
).replace(/\/$/, "");
export const DEMO = "00000000-0000-4000-8000-000000000014";
export const terms = [
  "Dolo-650",
  "Asthalin",
  "Deriphyllin",
  "Azithral",
  "khansi",
  "balgam",
  "saans phoolna",
];
export type Profile = {
  id: string;
  token: string;
  lang: Language;
  tts: boolean;
  dictionary: string[];
  demo: boolean;
};
export type Tier = "GREEN" | "AMBER" | "RED";
export type Intake = {
  symptoms: string[];
  onset_date: string | null;
  duration_days: number | null;
  severity: number;
  medications: string[];
  red_flags: string[];
  confidence: number;
  ui_summary: string;
};
export type RecordEntry = {
  checkin_id: string;
  created_at: string;
  structured_json: Intake;
  ui_summary: string;
  tier: Tier;
  acoustic_quality: string;
  snr_db: number | null;
  red_flag_triggered: boolean;
  risk_score: number;
  baseline_progress: number;
  baseline_building?: boolean;
  is_healthy_onboarding: boolean;
  scores: {
    symptom_score: number;
    drift_score: number;
    acoustic_score: number | null;
    risk_score: number;
  };
};
export type Day = { date: string; risk: number | null; drift?: number | null };
export type History = {
  baseline_status: number;
  daily: Day[];
  checkins: RecordEntry[];
  doctor_card: (RecordEntry & { notice: string; daily: Day[] }) | null;
};
export type Repair = { needs_form: true; feature_ticket: string };
export type Review = {
  text: string;
  id: string;
  healthy: boolean;
  entry?: RecordEntry;
  ticket?: string;
};
export async function api<T>(
  path: string,
  token = "",
  options: RequestInit = {},
): Promise<T> {
  if (!navigator.onLine) {
    window.dispatchEvent(new Event("svara-disconnect"));
    throw new Error("Offline");
  }
  const headers = new Headers(options.headers);
  if (token) headers.set("Authorization", "Bearer " + token);
  if (typeof options.body === "string")
    headers.set("Content-Type", "application/json");
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener("abort", abort, { once: true });
  if (options.signal?.aborted) abort();
  const timer = setTimeout(abort, 20000);
  try {
    const response = await fetch(BASE + path, {
      ...options,
      headers,
      cache: "no-store",
      signal: controller.signal,
    });
    if (
      response.status === 503 ||
      response.status === 502 ||
      response.status === 504
    )
      window.dispatchEvent(new Event("svara-disconnect"));
    if (!response.ok)
      throw new Error(
        (await response.json().catch(() => ({}))).detail || "Request failed",
      );
    return (await response.json()) as T;
  } catch (err) {
    if (
      (err instanceof TypeError || controller.signal.aborted) &&
      !options.signal?.aborted
    )
      window.dispatchEvent(new Event("svara-disconnect"));
    throw err;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", abort);
  }
}
export function indianDay(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(date);
}
export function showDate(value: string, lang: Language) {
  return new Intl.DateTimeFormat(lang + "-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}
