"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Download, Send, Volume2 } from "lucide-react";
import { speak, useApp } from "@/components/Companion";
import { Chart, Notice, TierBadge, useHistory } from "@/components/History";
import { downloadPDF, whatsApp } from "@/lib/export/card";
import { showDate } from "@/lib/api";
export default function Guidance() {
  const { t, lang, profile, demo } = useApp(),
    { value, error, reload } = useHistory();
  const [id, setId] = useState(""),
    [exportError, setExportError] = useState(false);
  useEffect(() => {
    setId(new URLSearchParams(location.search).get("id") || "");
  }, []);
  const entry = id
    ? value?.checkins.find((r) => r.checkin_id === id)
    : value?.doctor_card;
  useEffect(() => {
    if (entry && profile) speak(entry.ui_summary, lang, profile.tts);
  }, [entry, lang, profile]);
  if (!entry)
    return (
      <div className="stack">
        <Notice />
        <h1>{t.guidance}</h1>
        <p>
          {error || (!value && (profile || demo) ? t.checking : t.historyEmpty)}
        </p>
        {error && (
          <button className="action outline" onClick={reload}>
            {t.retry}
          </button>
        )}
        <Link className="button ink" href="/app">
          {t.home}
        </Link>
      </div>
    );
  const d = entry.structured_json,
    advice =
      entry.tier === "RED"
        ? t.redAdvice
        : entry.tier === "AMBER"
          ? t.amberAdvice
          : entry.retake_speech ? t.unclearSpeech : t.greenAdvice;
  const reasonText = {
    "chest pain": t.chestPain,
    "blood in cough": t.blood,
    short_speech: t.shortSpeech,
    high_risk_score: t.highRiskScore,
  };
  const reasons = (entry.red_reasons ?? []).map((reason) => reasonText[reason]);
  return (
    <div className="stack">
      <Notice />
      <h1>{t.guidance}</h1>
      {demo && <p className="status">{t.demoNotice}</p>}
      <section className="panel accent">
        <TierBadge tier={entry.tier} />
        <h2>{advice}</h2>
        {entry.tier === "RED" && reasons.length > 0 && (
          <div>
            <strong>{t.whyRed}</strong>
            <ul>{reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
          </div>
        )}
        <p>{entry.ui_summary}</p>
        {entry.acoustic_quality === "low" && (
          <p>
            {entry.snr_db !== null && entry.snr_db < 12
              ? t.lowSnr
              : t.symptomOnly}
          </p>
        )}
        {entry.baseline_building && (
          <p>
            {t.building} ({entry.baseline_progress}/3)
          </p>
        )}
        {entry.retake_speech && (
          <div>
            {entry.tier !== "GREEN" && <p>{t.unclearSpeech}</p>}
            <Link className="button outline" href="/app/checkin">{t.recordAgain}</Link>
          </div>
        )}
        <button
          className="action outline"
          onClick={() => speak([entry.ui_summary, advice, ...reasons].join(" "), lang, true)}
        >
          <Volume2 size={20} />
          {t.listen}
        </button>
      </section>
      <Chart days={value!.daily} />
      <section className="panel">
        <h2>{t.doctorCard}</h2>
        <dl className="card-dl">
          {[
            [t.date, showDate(entry.created_at, lang)],
            [t.symptoms, d.symptoms.join(", ") || t.none],
            [t.duration, String(d.duration_days ?? t.unavailable)],
            [t.medications, d.medications.join(", ") || t.none],
            [t.flags, d.red_flags.join(", ") || t.none],
          ].map(([label, val]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{val}</dd>
            </div>
          ))}
        </dl>
        <TierBadge tier={entry.tier} />
        <a
          className="button ink"
          target="_blank"
          rel="noreferrer"
          href={whatsApp(entry, value!.daily, lang)}
        >
          <Send size={19} />
          {t.whatsapp}
        </a>
        <button
          className="action outline"
          onClick={() =>
            downloadPDF(entry, value!.daily, lang).catch(() =>
              setExportError(true),
            )
          }
        >
          <Download size={19} />
          {t.pdf}
        </button>
        {exportError && <p role="alert">{t.reportError}</p>}
      </section>
      <Link className="button outline" href="/app">
        {t.history}
      </Link>
    </div>
  );
}
