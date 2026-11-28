# System Architecture — Voice-First Personal Healthcare Companion

**Project:** Voice-First Personal Healthcare Companion (Scaler x Wispr Flow Hackathon)  
**Scope:** Public product website (`/`) + Mobile-first Progressive Web App (`/app/*`) + Dual-Stream FastAPI & PostgreSQL Backend  
**Clinical Positioning:** Early-warning personal wellness tracker and pre-visit preparation tool — strictly non-diagnostic.

---

## 1. High-Level System Overview

The system is organized as a monorepo with two deployable services and a single relational database:

1. **Web Client (`/web` — Next.js App Router + Tailwind CSS + PWA):** Serves both the public landing website (`/`) and the installable, offline-capable mobile PWA (`/app/*`). Captures 16 kHz mono 16-bit PCM audio in-browser via the Web Audio API, runs the client-side ambient noise gate, streams conversational speech to Wispr Flow, and renders the 14-day vocal-drift chart and Doctor-Ready Summary Card.
2. **Backend API (`/api` — FastAPI + Python 3.11+):** Mints short-lived Wispr Flow client tokens, runs LLM structured symptom extraction (Stream A), executes deterministic acoustic feature extraction via `librosa` and `praat-parselmouth` (Stream B), computes multimodal risk and personal baseline drift, and enforces zero raw-audio persistence.
3. **Database (PostgreSQL 16):** Stores user profiles, localized preferences, personal vocal baselines, and 14-day structured check-in histories (no raw audio blobs).

```text
+-------------------------------------------------------------------------+
|                  MOBILE BROWSER / PWA (Next.js + Tailwind)              |
|  [/] Landing Site   |   [/app] 4-Screen Mobile PWA (48px / 18px UI)     |
|                                                                         |
|  Web Audio API (16 kHz mono 16-bit PCM)                                 |
|   ├── Step 1: Client Noise Gate (3s RMS check, threshold > -40 dBFS)    |
|   ├── Step 2: Natural Speech (15-20s) ──> Forked to Stream A & B        |
|   ├── Step 3: Sustained "ahhh" (5s) + Optional Voluntary Cough          |
|   └── Offline Queue (Dexie / IndexedDB) + Charts (Recharts) + PDF/wa.me |
+---------------------------+--------------------------+------------------+
                            |                          |
      Short-lived JWT       | Stream A (Live Speech)   | Raw PCM Buffers +
      (/api/auth/           | WSS (REST fallback)      | Cleaned Transcript
       wispr-token)         v                          | (HTTPS POST)
                 +---------------------+               |
                 |  Wispr Flow API     |               |
                 |  (Canto-2 Engine)   |               |
                 |  - 100+ languages   |               |
                 |  - Quiet speech     |               |
                 |  - Auto-edits       |               |
                 |  - Med dictionary   |               |
                 +----------+----------+               |
                            | Cleaned Transcript       |
                            v                          v
+-------------------------------------------------------------------------+
|                    BACKEND API (FastAPI + Python 3.11+)                 |
|                                                                         |
|  +-------------------------------+   +-------------------------------+  |
|  | Stream A: Clinical Intake     |   | Stream B: Acoustic Engine     |  |
|  | - LLM Strict JSON Extraction  |   | - In-memory 16 kHz PCM only   |  |
|  | - Localized `ui_summary`      |   | - librosa + parselmouth       |  |
|  | - 1x Schema-Repair Retry      |   | - F0, jitter, shimmer, HNR    |  |
|  | - Confidence & Field Checks   |   | - MFCCs 1-13, post-speech SNR |  |
|  +---------------+---------------+   | - Max voiced segment (Step 2) |  |
|                  |                   +---------------+---------------+  |
|                  +-----------------+-----------------+                  |
|                                    v                                    |
|                  +-----------------------------------+                  |
|                  |  Multimodal Fusion & Safety Layer |                  |
|                  |  - Personal Baseline Drift (n>=3) |                  |
|                  |  - Risk Score & 2-of-3 Amber Rule |                  |
|                  |  - Low-SNR Fallback (< 12 dB)     |                  |
|                  |  - Mandatory Red-Flag Override    |                  |
|                  +-----------------+-----------------+                  |
|                                    |                                    |
|                  [IMMEDIATE IN-MEMORY AUDIO PURGE]                      |
+------------------------------------+------------------------------------+
                                     |
                                     v
                  +------------------------------------+
                  |          PostgreSQL 16             |
                  |  - users                           |
                  |  - user_baselines                  |
                  |  - checkins (JSONB + vectors)      |
                  +------------------------------------+
```

---

## 2. Monorepo Directory Structure

```text
voice-health-companion/
├── docker-compose.yml
├── architecture.md
├── docs/
│   └── SRS.md
├── web/                              # Next.js (App Router, TypeScript, Tailwind)
│   ├── src/
│   │   ├── app/
│   │   │   ├── page.tsx              # Public product landing page (/)
│   │   │   └── app/
│   │   │       ├── layout.tsx        # Mobile single-column shell + offline banner
│   │   │       ├── page.tsx          # Screen 1: Home & 14-day History
│   │   │       ├── checkin/page.tsx  # Screen 2: 30s Guided Check-In
│   │   │       ├── confirm/page.tsx  # Screen 3: Voice/Tap Review & Patch
│   │   │       └── guidance/page.tsx # Screen 4: Tier, Drift Chart & Doctor Card
│   │   ├── lib/
│   │   │   ├── audio/                # Web Audio API 16 kHz PCM capture & RMS meter
│   │   │   ├── wispr/                # WebSocket client + REST fallback
│   │   │   ├── offline/              # Dexie IndexedDB queue & reconnect sync
│   │   │   └── export/               # jsPDF Doctor Card & wa.me link builder
│   │   └── components/               # Accessible UI (48px targets, 18px base font)
│   └── public/
│       └── manifest.json             # PWA manifest & service worker config
└── api/                              # FastAPI (Python 3.11+)
    ├── app/
    │   ├── main.py                   # FastAPI entrypoint & CORS
    │   ├── config.py                 # Env vars & mock/stub toggles
    │   ├── routers/
    │   │   ├── auth.py               # POST /api/auth/wispr-token
    │   │   ├── checkins.py           # POST /api/checkins/analyze, PATCH /api/checkins/{id}
    │   │   └── users.py              # GET /api/users/{id}/history, DELETE /api/users/{id}/data
    │   ├── services/
    │   │   ├── wispr_service.py      # Client token minting & custom dictionary config
    │   │   ├── llm_service.py        # Strict JSON extraction, retry, & localized ui_summary
    │   │   ├── acoustic_service.py   # librosa + parselmouth extraction & SNR/voiced checks
    │   │   └── fusion_service.py     # Deterministic scoring, baseline z-scores, overrides
    │   ├── models/                   # SQLAlchemy ORM & Pydantic v2 schemas
    │   └── db/
    │       ├── migrations/           # Alembic migrations
    │       └── seed.py               # 14-day demo user seed script (3 baseline + 11 drift)
    └── tests/
        ├── test_fusion.py            # Scoring math, std floor, 2-of-3 Amber, overrides
        ├── test_acoustic.py          # Synthetic WAV feature extraction & SNR tests
        └── test_privacy.py           # Verifies zero raw audio written to disk/DB
```

---

## 3. Dual-Stream Audio & Data Pipeline

### Step-by-Step Request Lifecycle

1. **Step 1 — Ambient Noise Gate (Client-Side, 3s):**
   - Web Audio API samples 16 kHz mono 16-bit PCM for 3 seconds and calculates ambient RMS in dBFS.
   - If $\text{RMS} > -40\text{ dBFS}$, the UI pauses acoustic capture with an Amber prompt (*"Noise is high—move away from fans or traffic for 15s"*) and a Retry button.
   - The noise floor RMS is retained in client state to compute post-speech SNR after Step 2.

2. **Step 2 — Natural Symptom Check-In (15–20s, Dual-Forked):**
   - Browser requests a short-lived Wispr client token via `POST /api/auth/wispr-token`.
   - Raw 16 kHz PCM chunks are simultaneously buffered in browser RAM (for Stream B) and streamed to the **Wispr Flow WebSocket API** (with automatic fallback to the **Wispr Flow REST API**).
   - Wispr Flow (Canto-2) runs with auto-edits, filler removal, quiet-speech capture, auto-language detection, and the custom Indian medical dictionary (`Dolo-650`, `Asthalin`, `Deriphyllin`, `Azithral`, `khansi`, `balgam`, `saans phoolna`).
   - Upon completion, post-speech SNR is computed against Step 1's ambient noise floor.

3. **Step 3 — Acoustic Biomarker Capture (10s):**
   - User holds a sustained vowel (`"ahhh"`) for 5 seconds while viewing a live waveform and countdown. Client validates voiced duration ($\ge 3\text{s}$) and absence of clipping (`|sample| >= 0.99`).
   - If respiratory symptoms are detected in the cleaned transcript, the app prompts for one short voluntary cough and checks for an energy peak (offering one retry or *"Skip cough"*).

4. **Step 4 — Analysis, Review & Field Patching:**
   - Client submits the cleaned Wispr transcript, ambient noise floor, and ephemeral raw PCM buffers (Step 2 speech + Step 3 vowel/cough) to `POST /api/checkins/analyze`.
   - **Stream A (LLM Structuring):** Extracts strict English JSON:
     ```json
     {
       "symptoms": ["dry cough", "night breathlessness"],
       "onset_date": "2026-11-23",
       "duration_days": 4,
       "severity": 6,
       "medications": ["Dolo-650"],
       "red_flags": [],
       "confidence": 0.91,
       "ui_summary": "..."
     }
     ```
     `ui_summary` is generated in the user's selected UI language (and read aloud if TTS is enabled).
   - **User Confirmation:** Screen 3 displays structured chips (*"Does this look right?"*). Saying *"Confirm"* proceeds to Screen 4. Saying *"Change Monday to Friday"* calls `PATCH /api/checkins/{id}`, patching `onset_date`, recomputing `duration_days` from today's date, and recalculating `symptom`, `Risk`, and `tier` without re-running intake.

5. **Step 5 — Guidance & Doctor-Ready Summary Card:**
   - Screen 4 renders the Green/Amber/Red tier (always icon + text + color), the persistent non-diagnostic banner, the 14-day daily risk chart, and the one-tap Doctor-Ready Summary Card (`wa.me` share link + client-side `jsPDF` download).

---

## 4. Scoring Engine & Clinical Safety Logic

All scoring runs deterministically inside `api/app/services/fusion_service.py` so every build produces identical outputs.

### 4.1 Component Scores (Each Bounded to $[0, 1]$)

- **Symptom Score:**
  $$S_{\text{symptom}} = \min\!\left(1,\; 0.6 \cdot \frac{\text{severity}}{10} + 0.4 \cdot \frac{\min(\text{duration\_days},\, 7)}{7}\right)$$

- **Acoustic Score (Deterministic MVP Stub replacing HeAR):**
  Extracted from the sustained vowel via `praat-parselmouth` and `librosa` (`jitter` in $\%$, `shimmer` in $\%$, `HNR` in dB):
  $$S_{\text{acoustic}} = \frac{1}{3}\left(\text{clip}\!\left(\frac{\text{jitter}}{1.04},\, 0,\, 1\right) + \text{clip}\!\left(\frac{\text{shimmer}}{3.81},\, 0,\, 1\right) + \text{clip}\!\left(\frac{20 - \text{HNR}}{20},\, 0,\, 1\right)\right)$$

- **Personal Baseline Drift:**
  Computed across $f \in \{\text{F0}, \text{jitter}, \text{shimmer}, \text{HNR}\}$ against the user's stored baseline ($\mu_f, \sigma_f$) with a standard-deviation floor to prevent z-score explosion on small samples:
  $$\sigma_{f,\text{eff}} = \max(\sigma_f,\; 0.05 \cdot \mu_f)$$
  $$S_{\text{drift}} = \text{clip}\!\left(\frac{1}{4}\sum_{f} \frac{|x_f - \mu_f|}{\sigma_{f,\text{eff}}},\; 0,\, 1\right)$$

### 4.2 Multimodal Fusion, Modes & Overrides

1. **Standard Mode (Baseline Established, $n \ge 3$ and $\text{SNR} \ge 12\text{ dB}$):**
   $$\text{Risk} = 0.5 \cdot S_{\text{symptom}} + 0.3 \cdot S_{\text{acoustic}} + 0.2 \cdot S_{\text{drift}}$$
2. **Baseline-Building Mode (Check-ins 1–3 tagged healthy at onboarding):**
   - UI displays `"Building baseline (n/3)"`.
   - Sets $S_{\text{drift}} = 0$ and evaluates tier thresholds on $S_{\text{symptom}}$ alone.
3. **Low-SNR Fallback ($\text{SNR} < 12\text{ dB}$):**
   - Sets `acoustic_quality = "low"`, excludes $S_{\text{acoustic}}$ and $S_{\text{drift}}$ from `Risk`, and evaluates tier thresholds on $S_{\text{symptom}}$ alone.
4. **Tier Assignment:**
   - **Green:** $\text{Risk} < 0.35$ (*"Matches baseline. Check in tomorrow."*)
   - **Amber:** $0.35 \le \text{Risk} \le 0.65$ on **2 of the last 3 check-ins** (otherwise stays Green) (*"Sustained drift. Re-check in 24h."*)
   - **Red:** $\text{Risk} > 0.65$ (*"Elevated signal. Consult a doctor or get tested."*)
5. **Mandatory Red-Flag Override (Highest Priority):**
   - Forces **Red** regardless of numeric score if any of the following occur:
     - `blood in cough` in `red_flags`
     - `chest pain` in `red_flags`
     - Longest continuous voiced segment in Step 2 $< 2\text{s}$ (measured directly on raw audio via energy/VAD segmentation, indicating severe breathlessness).

---

## 5. Failure Modes & Graceful Degradation Matrix

| Failure Condition | Detection Trigger | System Behavior |
| :--- | :--- | :--- |
| **High Ambient Noise** | Step 1 RMS $> -40\text{ dBFS}$ | Pause acoustic capture; prompt user to move away from fans/traffic for 15s + Retry. |
| **Low Speech SNR** | Post-Step 2 $\text{SNR} < 12\text{ dB}$ | Keep Wispr symptom intake; set `acoustic_quality = "low"`; score on symptom only. |
| **Mic Permission Denied** | `NotAllowedError` from `getUserMedia` | Show visual browser-settings guide + manual text-input fallback. |
| **User Silence** | No voiced audio for $> 5\text{s}$ | Prompt *"Didn't catch that—tap mic to retry."* |
| **Short/Clipped Vowel** | Vowel $< 3\text{s}$ or peak amplitude $\ge 0.99$ | Prompt one 5-second retake. |
| **No Cough Detected** | Missing cough energy peak in Step 3 | Offer one retry or *"Skip cough"* button. |
| **Low LLM Confidence** | `confidence < 0.75` or `duration_days` is null | Highlight uncertain chip on Step 4 and ask one targeted voice/tap follow-up. |
| **Invalid LLM JSON** | Pydantic validation failure | Run 1 automatic schema-repair retry; if still invalid, open editable form pre-filled with cleaned Wispr transcript. |
| **Wispr WebSocket Drop** | WS close/error event | Seamless fallback to Wispr Flow REST API. |
| **Device Offline** | `navigator.onLine === false` or network timeout | Store check-in payload in IndexedDB (`Dexie`); display queued badge; auto-sync on reconnect. |

---

## 6. Database Schema (PostgreSQL 16)

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    ui_language VARCHAR(16) NOT NULL DEFAULT 'en',
    tts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    custom_dictionary_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_baselines (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    sample_count INT NOT NULL DEFAULT 0,
    f0_mean DOUBLE PRECISION,
    f0_std DOUBLE PRECISION,
    jitter_mean DOUBLE PRECISION,
    jitter_std DOUBLE PRECISION,
    shimmer_mean DOUBLE PRECISION,
    shimmer_std DOUBLE PRECISION,
    hnr_mean DOUBLE PRECISION,
    hnr_std DOUBLE PRECISION,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE checkins (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    is_healthy_onboarding BOOLEAN NOT NULL DEFAULT FALSE,
    transcript_clean TEXT NOT NULL,
    ui_summary TEXT NOT NULL,
    structured_json JSONB NOT NULL,
    acoustic_features_json JSONB,
    snr_db DOUBLE PRECISION,
    acoustic_quality VARCHAR(16) NOT NULL DEFAULT 'ok',
    symptom_score DOUBLE PRECISION NOT NULL,
    acoustic_score DOUBLE PRECISION,
    drift_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    risk_score DOUBLE PRECISION NOT NULL,
    tier VARCHAR(16) NOT NULL CHECK (tier IN ('GREEN', 'AMBER', 'RED')),
    red_flag_triggered BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX idx_checkins_user_created ON checkins (user_id, created_at DESC);
```

---

## 7. API Contract Summary

| Method & Endpoint | Purpose | Key Request / Response Fields |
| :--- | :--- | :--- |
| `POST /api/auth/wispr-token` | Mint short-lived client token for Wispr Flow WS/REST | **Res:** `{ token, expires_at, dictionary[] }` |
| `POST /api/checkins/analyze` | Run Stream A LLM + Stream B acoustics + fusion + purge audio | **Req:** `multipart/form-data` (`user_id`, `transcript_clean`, `noise_floor_dbfs`, `is_healthy_onboarding`, `speech_pcm`, `vowel_pcm`, optional `cough_pcm`) <br> **Res:** `{ checkin_id, structured_json, ui_summary, scores, tier, red_flag_triggered, baseline_progress }` |
| `PATCH /api/checkins/{id}` | Apply Step 4 voice/tap edit without re-running intake | **Req:** `{ onset_date?, severity?, symptoms?, medications? }` <br> **Res:** Updated `structured_json`, recomputed `duration_days`, `risk_score`, `tier` |
| `GET /api/users/{id}/history?days=14` | Fetch 14-day timeline & Doctor-Ready Card payload | **Res:** `{ baseline_status, checkins[], doctor_card }` |
| `DELETE /api/users/{id}/data` | DPDP Act right-to-erasure deletion | **Res:** `{ deleted: true }` |

---

## 8. Privacy, Security & Compliance (India DPDP Act, 2023)

- **Zero Raw Audio Persistence:** Uploaded PCM/WAV payloads are read strictly into `io.BytesIO` memory buffers inside `POST /api/checkins/analyze`, processed synchronously by `librosa`/`parselmouth`, and explicitly cleared in a `finally` block before returning the HTTP response. No raw audio is ever written to disk, logs, object storage, or PostgreSQL.
- **Secret Isolation:** `WISPR_API_KEY` and `LLM_API_KEY` live exclusively on the FastAPI server; the browser only receives short-lived scoped tokens.
- **User Control:** Explicit consent prompt during onboarding, transparent non-diagnostic framing on every guidance view and exported summary, and one-tap account/data erasure via `DELETE /api/users/{id}/data`.

---

## 9. Deployment & Local Development Topology

- **Local Development (`docker compose up`):**
  - `db`: PostgreSQL 16 with automatic Alembic migration + `seed.py` (creates 1 demo user with 14 days of history: 3 healthy baseline check-ins + 11 days showing realistic respiratory drift).
  - `api`: FastAPI + Uvicorn on port `8000` (includes `MOCK_EXTERNAL_APIS=true` mode when `WISPR_API_KEY` or `LLM_API_KEY` are unset so the full app is demoable offline/locally).
  - `web`: Next.js dev server on port `3000`.
- **Hackathon Demo Deployment (HTTPS Required):**
  - Mobile browsers block `navigator.mediaDevices.getUserMedia()` on non-HTTPS origins.
  - Deploy `/web` to **Vercel** (automatic HTTPS) and `/api` + PostgreSQL to **Render** or **Railway** (HTTPS) early so real Android/iOS phone testing works seamlessly before judging.