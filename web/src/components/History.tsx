"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  CircleCheck,
  TriangleAlert as DiamondAlert,
  OctagonAlert,
  ShieldCheck,
} from "lucide-react";
import { api, DEMO, type History, type Tier } from "@/lib/api";
import { useApp } from "./Companion";
export function useHistory() {
  const { demo, profile, t } = useApp();
  const id = profile?.id || (demo ? DEMO : "");
  const [value, setValue] = useState<History | null>(null),
    [error, setError] = useState(""),
    [revision, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setValue(null);
    setError("");
    if (id)
      api<History>("/api/users/" + id + "/history?days=14", profile?.token, {
        signal: controller.signal,
      })
        .then(setValue)
        .catch(() => {
          if (!controller.signal.aborted) setError(t.reportError);
        });
    return () => controller.abort();
  }, [id, profile?.token, revision, t.reportError]);
  return { value, error, reload: () => reload((v) => v + 1) };
}
export function TierBadge({ tier }: { tier: Tier }) {
  const { t } = useApp();
  const Icon =
    tier === "GREEN"
      ? CircleCheck
      : tier === "AMBER"
        ? DiamondAlert
        : OctagonAlert;
  return (
    <span className={"tier " + tier}>
      <Icon size={19} />
      {tier === "GREEN" ? t.green : tier === "AMBER" ? t.amber : t.red}
    </span>
  );
}
export function Notice() {
  const { t, lang } = useApp();
  return (
    <aside className="notice">
      <ShieldCheck size={20} />
      <span>
        {t.notice}
        {lang !== "en" && (
          <small className="block">
            Early-warning tracker only—not a medical diagnosis.
          </small>
        )}
      </span>
    </aside>
  );
}
export const Chart = dynamic(() => import("./RiskChart"), { ssr: false });
