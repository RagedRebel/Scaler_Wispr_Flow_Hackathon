# Dhun
A voice-first wellness companion for the days between clinic visits. The public site and four-screen PWA run in Next.js. FastAPI handles transcription credentials, symptom structuring and deterministic acoustic analysis. PostgreSQL 16 holds the structured history.

## Run locally

From this directory, run:

```sh
docker compose up --build
```

Open [Dhun](http://localhost:3000) or the [14-day demo](http://localhost:3000/app?demo=1). The API health check is at [localhost:8000/api/health](http://localhost:8000/api/health). Startup applies the Alembic migration, refreshes the shared sample history for the current fortnight, and warms the audio kernels. The database and encryption key use named volumes. Docker Compose v2.24+ supports the optional environment file. Both exposed services bind to loopback.

The public demo contains 14 synthetic daily check-ins and a completed three-sample baseline. Starting a check-in in the demo creates a separate editable sample profile after consent. Personal profiles use a browser-held bearer credential. Clearing browser storage removes local access to that profile. Use **Preferences → Delete my data** to erase the server records first.

## Configuration

Keys are optional. A missing speech key enables sample transcription. A missing LLM key enables local symptom extraction independently. If the configured LLM fails, the review form retains the transcript and acoustic measurements so the check-in can be completed without another recording. The manual input path accepts actual typed symptoms. For live mode copy `api/.env.example` to `api/.env` and set `SARVAM_API_KEY`, `LLM_API_KEY` with the matching `LLM_BASE_URL` and `LLM_MODEL`. The example uses Groq for symptom extraction. The browser receives a short-lived app speech ticket. The API authenticates with Sarvam for live transcription and retries a completed recording over REST if streaming drops. The API example also documents a stable `FEATURE_KEY` and origin settings. Copy `web/.env.example` to `web/.env.local` for frontend overrides. Compose reads both optional environment files. Microphone capture requires a secure browser context such as localhost.

## Check-in behavior

Room noise above −40 dBFS pauses capture. Speech streams through the API to Sarvam while the browser prepares the same PCM for acoustic analysis. After the five-second vowel and optional cough, the server processes the in-memory WAVs and discards them. The review screen supports corrections by tap, date command or voice. The guidance card includes an India-local date, reported symptoms and medicines, duration, tier, and daily risk chart. WhatsApp opens a user-controlled share draft. PDF creation runs in the browser.

On opening the app, a loader checks API readiness and shows a possible server wake-up message after five seconds. A successful check opens the app and shows the service status in the header. During a temporary API interruption, the app retries and keeps the current screen open. If the browser goes offline or the service remains unreachable for 90 seconds, capture stops and unfinished buffers are released. The app checks again when the browser comes online or the user selects Try again. Browser storage holds session and preference data only. The service worker caches a static reconnect page. No check-in queue is created.

Raw transcripts are held for the review session. The required database transcript column stores an empty string. Per-check-in acoustic features are encrypted with Fernet. Baseline aggregates use the prescribed numeric columns. A user without three qualifying healthy samples receives symptom-only scoring. Low SNR and missing acoustic measurements also use symptom-only scoring. Reported red flags retain priority. A sub-two-second voiced segment triggers Red when speech SNR is at least 12 dB. Below that threshold, short speech prompts a retake. The guidance screen lists the reasons for a Red check-in.

## Verification

```sh
docker compose exec api pytest -q
docker compose exec web npm test
docker compose exec web npm run typecheck
```

Use browser network emulation to go offline during a recording or text entry, then reconnect. Browser microphone permissions can be denied to exercise the visual permission guide and text path. A silent room during the speech step, a clipped or short vowel, or an absent cough exercises each recording retry. In mock mode, open `/app/checkin?failure=invalid-json` to exercise the two failed schema validations and editable fallback. With live credentials, `?failure=ws-drop` forces the REST transcription path. Provider partial transcripts appear when the provider sends them.

The wellness scores follow the hackathon specification and have no validated diagnostic interpretation. Daily charts use the latest check-in for each India-local calendar date. Gaps indicate days without data. The PDF exports the chart, and the WhatsApp text includes both a text chart and dated values.
