"use client";
import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { showDate, type Day } from "@/lib/api";
import { useApp } from "./Companion";

export default function RiskChart({
  days,
  showDrift = false,
}: {
  days: Day[];
  showDrift?: boolean;
}) {
  const { t, lang } = useApp();
  const [metric, setMetric] = useState<"risk" | "drift">("risk");
  const driftLabel = {
    en: "Voice change from baseline",
    hi: "आधार की तुलना में आवाज़ का बदलाव",
    kn: "ಮೂಲ ಧ್ವನಿಯಿಂದ ಬದಲಾವಣೆ",
    ta: "அடிப்படைக் குரலிலிருந்து மாற்றம்",
    te: "సాధారణ స్వరం నుండి మార్పు",
    mr: "नेहमीच्या आवाजातील बदल",
    bn: "স্বাভাবিক কণ্ঠস্বরের তুলনায় পরিবর্তন",
  }[lang];
  const title = metric === "risk" ? t.chart : driftLabel;
  return (
    <section className="panel">
      <h2>{title}</h2>
      {showDrift && (
        <select
          aria-label={t.history}
          value={metric}
          onChange={(e) =>
            setMetric(e.target.value === "drift" ? "drift" : "risk")
          }
        >
          <option value="risk">{t.risk}</option>
          <option value="drift">{driftLabel}</option>
        </select>
      )}
      <div className="chartbox" role="img" aria-label={title}>
        <ResponsiveContainer width="100%" height={200} minWidth={0}>
          <AreaChart
            data={days}
            margin={{ left: 0, right: 8, top: 15, bottom: 6 }}
          >
            <CartesianGrid vertical={false} strokeDasharray="3 5" />
            <XAxis
              dataKey="date"
              tickFormatter={(v) => showDate(v, lang)}
              minTickGap={30}
              tick={{ fontSize: 13 }}
            />
            <YAxis
              domain={[0, 1]}
              ticks={[0, 0.35, 0.65, 1]}
              width={35}
              tick={{ fontSize: 13 }}
            />
            <Tooltip
              labelFormatter={(v) => showDate(String(v), lang)}
              formatter={(v) => [
                Number(v).toFixed(2),
                metric === "risk" ? t.risk : driftLabel,
              ]}
            />
            <Area
              type="linear"
              dataKey={metric}
              stroke="#63407d"
              fill="#dfcbed"
              strokeWidth={3}
              dot={{ r: 3, fill: "#63407d" }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <details>
        <summary>{metric === "risk" ? t.risk : driftLabel}</summary>
        {days.map((d) => (
          <div className="record-row" key={d.date}>
            <span>{showDate(d.date, lang)}</span>
            <b>{d[metric]?.toFixed(2) ?? "—"}</b>
          </div>
        ))}
      </details>
    </section>
  );
}
