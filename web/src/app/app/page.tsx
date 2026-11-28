"use client";
import Link from "next/link";
import { Mic, History as HistoryIcon } from "lucide-react";
import { useApp } from "@/components/Companion";
import Preferences from "@/components/Preferences";
import { Chart, TierBadge, useHistory, Notice } from "@/components/History";
import { showDate } from "@/lib/api";
export default function Home() {
  const { t, demo, toggleDemo, profile, lang } = useApp(),
    { value, error, reload } = useHistory();
  const last = value?.doctor_card;
  return (
    <div className="stack">
      <div className="buttons" style={{ justifyContent: "space-between" }}>
        <h1>{t.home}</h1>
        <button className="action outline" onClick={() => toggleDemo(!demo)}>
          {demo ? t.exitDemo : t.demo}
        </button>
      </div>
      {demo && (
        <p className="status">
          <HistoryIcon size={19} />
          {t.demoNotice}
        </p>
      )}
      {!profile && !demo && <Preferences />}
      {(profile || demo) && (
        <>
          <section className="panel accent">
            <h2>{t.checkin}</h2>
            <p>
              {value?.baseline_status === 3
                ? t.complete
                : t.building + " (" + (value?.baseline_status ?? 0) + "/3)"}
            </p>
            <Link className="button ink" href="/app/checkin">
              <Mic size={20} />
              {t.start}
            </Link>
          </section>
          {error && (
            <button className="action outline" onClick={reload}>
              {error} {t.retry}
            </button>
          )}
          {last && (
            <>
              <Notice />
              <section className="panel">
                <div className="record-row" style={{ border: 0 }}>
                  <h2>{t.guidance}</h2>
                  <TierBadge tier={last.tier} />
                </div>
                <p>{last.ui_summary}</p>
                <Link className="button outline" href="/app/guidance">
                  {t.doctorCard}
                </Link>
              </section>
              <Chart days={value!.daily} showDrift />
            </>
          )}
          <section className="panel">
            <h2>{t.history}</h2>
            {value ? (
              value.checkins.length ? (
                [...value.checkins].reverse().map((r) => (
                  <Link
                    className="record-row"
                    href={"/app/guidance?id=" + r.checkin_id}
                    key={r.checkin_id}
                  >
                    <span>{showDate(r.created_at, lang)}</span>
                    <TierBadge tier={r.tier} />
                    <span>{r.risk_score.toFixed(2)}</span>
                  </Link>
                ))
              ) : (
                <p>{t.historyEmpty}</p>
              )
            ) : (
              !error && <p role="status">{t.checking}</p>
            )}
          </section>
        </>
      )}
      {profile && (
        <details>
          <summary>{t.preferences}</summary>
          <Preferences />
        </details>
      )}
    </div>
  );
}
