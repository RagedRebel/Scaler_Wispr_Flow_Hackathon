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
import { House, WifiOff } from "lucide-react";
import Brand from "./Brand";
import type { Profile, Review } from "@/lib/api";
import { checkConnection } from "@/lib/offline/connectivity";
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
  const [online, setOnline] = useState<boolean | null>(null),
    [mock, setMock] = useState(false),
    [llmMock, setLlmMock] = useState(false);
  const state = useRef(0),
    live = useRef(true),
    path = usePathname();
  const pendingProbe = useRef<ReturnType<typeof checkConnection> | null>(null);
  const profile = demo ? sandbox : personal;
  const t = copy[lang];
  const disconnect = useCallback(() => {
    state.current++;
    pendingProbe.current = null;
    setOnline(false);
    setReview(null);
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    window.dispatchEvent(new Event("svara-stop-capture"));
  }, []);
  const probe = useCallback(async () => {
    const version = state.current;
    if (!navigator.onLine) {
      disconnect();
      return false;
    }
    const current = pendingProbe.current ?? checkConnection();
    pendingProbe.current = current;
    try {
      const health = await current;
      if (!live.current || state.current !== version) return false;
      setMock(health.mock);
      setLlmMock(health.llm_mock);
      setOnline(true);
      return true;
    } catch {
      if (live.current && state.current === version) disconnect();
      return false;
    } finally {
      if (pendingProbe.current === current) pendingProbe.current = null;
    }
  }, [disconnect]);
  useEffect(() => {
    live.current = true;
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
    void probe();
    const id = setInterval(() => void probe(), 3000);
    window.addEventListener("offline", disconnect);
    window.addEventListener("online", probe);
    window.addEventListener("svara-disconnect", disconnect);
    if ("serviceWorker" in navigator)
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => {
      live.current = false;
      clearInterval(id);
      window.removeEventListener("offline", disconnect);
      window.removeEventListener("online", probe);
      window.removeEventListener("svara-disconnect", disconnect);
      window.dispatchEvent(new Event("svara-stop-capture"));
      if ("speechSynthesis" in window) speechSynthesis.cancel();
    };
  }, [probe, disconnect]);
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
          {path !== "/app" && (
            <Link href="/app">
              <House size={18} />
              {t.home}
            </Link>
          )}
        </header>
        {online === null ? (
          <p role="status">{t.checking}</p>
        ) : online === false ? (
          <section className="panel accent" role="alert">
            <WifiOff size={36} />
            <h1>{t.reconnect}</h1>
            <button className="action ink" onClick={() => void probe()}>
              {t.retry}
            </button>
          </section>
        ) : (
          children
        )}
      </main>
    </Context.Provider>
  );
}
