"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mic, Check } from "lucide-react";
import { speak, useApp } from "@/components/Companion";
import { BASE, api, indianDay, type RecordEntry } from "@/lib/api";
import { parseCommand } from "@/lib/audio/commands";
import { capture, wave } from "@/lib/audio/capture";
import {
  openSpeech,
  type SpeechGrant,
  type SpeechSession,
} from "@/lib/speech/client";
export default function Confirm() {
  const { t, profile, review, setReview, lang, probe, mock } = useApp(),
    router = useRouter();
  const data = review?.entry?.structured_json;
  const [onset, setOnset] = useState(data?.onset_date || ""),
    [severity, setSeverity] = useState(String(data?.severity ?? "")),
    [symptoms, setSymptoms] = useState(data?.symptoms.join(", ") || ""),
    [meds, setMeds] = useState(data?.medications.join(", ") || ""),
    [flags, setFlags] = useState(data?.red_flags || []);
  const [text, setText] = useState(review?.text || ""),
    [command, setCommand] = useState(""),
    [editing, setEditing] = useState(!data),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  const life = useRef<AbortController | null>(null);
  useEffect(() => {
    life.current = new AbortController();
    const stop = () => life.current?.abort();
    window.addEventListener("svara-stop-capture", stop);
    return () => {
      stop();
      window.removeEventListener("svara-stop-capture", stop);
    };
  }, []);
  useEffect(() => {
    if (profile) speak(data?.ui_summary || t.invalid, lang, profile.tts);
  }, [data?.ui_summary, profile, lang, t.invalid]);
  const uncertain =
    !!data && (data.confidence < 0.75 || data.duration_days === null);
  const clarifyDuration = data?.duration_days == null || !onset;
  function go() {
    if (review?.entry) {
      const id = review.entry.checkin_id;
      setReview(null);
      router.push("/app/guidance?id=" + id);
    }
  }
  async function save(date = onset, goAfter = false, field?: "onset_date") {
    if (!profile || !review || !(await probe()) || life.current?.signal.aborted)
      return;
    if (!date || severity === "" || +severity < 0 || +severity > 10) {
      setEditing(true);
      setMsg(t.followup);
      return;
    }
    const split = (s: string) =>
      s
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
    const edits = {
      onset_date: date,
      severity: Number(severity),
      symptoms: split(symptoms),
      medications: split(meds),
      red_flags: flags,
    };
    setBusy(true);
    setMsg("");
    try {
      let entry: RecordEntry;
      if (review.entry) {
        entry = await api<RecordEntry>(
          "/api/checkins/" + review.id,
          profile.token,
          {
            method: "PATCH",
            body: JSON.stringify(
              field === "onset_date" ? { onset_date: date } : edits,
            ),
            signal: life.current!.signal,
          },
        );
      } else {
        const f = new FormData();
        Object.entries({
          user_id: profile.id,
          checkin_id: review.id,
          manual_json: JSON.stringify(edits),
          feature_ticket: review.ticket || "",
          transcript_clean: text,
          is_healthy_onboarding: String(review.healthy),
        }).forEach(([k, v]) => f.set(k, v));
        entry = await api<RecordEntry>("/api/checkins/analyze", profile.token, {
          method: "POST",
          body: f,
          signal: life.current!.signal,
        });
      }
      setReview({ ...review, text, entry, ticket: undefined });
      setEditing(false);
      if (goAfter) {
        setReview(null);
        router.push("/app/guidance?id=" + entry.checkin_id);
      }
    } catch {
      setMsg(t.reportError);
    } finally {
      setBusy(false);
    }
  }
  async function applyCommand(value: string) {
    const result = parseCommand(value);
    if (result.confirm) {
      if (uncertain || editing) await save(onset, true);
      else go();
    } else if (result.onset_date) {
      setOnset(result.onset_date);
      await save(result.onset_date, false, "onset_date");
    } else setMsg(t.voiceHint);
  }
  async function listen() {
    if (!profile || !(await probe()) || life.current?.signal.aborted) return;
    setBusy(true);
    setMsg("");
    let session: SpeechSession | undefined;
    try {
      if ("speechSynthesis" in window) speechSynthesis.cancel();
      const grant = await api<SpeechGrant>(
        "/api/speech/session",
        profile.token,
        { method: "POST", signal: life.current!.signal },
      );
      session = openSpeech(BASE, grant, life.current!.signal, setCommand);
      const a = await capture(4, life.current!.signal, (p) =>
        session!.append(p),
      );
      let cmd = "";
      try {
        cmd = await session.finish(wave(a.pcm));
      } finally {
        a.pcm.fill(0);
      }
      if (life.current!.signal.aborted) return;
      if (grant.mock) {
        setCommand("");
        setMsg(t.mockNotice);
      } else {
        setCommand(cmd);
        await applyCommand(cmd);
      }
    } catch {
      setMsg(t.micGuide);
    } finally {
      session?.close();
      setBusy(false);
    }
  }
  if (!review || !profile)
    return (
      <div className="panel">
        <h1>{t.review}</h1>
        <Link className="button ink" href="/app/checkin">
          {t.start}
        </Link>
      </div>
    );
  return (
    <div className="stack">
      <h1>{t.review}</h1>
      {!data && <p className="alert">{t.invalid}</p>}
      {data && (
        <section className="panel accent">
          <h2>{t.summary}</h2>
          <p>{data.ui_summary}</p>
          <div className="chips">
            {[...data.symptoms, ...data.medications, ...data.red_flags].map(
              (s, i) => (
                <span className="chip" key={i}>
                  {s}
                </span>
              ),
            )}
            <span className={"chip " + (uncertain ? "AMBER" : "")}>
              {data.duration_days ?? "?"} {t.days}
            </span>
            <span className="chip">
              {t.severity} · {data.severity}
            </span>
          </div>
        </section>
      )}
      {uncertain && (
        <div className="panel form-line">
          <label className="field">
            {clarifyDuration ? t.followup : t.severity}
            <input
              type="number"
              min={0}
              max={clarifyDuration ? 36500 : 10}
              defaultValue={
                clarifyDuration ? (data?.duration_days ?? "") : severity
              }
              onChange={(e) => {
                if (!clarifyDuration) {
                  setSeverity(e.target.value);
                  return;
                }
                if (e.target.value !== "" && e.target.validity.valid)
                  setOnset(
                    indianDay(
                      new Date(Date.now() - Number(e.target.value) * 86400000),
                    ),
                  );
              }}
            />
          </label>
          <button
            className="action outline"
            disabled={busy || !onset || severity === ""}
            onClick={() => void save()}
          >
            {t.saveChanges}
          </button>
        </div>
      )}
      {(editing || !data) && (
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {!data && (
            <label className="field">
              {t.transcript}
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
          )}
          <label className="field">
            {t.symptoms}
            <input
              maxLength={500}
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
            />
          </label>
          <label className="field">
            {t.onset}
            <input
              required
              type="date"
              max={indianDay()}
              value={onset}
              onChange={(e) => setOnset(e.target.value)}
            />
          </label>
          <label className="field">
            {t.severity}
            <input
              required
              type="number"
              min="0"
              max="10"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
            />
          </label>
          <label className="field">
            {t.medications}
            <input value={meds} onChange={(e) => setMeds(e.target.value)} />
          </label>
          <fieldset>
            <legend>{t.flags}</legend>
            {[
              ["chest pain", t.chestPain],
              ["blood in cough", t.blood],
            ].map(([v, label]) => (
              <label className="checkline" key={v}>
                <input
                  type="checkbox"
                  checked={flags.includes(v)}
                  onChange={(e) =>
                    setFlags(
                      e.target.checked
                        ? [...flags, v]
                        : flags.filter((f) => f !== v),
                    )
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
          <button className="action ink" disabled={busy}>
            {t.saveChanges}
          </button>
        </form>
      )}
      {data && !editing && (
        <div className="buttons">
          <button
            className="action ink"
            disabled={busy || uncertain}
            onClick={go}
          >
            <Check />
            {t.confirm}
          </button>
          <button className="action outline" onClick={() => setEditing(true)}>
            {t.edit}
          </button>
        </div>
      )}
      {data && (
        <details className="panel">
          <summary>{t.voiceEdit}</summary>
          <div className="stack">
            <p>{t.voiceHint}</p>
            {mock && <p className="small">{t.mockNotice}</p>}
            <button className="action outline" disabled={busy} onClick={listen}>
              <Mic size={20} />
              {busy ? t.waiting : t.voiceEdit}
            </button>
            <input
              aria-label={t.voiceEdit}
              value={command}
              placeholder="Change Monday to Friday"
              onChange={(e) => setCommand(e.target.value)}
            />
            <button
              className="action outline"
              disabled={busy || !command.trim()}
              onClick={() => void applyCommand(command)}
            >
              {t.next}
            </button>
          </div>
        </details>
      )}
      {msg && (
        <p className="alert" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}
