import { BASE } from "../api";

/** Local mode checks its configured API; live transcription also reports provider timeouts. */
export async function checkConnection(): Promise<{
  online: boolean;
  mock: boolean;
  llm_mock: boolean;
}> {
  if (!navigator.onLine) throw new Error("Offline");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(BASE + "/api/health", {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("Connection unavailable");
    const health = await response.json();
    if (health.online !== true) throw new Error("Service unavailable");
    return health;
  } finally {
    clearTimeout(timer);
  }
}
