export type ServiceStatus =
  | "connecting"
  | "waking"
  | "ready"
  | "reconnecting"
  | "offline"
  | "unavailable";

type Health = { online: boolean; mock: boolean; llm_mock: boolean };
type Timer = ReturnType<typeof setTimeout>;

/** One monitor per mounted app. Action checks share the current health request. */
export function monitorConnection(
  url: string,
  onStatus: (status: ServiceStatus, health?: Health) => void,
) {
  let status: ServiceStatus = "connecting";
  let request: AbortController | undefined;
  let pending: Promise<boolean> | undefined;
  let next: Timer | undefined;
  let slow: Timer | undefined;
  let deadline: Timer | undefined;
  let retryDelay = 3000;
  let stopped = false;

  function publish(value: ServiceStatus, health?: Health) {
    status = value;
    onStatus(value, health);
  }

  function clearCycle() {
    clearTimeout(next);
    clearTimeout(slow);
    clearTimeout(deadline);
    deadline = undefined;
    retryDelay = 3000;
    request?.abort();
    request = undefined;
    pending = undefined;
  }

  function offline() {
    clearCycle();
    if (!stopped && status !== "offline") publish("offline");
  }

  function check(): Promise<boolean> {
    if (stopped) return Promise.resolve(false);
    if (!navigator.onLine) {
      offline();
      return Promise.resolve(false);
    }
    if (pending) return pending;
    clearTimeout(next);
    if (status === "offline" || status === "unavailable") publish("connecting");
    if (deadline === undefined) {
      slow = setTimeout(() => {
        publish(status === "connecting" ? "waking" : "reconnecting");
      }, 5000);
      deadline = setTimeout(() => {
        clearCycle();
        publish("unavailable");
      }, 90000);
    }
    const controller = new AbortController();
    request = controller;
    pending = attempt(controller);
    return pending;
  }

  async function attempt(controller: AbortController) {
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error("Health check failed");
      const health: Health = await response.json();
      if (health?.online !== true) throw new Error("Service unavailable");
      if (request !== controller) return false;
      clearCycle();
      publish("ready", health);
      next = setTimeout(() => {
        if (!document.hidden) void check();
      }, 30000);
      return true;
    } catch {
      if (request !== controller) return false;
      if (!navigator.onLine) {
        offline();
        return false;
      }
      if (status === "ready") publish("reconnecting");
      next = setTimeout(check, retryDelay);
      retryDelay = Math.min(retryDelay * 2, 10000);
      return false;
    } finally {
      clearTimeout(timeout);
      if (request === controller) {
        request = undefined;
        pending = undefined;
      }
    }
  }

  return {
    check,
    offline,
    onVisible() {
      if (!document.hidden && status === "ready") void check();
    },
    stop() {
      stopped = true;
      clearCycle();
    },
  };
}
