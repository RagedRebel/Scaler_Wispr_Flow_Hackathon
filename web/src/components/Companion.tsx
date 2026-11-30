"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { CircleCheck, House, LoaderCircle, ServerOff, WifiOff } from "lucide-react";
import Brand from "./Brand";
import { BASE, type Profile, type Review } from "@/lib/api";
import { monitorConnection, type ServiceStatus } from "@/lib/offline/connectivity";
import { copy, languages, type Language } from "@/lib/languages";

type State = {
  profile: Profile | null;
  saveProfile: (v: Profile | null) => void;
  demo: boolean;
  toggleDemo: (v: boolean) => void;
  lang: Language;
  setLang: (l: Language) => void;
  healthy: boolean;
  setHealthy: (h: boolean) => void;
  review: Review | null;
  setReview: (r: Review | null) => void;
  mock: boolean;
  llmMock: boolean;
  probe: () => Promise<boolean>;
};
const Context = createContext<State | null>(null);
export function useApp() {
  const app = useContext(Context);
  if (!app) throw Error("Missing companion");
  return { ...app, t: copy[app.lang] };
}
export function speak(text: string, lang: Language, enabled: boolean) {
  if (enabled && "speechSynthesis" in window) {
    speechSynthesis.cancel();
    const msg = new SpeechSynthesisUtterance(text);
    msg.lang = languages.find((l) => l.code === lang)!.locale;
    speechSynthesis.speak(msg);
  }
}
export default function Companion({ children }: { children: React.ReactNode }) {
  const [personal, setPersonal] = useState<Profile | null>(null),
    [sandbox, setSandbox] = useState<Profile | null>(null),
    [demo, setDemo] = useState(false);
  const [lang, setLang] = useState<Language>("en"),
    [healthy, setHealthy] = useState(false),
    [review, setReview] = useState<Review | null>(null);
  const [status, setStatus] = useState<ServiceStatus>("connecting"),
    [mock, setMock] = useState(false),
    [llmMock, setLlmMock] = useState(false);
  const path = usePathname();
  const monitor = useRef<ReturnType<typeof monitorConnection> | null>(null);
  const profile = demo ? sandbox : personal;
  const t = copy[lang];
  const probe = useCallback(
    () => monitor.current?.check() ?? Promise.resolve(false),
    [],
  );
  useEffect(() => {
    const d =
      new URLSearchParams(location.search).get("demo") === "1" ||
      sessionStorage.getItem("svara-mode") === "demo";
    setDemo(d);
    if (d) sessionStorage.setItem("svara-mode", "demo");
    try {
      const p = JSON.parse(localStorage.getItem("svara-profile") || "null"),
        s = JSON.parse(sessionStorage.getItem("svara-sandbox") || "null");
      setPersonal(p);
      setSandbox(s);
      setLang((d ? s : p)?.lang || "en");
    } catch {}
    const connection = monitorConnection(BASE + "/api/health", (value, health) => {
      setStatus(value);
      if (health) {
        setMock(health.mock);
        setLlmMock(health.llm_mock);
      }
      if (value === "offline" || value === "unavailable") {
        setReview(null);
        if ("speechSynthesis" in window) speechSynthesis.cancel();
        window.dispatchEvent(new Event("svara-stop-capture"));
      }
    });
    monitor.current = connection;
    void connection.check();
    window.addEventListener("offline", connection.offline);
    window.addEventListener("online", connection.check);
    window.addEventListener("svara-disconnect", connection.check);
    document.addEventListener("visibilitychange", connection.onVisible);
    if ("serviceWorker" in navigator)
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => {
      connection.stop();
      monitor.current = null;
      window.removeEventListener("offline", connection.offline);
      window.removeEventListener("online", connection.check);
      window.removeEventListener("svara-disconnect", connection.check);
      document.removeEventListener("visibilitychange", connection.onVisible);
      window.dispatchEvent(new Event("svara-stop-capture"));
      if ("speechSynthesis" in window) speechSynthesis.cancel();
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    return () => {
      document.documentElement.lang = "en";
    };
  }, [lang]);
  function saveProfile(p: Profile | null) {
    const storage = demo ? sessionStorage : localStorage,
      key = demo ? "svara-sandbox" : "svara-profile";
    if (p) storage.setItem(key, JSON.stringify(p));
    else storage.removeItem(key);
    (demo ? setSandbox : setPersonal)(p);
    setReview(null);
  }
  function toggleDemo(d: boolean) {
    setDemo(d);
    sessionStorage.setItem("svara-mode", d ? "demo" : "personal");
    setLang((d ? sandbox : personal)?.lang || "en");
    setReview(null);
    setHealthy(false);
    window.history.replaceState(null, "", d ? "/app?demo=1" : "/app");
  }
  const appOpen = status === "ready" || status === "reconnecting";
  const waiting = status === "connecting" || status === "waking";
  return (
    <Context.Provider
      value={{
        profile,
        saveProfile,
        demo,
        toggleDemo,
        lang,
        setLang,
        healthy,
        setHealthy,
        review,
        setReview,
        mock,
        llmMock,
        probe,
      }}
    >
      <main className="app-wrap">
        <header className="app-head">
          <Brand />
          {appOpen && (
            <span className="service-badge" role="status">
              {status === "ready" ? (
                <CircleCheck size={16} aria-hidden />
              ) : (
                <LoaderCircle className="service-spinner" size={16} aria-hidden />
              )}
              {t[status]}
            </span>
          )}
          {path !== "/app" && (
            <Link href="/app">
              <House size={18} />
              {t.home}
            </Link>
          )}
        </header>
        {appOpen ? (
          children
        ) : (
          <section className="panel accent service-panel">
            {waiting ? (
              <LoaderCircle className="service-spinner" aria-hidden />
            ) : status === "offline" ? (
              <WifiOff aria-hidden />
            ) : (
              <ServerOff aria-hidden />
            )}
            <p role="status">
              {status === "unavailable" ? t.serviceUnavailable : t[status]}
            </p>
            {!waiting && (
              <button className="action ink" onClick={() => void probe()}>
                {t.retry}
              </button>
            )}
          </section>
        )}
      </main>
    </Context.Provider>
  );
}
