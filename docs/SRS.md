# Software Requirements Specification (SRS)
## Voice-First Personal Healthcare Companion Using Vocal Biomarkers

**Version:** 1.0 (Hackathon MVP Specification)  
**Track:** Scaler x Wispr Flow "India Runs on Voice" Hackathon (Healthcare Track)  
**Deliverables:** Public Product Website (`/`) + Mobile-First Progressive Web App (`/app/*`) + FastAPI & PostgreSQL Backend (`/api`)

---

## 1. Introduction

### 1.1 Purpose
This Software Requirements Specification (SRS) defines the functional, non-functional, interface, safety, and data requirements for the **Voice-First Personal Healthcare Companion**. It is designed to be specific enough that any engineering team or AI coding agent implementing it produces a consistent, reproducible MVP.

### 1.2 Product Scope
The platform bridges the everyday care gap between clinic visits in India by turning a 30-second regional-language voice check-in on any standard Android or iOS smartphone into two synchronized streams:
- **Stream A (Linguistic Symptom Intake):** Powered by the Wispr Flow Voice Interface API (Canto-2) and an LLM structuring layer to convert natural, code-mixed speech into a clean personal health timeline and localized summary.
- **Stream B (Acoustic Biomarker Engine):** Deterministic audio signal processing (`librosa` and `praat-parselmouth`) extracting vocal stability and airway clarity features from untouched raw audio to track physiological drift against the user's personal healthy baseline.

### 1.3 Clinical Positioning & Boundaries
- The product is strictly a **personal early-warning wellness tracker and pre-visit preparation tool**—analogous to a thermometer or pulse oximeter, not a diagnostic laboratory test.
- The system **must never** output a medical diagnosis (e.g., tuberculosis, COPD, asthma) or claim clinical certainty.
- Every guidance screen and exported summary must display a persistent non-diagnostic notice: *"Early-warning tracker only—not a medical diagnosis."*

---

## 2. Overall Description

### 2.1 User Personas & Target Environment
| Persona | Description | Primary Needs |
| :--- | :--- | :--- |
| **Chronic-Care & Everyday Patients** | Indian smartphone users (ages 20–75) managing asthma, COPD, lingering coughs, or post-infection recovery at home. | Effortless check-ins in native/code-mixed speech without typing English forms; early alerts when symptoms drift; clear summaries for brief clinic visits. |
| **Family Caregivers** | Adults monitoring aging parents or elderly relatives in urban and semi-urban Indian households. | Simple guided prompts, large tap targets, optional voice read-aloud (TTS), and one-tap WhatsApp/PDF sharing for doctors. |
| **Hackathon Judges / Evaluators** | Technical and product reviewers testing the web landing page and mobile PWA live. | Immediate visual demonstration via a pre-seeded 14-day demo user, deterministic scoring behavior, and testable failure fallbacks. |

### 2.2 Languages, Accents & Speech Context
- **Supported UI Languages:** English, Hindi, Kannada, Tamil, Telugu, Marathi, and Bengali.
- **Supported Voice Input:** All UI languages plus natural code-mixed speech (Hinglish, Kanglish, Tanglish) across regional Indian accents, including soft, breathless, or elderly voices.
- **Audio Hardware:** Standard budget Android and iOS smartphone microphones with zero external medical accessories.

### 2.3 Operating Constraints
- Browser microphone access (`getUserMedia`) requires HTTPS in production/mobile testing environments (`localhost` permitted for local development).
- Raw audio must never be written to disk, object storage, or database columns; all raw PCM processing must occur ephemerally in memory.

---

## 3. Functional Requirements (FR)

### 3.1 Public Product Website (`/`)
- **FR-01 (Landing Page):** Provide a responsive desktop and mobile website at `/` explaining the everyday care gap, the dual-stream architecture (Wispr Flow + Acoustic Engine), the non-diagnostic positioning, and India DPDP-aligned zero-audio-retention privacy.
- **FR-02 (App & Demo Launch):** Include prominent CTAs to launch the mobile PWA (`/app`) and a one-click **"Try 14-Day Demo"** entry that loads the pre-seeded demo profile immediately.

### 3.2 Onboarding & User Preferences
- **FR-03 (Language & Accessibility Setup):** During onboarding, allow users to select their preferred UI language and toggle optional Text-to-Speech (TTS) prompts (spoken in the selected UI language).
- **FR-04 (Baseline Health Tagging):** Onboarding must ask *"Are you feeling well today?"* to identify healthy check-ins used to build the user's personal vocal baseline.
- **FR-05 (Personal Dictionary):** Allow users to view and add regular medication names or local symptom terms to their custom Wispr Flow dictionary, pre-populated with: `Dolo-650`, `Asthalin`, `Deriphyllin`, `Azithral`, `khansi`, `balgam`, and `saans phoolna`.

### 3.3 Step-by-Step 30-Second Guided Check-In (`/app/checkin`)
- **FR-06 (Audio Format):** Capture browser audio via the Web Audio API at $16\text{ kHz}$ mono, 16-bit PCM WAV. Fork raw audio into Stream A (Wispr Flow) and Stream B (in-memory buffer for acoustic analysis).
- **FR-07 (Step 1 — Ambient Noise Gate):** Sample 3 seconds of room audio prior to speech and compute ambient RMS in dBFS.
  - If $\text{RMS} \le -40\text{ dBFS}$: Display a Green indicator (*"Quiet enough—let's begin"*).
  - If $\text{RMS} > -40\text{ dBFS}$: Pause acoustic capture, display an Amber alert (*"Noise is high—move away from fans or traffic for 15s"*), and provide a **Retry** button.
- **FR-08 (Step 2 — Multilingual Symptom Check-In):** Prompt the user (text + optional TTS) to speak naturally for 15–20 seconds about how they feel, symptom duration, and medications taken.
  - Stream PCM audio to the **Wispr Flow WebSocket API** using a short-lived client token minted by the backend, with automatic fallback to the **Wispr Flow REST API**.
  - Enable Canto-2 auto-edits, filler removal, quiet-speech capture, auto-language detection, and the custom Indian medical dictionary.
  - Never reset on mid-sentence language switches and never instruct breathless users to speak louder.
  - Display the live cleaned Wispr Flow transcript alongside parsed symptom chips, and compute post-speech SNR against Step 1's ambient noise floor.
- **FR-09 (Step 3 — Acoustic Biomarker Capture):** Prompt the user to hold a sustained vowel (`"ahhh"`) steadily for 5 seconds with a live waveform and countdown.
  - Validate that the voiced vowel segment is $\ge 3\text{ s}$ and free of microphone clipping ($\vert x \vert \ge 0.99$). If invalid, prompt one 5-second retake.
  - If respiratory symptoms were logged in Step 2, prompt for one short voluntary cough and verify an energy peak; if no peak is detected, offer one retry or a **"Skip cough"** button.

### 3.4 Structuring, Confirmation & Patching (`/app/confirm`)
- **FR-10 (Stream A LLM Structuring):** Send the cleaned Wispr Flow transcript to the LLM to return strict English JSON:
  ```json
  {
    "symptoms": ["dry cough", "night breathlessness"],
    "onset_date": "2026-11-23",
    "duration_days": 4,
    "severity": 6,
    "medications": ["Dolo-650"],
    "red_flags": [],
    "confidence": 0.91,
    "ui_summary": "Localized summary in the user's selected UI language"
  }
  ```
- **FR-11 (Low-Confidence Clarification):** If `confidence` $< 0.75$ or `duration_days` is `null`, highlight the uncertain chip and ask one targeted follow-up question (e.g., *"How many days have you had this cough?"*) answerable by voice or tap.
- **FR-12 (Step 4 — Voice Confirmation & Targeted Patching):** Display parsed symptom chips and ask *"Does this look right?"*.
  - Saying or tapping **"Confirm"** proceeds to guidance.
  - Issuing an edit (e.g., *"Change Monday to Friday"*) must call `PATCH /api/checkins/{id}` to update `onset_date`, recompute `duration_days` from today's date, and recalculate scores/tiers **without** re-running full symptom intake.

### 3.5 Acoustic Feature Extraction, Fusion & Safety Logic
- **FR-13 (Stream B Deterministic Feature Extraction):** From the untouched raw $16\text{ kHz}$ PCM buffers, extract fundamental frequency ($F_0$), `jitter` ($\%$), `shimmer` ($\%$), Harmonic-to-Noise Ratio ($\text{HNR}$ in dB), and $\text{MFCCs } 1\text{--}13$ using `librosa` and `praat-parselmouth`. Also measure the longest continuous voiced segment in Step 2 speech.
- **FR-14 (Exact Component Formulas):** Compute all three sub-scores bounded to $[0, 1]$:
  - **Symptom Score:**
    $$S_{\text{symptom}} = \min\!\left(1,\; 0.6 \cdot \frac{\text{severity}}{10} + 0.4 \cdot \frac{\min(\text{duration\_days},\, 7)}{7}\right)$$
  - **Acoustic Score (MVP deterministic formula replacing HeAR):**
    $$S_{\text{acoustic}} = \frac{1}{3}\left(\text{clip}\!\left(\frac{\text{jitter}}{1.04},\, 0,\, 1\right) + \text{clip}\!\left(\frac{\text{shimmer}}{3.81},\, 0,\, 1\right) + \text{clip}\!\left(\frac{20 - \text{HNR}}{20},\, 0,\, 1\right)\right)$$
  - **Personal Baseline Drift:** Across $f \in \{F_0, \text{jitter}, \text{shimmer}, \text{HNR}\}$ with standard-deviation floor $\sigma_{f,\text{eff}} = \max(\sigma_f,\, 0.05 \cdot \mu_f)$:
    $$S_{\text{drift}} = \text{clip}\!\left(\frac{1}{4}\sum_{f}\frac{\vert x_f - \mu_f \vert}{\sigma_{f,\text{eff}}},\; 0,\, 1\right)$$
- **FR-15 (Multimodal Fusion & Tier Assignment):**
  - **Standard Mode ($n \ge 3$ baseline check-ins and $\text{SNR} \ge 12\text{ dB}$):**
    $$\text{Risk} = 0.5 \cdot S_{\text{symptom}} + 0.3 \cdot S_{\text{acoustic}} + 0.2 \cdot S_{\text{drift}}$$
  - **Baseline-Building Phase (Check-ins 1–3 tagged healthy):** Display `"Building baseline (n/3)"`, set $S_{\text{drift}} = 0$, and apply the tier thresholds to $S_{\text{symptom}}$ alone.
  - **Low-SNR Fallback ($\text{SNR} < 12\text{ dB}$):** Set `acoustic_quality = "low"`, exclude $S_{\text{acoustic}}$ and $S_{\text{drift}}$ from $\text{Risk}$, and apply the tier thresholds to $S_{\text{symptom}}$ alone.
  - **Tier Thresholds:**
    - **Green ($\text{Risk} < 0.35$):** *"Matches baseline. Check in tomorrow."*
    - **Amber ($0.35 \le \text{Risk} \le 0.65$ on 2 of the last 3 check-ins; otherwise Green):** *"Sustained drift. Re-check in 24h."*
    - **Red ($\text{Risk} > 0.65$):** *"Elevated signal. Consult a doctor or get tested."*
- **FR-16 (Mandatory Red-Flag Override):** Force **Red** regardless of numeric score if any of the following are detected:
  - `blood in cough` in `red_flags`
  - `chest pain` in `red_flags`
  - Longest continuous voiced segment in Step 2 $< 2\text{ s}$

### 3.6 Guidance, History & Doctor-Ready Summary Card (`/app/guidance`, `/app`)
- **FR-17 (Guidance Screen):** Display the Green/Amber/Red tier using color, icon, and text label together (never color alone), the localized `ui_summary`, the persistent non-diagnostic banner, and a 14-day chart plotting **daily risk score vs. date**.
- **FR-18 (Doctor-Ready Summary Card):** Generate a structured summary card containing: date, symptoms, duration, medications, guidance tier, and the 14-day daily risk chart. Support one-tap sharing via a `wa.me` WhatsApp deep link and client-side PDF export.
- **FR-19 (Seeded Demo Data & Mock Mode):** Provide a database seed script that populates 1 demo user with 14 days of history (3 healthy baseline check-ins followed by 11 days showing realistic vocal/symptom drift) so charts and Doctor Cards render immediately on load. Support a local mock toggle when `WISPR_API_KEY` or `LLM_API_KEY` is absent.

### 3.7 Failure Handling & Offline Recovery
- **FR-20 (Microphone Denied):** On `NotAllowedError`, display a visual browser-settings permission guide and a manual text-input fallback.
- **FR-21 (Silence Detection):** If no voiced speech is detected for $> 5\text{ s}$ in Step 2, prompt *"Didn't catch that—tap mic to retry."*
- **FR-22 (Network & API Resilience):**
  - Wispr WebSocket disconnect $\rightarrow$ automatic fallback to Wispr Flow REST API.
  - Device offline $\rightarrow$ queue check-in payload in IndexedDB (`Dexie`) and sync automatically on reconnect.
  - Invalid LLM JSON $\rightarrow$ perform 1 automatic schema-repair retry; if still invalid, render an editable form pre-filled with the cleaned Wispr transcript.

---

## 4. Non-Functional Requirements (NFR)

### 4.1 Usability & Accessibility
- **NFR-01:** All `/app/*` screens must use a single-column mobile-first layout optimized for $360\text{ px}$–$430\text{ px}$ viewports.
- **NFR-02:** Minimum interactive tap target size of $48\text{ px} \times 48\text{ px}$; minimum base body font size of $18\text{ px}$; large centered microphone button on the check-in screen.
- **NFR-03:** WCAG 2.1 AA color contrast across all screens; status tiers must always combine color, icon, and text.

### 4.2 Performance & Latency
- **NFR-04:** Client-side noise-gate RMS calculation must complete within $100\text{ ms}$ of the 3-second window ending.
- **NFR-05:** Post-recording backend processing (LLM structuring + `librosa`/`parselmouth` extraction + fusion scoring) must complete in $< 4\text{ s}$ on standard 4G connections.
- **NFR-06:** PWA First Contentful Paint (FCP) $< 2\text{ s}$ on mid-tier/budget Android hardware.

### 4.3 Privacy, Security & Data Governance (India DPDP Act, 2023)
- **NFR-07 (Zero Raw Audio Retention):** 100% of raw audio buffers must be purged from memory immediately after transcription and acoustic feature extraction. Zero raw audio files may be persisted to disk, cloud storage, or PostgreSQL.
- **NFR-08 (Credential Isolation):** `WISPR_API_KEY` and `LLM_API_KEY` must remain server-side only; browsers may only receive short-lived client tokens.
- **NFR-09 (Consent & Erasure):** Users must provide explicit onboarding consent for voice processing and have access to a one-tap data deletion action (`DELETE /api/users/{id}/data`) that removes all check-ins and baseline records.

### 4.4 Reliability & Testability
- **NFR-10:** Backend scoring, baseline std-floor clamping, 2-of-3 Amber persistence, low-SNR fallback, red-flag overrides, and zero-audio-persistence guarantees must be covered by automated `pytest` unit tests.

---

## 5. External Interface & Data Requirements

### 5.1 Core Database Entities (PostgreSQL 16)
- `users`: `id`, `name`, `ui_language`, `tts_enabled`, `custom_dictionary_json`, `is_demo`, `created_at`
- `user_baselines`: `user_id`, `sample_count`, `f0_mean`, `f0_std`, `jitter_mean`, `jitter_std`, `shimmer_mean`, `shimmer_std`, `hnr_mean`, `hnr_std`, `updated_at`
- `checkins`: `id`, `user_id`, `created_at`, `is_healthy_onboarding`, `transcript_clean`, `ui_summary`, `structured_json`, `acoustic_features_json`, `snr_db`, `acoustic_quality`, `symptom_score`, `acoustic_score`, `drift_score`, `risk_score`, `tier`, `red_flag_triggered`

### 5.2 Core REST API Endpoints (FastAPI)
- `POST /api/auth/wispr-token` — Issues a short-lived client token for Wispr Flow WebSocket/REST streaming along with the user's custom medical dictionary.
- `POST /api/checkins/analyze` — Accepts cleaned transcript, ambient noise floor, and ephemeral raw PCM buffers; executes Stream A LLM structuring, Stream B acoustic analysis, and fusion scoring; purges raw audio; returns structured result.
- `PATCH /api/checkins/{id}` — Patches edited fields (such as `onset_date`), recomputes `duration_days` and risk/tier, and returns the updated check-in.
- `GET /api/users/{id}/history?days=14` — Returns 14-day risk timeline, baseline build progress (`n/3`), and Doctor-Ready Card data.
- `DELETE /api/users/{id}/data` — Permanently deletes all stored records for the specified user.

---

## 6. Acceptance Criteria Summary
1. Public website (`/`) and 4-screen mobile PWA (`/app/*`) run cleanly via `docker compose up` with zero console errors.
2. Seeded 14-day demo user renders the daily risk chart, baseline status, and shareable Doctor-Ready Summary Card (`wa.me` + PDF) on first load.
3. End-to-end 30-second voice flow executes noise gate (`-40 dBFS`), Wispr Flow streaming (with REST fallback), sustained vowel/cough validation, targeted `onset_date` patching, and non-diagnostic tier display.
4. All failure modes (mic denied, silence $> 5\text{ s}$, low SNR $< 12\text{ dB}$, vowel $< 3\text{ s}$/clipping, missing cough peak, WS drop, offline IndexedDB queue, invalid LLM JSON) are implemented and verified.
5. Automated backend tests confirm exact compliance with all scoring formulas, std floor, 2-of-3 Amber rule, red-flag overrides, and zero raw audio retention.