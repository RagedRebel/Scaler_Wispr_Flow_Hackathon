"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Mic,
  Square,
  Keyboard,
  Settings2,
  CheckCircle2,
  TriangleAlert,
} from "lucide-react";
import { useApp, speak } from "@/components/Companion";
import Preferences from "@/components/Preferences";
import {
  capture,
  wave,
  Voicing,
  quietRoom,
  usableVowel,
  coughPeak,
} from "@/lib/audio/capture";
import { BASE, api, type Repair, type RecordEntry } from "@/lib/api";
import {
  openSpeech,
  type SpeechGrant,
  type SpeechSession,
} from "@/lib/speech/client";

type Stage = "noise" | "speech" | "vowel" | "cough" | "manual";
const respiratory =
  /cough|breath|khansi|balgam|saans|खांसी|खाँसी|सांस|ಕೆಮ್ಮು|ಉಸಿರ|இருமல்|மூச்சு|దగ్గు|ఆయాసం|खोकला|धाप|কাশি|শ্বাস/i;
export default function Checkin() {
  const { profile, t, lang, healthy, setHealthy, setReview, probe, mock, llmMock } =
    useApp();
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("noise"),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [denied, setDenied] = useState(false);
  const [words, setWords] = useState(""),
    [elapsed, setElapsed] = useState(0),
    [levels, setLevels] = useState<number[]>([]),
    [snr, setSnr] = useState<number | null>(null);
  const [retakes, setRetakes] = useState(0),
    [coughTries, setCoughTries] = useState(0),
    [processing, setProcessing] = useState(false);
  const memory = useRef<{
    speech?: Int16Array;
    vowel?: Int16Array;
    cough?: Int16Array;
  }>({});
  const life = useRef<AbortController | null>(null),
    action = useRef<AbortController | null>(null),
    floor = useRef(-80),
    nonce = useRef("");
  function wipe() {
    for (const a of Object.values(memory.current)) a?.fill(0);
    memory.current = {};
  }
  useEffect(() => {
    life.current = new AbortController();
    nonce.current = crypto.randomUUID();
    const stop = () => {
      life.current?.abort();
      action.current?.abort();
      wipe();
      setWords("");
    };
    window.addEventListener("svara-stop-capture", stop);
    return () => {
      stop();
      window.removeEventListener("svara-stop-capture", stop);
    };
  }, []);
  const prompts = {
    noise: t.noisePrompt,
    speech: t.speechPrompt,
    vowel: t.vowelPrompt,
    cough: t.coughPrompt,
    manual: t.manual,
  };
  useEffect(() => {
    if (profile && stage !== "manual") speak(prompts[stage], lang, profile.tts);
    return () => {
      if ("speechSynthesis" in window) speechSynthesis.cancel();
    };
  }, [stage, profile, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  function manual() {
    action.current?.abort();
    wipe();
    floor.current = -80;
    setSnr(null);
    setStage("manual");
    setBusy(false);
    setMsg("");
    setWords("");
  }
  async function submit(text = words) {
    if (
      !profile ||
      !text.trim() ||
      !(await probe()) ||
      life.current?.signal.aborted
    )
      return;
    setProcessing(true);
    setMsg("");
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    const form = new FormData();
    form.set("user_id", profile.id);
    form.set("checkin_id", nonce.current);
    form.set("transcript_clean", text);
    form.set("is_healthy_onboarding", String(healthy));
    form.set("noise_floor_dbfs", String(floor.current));
    for (const [name, pcm] of Object.entries(memory.current))
      if (pcm) form.set(name + "_pcm", wave(pcm), name + ".wav");
    if (
      llmMock &&
      new URLSearchParams(location.search).get("failure") === "invalid-json"
    )
      form.set("force_invalid", "true");
    try {
      const out = await api<RecordEntry | Repair>(
        "/api/checkins/analyze",
        profile.token,
        { method: "POST", body: form, signal: life.current!.signal },
      );
      if (life.current?.signal.aborted) return;
      setReview({
        text,
        id: nonce.current,
        healthy,
        ...("needs_form" in out
          ? { ticket: out.feature_ticket }
          : { entry: out }),
      });
      router.push("/app/confirm");
    } catch {
      if (!life.current?.signal.aborted) {
        setMsg(t.reportError);
        setStage("manual");
      }
    } finally {
      wipe();
      setProcessing(false);
    }
  }
  async function record() {
    if (busy || !profile || action.current || life.current?.signal.aborted)
      return;
    const ctrl = new AbortController();
    action.current = ctrl;
    if (!(await probe()) || ctrl.signal.aborted) {
      action.current = null;
      return;
    }
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    setBusy(true);
    setDenied(false);
    setMsg("");
    setElapsed(0);
    setLevels([]);
    const seconds =
      stage === "speech"
        ? 18
        : stage === "vowel"
          ? 5
          : stage === "cough"
            ? 2
            : 3;
    let session: SpeechSession | undefined;
    try {
      if (stage === "speech") {
        setWords("");
        const grant = await api<SpeechGrant>(
          "/api/speech/session",
          profile.token,
          { method: "POST", signal: ctrl.signal },
        );
        session = openSpeech(
          BASE,
          grant,
          ctrl.signal,
          setWords,
          new URLSearchParams(location.search).get("failure") === "ws-drop",
        );
      }
      const voicing = new Voicing(floor.current);
      let lastUi = -1;
      const result = await capture(seconds, ctrl.signal, (part, info) => {
        session?.append(part);
        voicing.observe(info.db, part.length);
        if (stage === "speech" && voicing.silent) throw Error("silence");
        if (info.elapsed - lastUi >= 0.08) {
          lastUi = info.elapsed;
          setElapsed(info.elapsed);
          setLevels((prev) => [
            ...prev.slice(-47),
            Math.min(1, info.level * 9),
          ]);
        }
      });
      if (ctrl.signal.aborted) {
        result.pcm.fill(0);
        return;
      }
      if (stage === "noise") {
        floor.current = result.db;
        result.pcm.fill(0);
        if (!quietRoom(result.db)) setMsg(t.noisy);
        else {
          setMsg(t.quiet);
          setStage("speech");
        }
      }
      if (stage === "speech") {
        memory.current.speech?.fill(0);
        memory.current.speech = result.pcm;
        setSnr(result.db - floor.current);
        const text = await session!.finish(wave(result.pcm));
        if (ctrl.signal.aborted) return;
        setWords(text);
        setStage("vowel");
      }
      if (stage === "vowel") {
        if (!usableVowel(voicing.longest, result.peak)) {
          result.pcm.fill(0);
          setRetakes((n) => n + 1);
          setMsg(result.peak >= 0.99 ? t.vowelClipped : t.vowelError);
        } else {
          memory.current.vowel = result.pcm;
          if (respiratory.test(words)) setStage("cough");
          else await submit();
        }
      }
      if (stage === "cough") {
        if (!coughPeak(result.peak, floor.current)) {
          result.pcm.fill(0);
          setCoughTries((n) => n + 1);
          setMsg(t.coughError);
        } else {
          memory.current.cough = result.pcm;
          await submit();
        }
      }
    } catch (e) {
      if (ctrl.signal.aborted) return;
      if (
        e instanceof DOMException &&
        (e.name === "NotAllowedError" || e.name === "NotFoundError")
      ) {
        setDenied(true);
        setMsg(t.denied);
      } else if (e instanceof Error && e.message === "silence") {
        setMsg(t.silence);
        setWords("");
      } else {
        setMsg(t.reportError);
        if (stage === "speech") {
          wipe();
          setWords("");
        }
        void probe();
      }
    } finally {
      session?.close();
      action.current = null;
      setBusy(false);
    }
  }
  if (!profile) return <Preferences />;
  if (processing)
    return (
      <section className="panel accent" role="status">
        <h1>{t.analyzing}</h1>
      </section>
    );
  const seconds =
    stage === "speech" ? 18 : stage === "vowel" ? 5 : stage === "cough" ? 2 : 3;
  return (
    <div className="stack">
      <h1>{t.checkin}</h1>
      {stage === "noise" && (
        <label className="checkline">
          <input
            type="checkbox"
            checked={healthy}
            disabled={busy}
            onChange={(e) => setHealthy(e.target.checked)}
          />
          {t.healthy}
        </label>
      )}
      {mock && stage !== "manual" && <p className="small">{t.mockNotice}</p>}
      {stage === "manual" ? (
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label className="field">
            {t.manual}
            <textarea
              required
              maxLength={5000}
              value={words}
              onChange={(e) => setWords(e.target.value)}
            />
          </label>
          <button className="action ink" disabled={!words.trim()}>
            {t.next}
          </button>
        </form>
      ) : (
        <section className="panel mic-panel">
          <span className="mono">
            {stage === "noise"
              ? "1 / 3"
              : stage === "speech"
                ? "2 / 3"
                : "3 / 3"}{" "}
            · {seconds}s
          </span>
          <h2>{t[stage]}</h2>
          <p>{prompts[stage]}</p>
          <svg
            className="wave"
            viewBox="0 0 300 58"
            role="img"
            aria-label={t[stage]}
          >
            <path d="M4 29H296" stroke="currentColor" opacity=".25" />
            {levels.map((v, i) => (
              <line
                key={i}
                x1={6 + i * 6}
                x2={6 + i * 6}
                y1={28 - v * 26}
                y2={30 + v * 26}
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
              />
            ))}
          </svg>
          {!(stage === "vowel" && retakes >= 2) &&
            !(stage === "cough" && coughTries >= 2) && (
              <button
                type="button"
                className={"mic " + (busy ? "recording" : "")}
                aria-label={busy ? t.stop : msg && msg !== t.quiet ? t.retry : t.start}
                onClick={() => (busy ? action.current?.abort() : void record())}
              >
                {busy ? <Square /> : <Mic size={38} />}
              </button>
            )}
          <p aria-live="polite">
            {busy
              ? Math.max(0, seconds - Math.floor(elapsed)) + " s"
              : msg && msg !== t.quiet
                ? t.retry
                : t[stage]}
          </p>
          {stage === "cough" && (
            <button
              className="action outline"
              disabled={busy}
              onClick={() => void submit()}
            >
              {t.skip}
            </button>
          )}
          {stage === "vowel" && retakes >= 2 && (
            <button className="action outline" onClick={() => void submit()}>
              {t.symptomOnly} · {t.next}
            </button>
          )}
        </section>
      )}
      {msg && (
        <p role="status" className={msg === t.quiet ? "status" : "alert"}>
          {msg === t.quiet ? (
            <CheckCircle2 size={20} />
          ) : (
            <TriangleAlert size={20} />
          )}{" "}
          {msg}
        </p>
      )}
      {denied && (
        <aside className="panel">
          <Settings2 />
          <p>{t.micGuide}</p>
        </aside>
      )}
      {snr !== null && snr < 12 && <p className="alert">{t.lowSnr}</p>}
      {stage !== "manual" && words && (
        <div className="panel">
          <h2>{t.transcript}</h2>
          <p>{words}</p>
          <div className="chips">
            {words
              .match(
                /dry cough|khansi|balgam|saans phoolna|chest pain|Dolo-650|Asthalin/gi,
              )
              ?.map((s, i) => (
                <span className="chip" key={i}>
                  {s}
                </span>
              ))}
          </div>
        </div>
      )}
      {stage !== "manual" && (
        <button className="action outline" disabled={busy} onClick={manual}>
          <Keyboard />
          {t.manual}
        </button>
      )}
    </div>
  );
}
