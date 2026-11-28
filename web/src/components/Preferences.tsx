"use client";
import { useState } from "react";
import { api, terms } from "@/lib/api";
import { languages, type Language } from "@/lib/languages";
import { useApp } from "./Companion";
export default function Preferences({ onDone }: { onDone?: () => void }) {
  const {
    t,
    profile,
    lang,
    setLang,
    demo,
    saveProfile,
    healthy,
    setHealthy,
    probe,
  } = useApp();
  const [tts, setTts] = useState(profile?.tts ?? true),
    [dict, setDict] = useState(profile?.dictionary || terms),
    [term, setTerm] = useState(""),
    [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !(await probe())) return;
    setBusy(true);
    setError("");
    try {
      const prefs = {
        ui_language: lang,
        tts_enabled: tts,
        custom_dictionary_json: dict,
      };
      let identity: { id: string; token: string };
      if (profile) {
        await api("/api/users/" + profile.id + "/preferences", profile.token, {
          method: "PATCH",
          body: JSON.stringify(prefs),
        });
        identity = profile;
      } else {
        identity = await api<{ id: string; token: string }>(
          "/api/users?demo=" + demo,
          "",
          { method: "POST", body: JSON.stringify({ ...prefs, consent }) },
        );
      }
      saveProfile({
        ...identity,
        lang,
        tts,
        dictionary: dict,
        demo,
      });
      onDone?.();
    } catch {
      setError(t.reportError);
    } finally {
      setBusy(false);
    }
  }
  async function erase() {
    if (!profile || !(await probe())) return;
    setBusy(true);
    try {
      await api("/api/users/" + profile.id + "/data", profile.token, {
        method: "DELETE",
      });
      saveProfile(null);
      setHealthy(false);
    } catch {
      setError(t.reportError);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="panel" onSubmit={save}>
      <h2>{profile ? t.preferences : t.setup}</h2>
      <label className="field">
        {t.language}
        <select
          value={lang}
          onChange={(e) => setLang(e.target.value as Language)}
        >
          {languages.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
      <label className="checkline">
        <input
          type="checkbox"
          checked={tts}
          onChange={(e) => setTts(e.target.checked)}
        />
        {t.tts}
      </label>
      <label className="checkline">
        <input
          type="checkbox"
          checked={healthy}
          onChange={(e) => setHealthy(e.target.checked)}
        />
        {t.healthy}
      </label>
      <details>
        <summary>{t.dictionary}</summary>
        <div className="stack">
          <div className="chips">
            {dict.map((s) => (
              <span className="chip" key={s}>
                {s}
              </span>
            ))}
          </div>
          <label className="field">
            {t.dictionaryHint}
            <input
              maxLength={100}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="action outline"
            disabled={!term.trim() || dict.length >= 60}
            onClick={() => {
              setDict([...new Set([...dict, term.trim()])]);
              setTerm("");
            }}
          >
            {t.add}
          </button>
        </div>
      </details>
      {!profile && (
        <label className="checkline">
          <input
            required
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          {t.consent}
        </label>
      )}
      <button className="action ink" disabled={busy || (!profile && !consent)}>
        {t.save}
      </button>
      {profile && (
        <details>
          <summary>{t.erase}</summary>
          <p>{t.eraseDetail}</p>
          <button
            type="button"
            className="action outline"
            onClick={erase}
            disabled={busy}
          >
            {t.erase}
          </button>
        </details>
      )}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
