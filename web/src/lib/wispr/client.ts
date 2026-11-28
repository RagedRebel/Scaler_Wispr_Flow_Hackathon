export interface WisprGrant {
  token: string;
  expires_at: string;
  dictionary: string[];
  mock: boolean;
}

export interface WisprSession {
  append(pcm: Int16Array): void;
  finish(speechWav: Blob): Promise<string>;
  close(): void;
}

const CLIENT_WS = "wss://platform-api.wisprflow.ai/api/v1/dash/client_ws";
const CLIENT_REST = "https://platform-api.wisprflow.ai/api/v1/dash/client_api";
const PACKET_SAMPLES = 1600;
const SAMPLE_RATE = 16000;
const DEMO_TEXT = "Sample transcript: I have had a dry cough for two days.";

function base64(bytes: Uint8Array): string {
  let binary = "";
  // Avoid exceeding the browser's argument limit for a complete WAV.
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

function aborted(): DOMException {
  return new DOMException("Transcription stopped.", "AbortError");
}

/** Feed only natural-speech PCM to append. Stream B owns the complete WAV for REST recovery. */
export function openWispr(
  grant: WisprGrant,
  signal: AbortSignal,
  onText: (text: string) => void,
  forceRest = false,
): WisprSession {
  if (signal.aborted) throw aborted();
  const request = new AbortController();
  const context = {
    app: { type: "other" },
    dictionary_context: grant.dictionary,
  };
  let ws: WebSocket | null = null;
  let streaming = false;
  let ready = false;
  let ending = false;
  let closed = false;
  let samples = 0;
  let position = 0;
  let fill = 0;
  let partial = new Int16Array(PACKET_SAMPLES);
  const pending: Int16Array[] = [];
  let settle!: (text: string | null) => void;
  const result = new Promise<string | null>((resolve) => {
    settle = resolve;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;

  function stopSocket(text: string | null = null) {
    clearTimeout(timer);
    streaming = false;
    for (const data of pending) data.fill(0);
    pending.length = 0;
    partial.fill(0);
    if (ws) {
      ws.onclose = ws.onerror = ws.onopen = ws.onmessage = null;
      ws.close();
      ws = null;
    }
    settle(text);
  }

  function close() {
    if (closed) return;
    closed = true;
    signal.removeEventListener("abort", close);
    request.abort();
    stopSocket();
  }

  function sendPacket(pcm: Int16Array) {
    let energy = 0;
    for (const sample of pcm) energy += (sample / 32768) ** 2;
    ws!.send(
      JSON.stringify({
        type: "append",
        position: position++,
        audio_packets: {
          packets: [
            base64(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)),
          ],
          volumes: [Math.sqrt(energy / pcm.length)],
          packet_duration: PACKET_SAMPLES / SAMPLE_RATE,
          audio_encoding: "wav",
          byte_encoding: "base64",
        },
      }),
    );
  }

  function flush() {
    if (!ready || !streaming || !ws) return;
    try {
      while (pending.length) {
        const data = pending.shift()!;
        try {
          sendPacket(data);
        } finally {
          data.fill(0);
        }
      }
      if (ending)
        ws.send(JSON.stringify({ type: "commit", total_packets: position }));
    } catch {
      stopSocket();
    }
  }

  signal.addEventListener("abort", close, { once: true });
  if (!grant.mock && !forceRest) {
    try {
      const endpoint = new URL(
        process.env.NEXT_PUBLIC_WISPR_WS_URL || CLIENT_WS,
      );
      endpoint.search =
        "?client_key=" + encodeURIComponent("Bearer " + grant.token);
      ws = new WebSocket(endpoint.toString());
      streaming = true;
      timer = setTimeout(() => stopSocket(), 5000);
      ws.onerror = ws.onclose = () => stopSocket();
      ws.onopen = () => {
        try {
          ws?.send(
            JSON.stringify({
              type: "auth",
              access_token: grant.token,
              context,
            }),
          );
        } catch {
          stopSocket();
        }
      };
      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data);
          if (message.status === "auth") {
            if (!ending) clearTimeout(timer);
            ready = true;
            flush();
          } else if (
            message.status === "text" &&
            typeof message.body?.text === "string"
          ) {
            const text = message.body.text.trim();
            if (text) onText(text);
            if (message.final === true) stopSocket(text || null);
          } else if (message.error || message.status === "error") {
            stopSocket();
          }
        } catch {
          stopSocket();
        }
      };
    } catch {
      stopSocket();
    }
  } else {
    settle(null);
  }

  return {
    append(pcm) {
      if (closed || ending || !pcm.length) return;
      if (grant.mock) {
        const before = samples;
        samples += pcm.length;
        if (before < SAMPLE_RATE && samples >= SAMPLE_RATE)
          onText("Sample transcript: I have had a dry cough");
        if (before < 4 * SAMPLE_RATE && samples >= 4 * SAMPLE_RATE)
          onText(DEMO_TEXT);
        return;
      }
      if (!streaming) return;
      let offset = 0;
      while (offset < pcm.length) {
        const count = Math.min(PACKET_SAMPLES - fill, pcm.length - offset);
        partial.set(pcm.subarray(offset, offset + count), fill);
        fill += count;
        offset += count;
        if (fill === PACKET_SAMPLES) {
          pending.push(partial);
          partial = new Int16Array(PACKET_SAMPLES);
          fill = 0;
        }
      }
      flush();
    },
    async finish(speechWav) {
      if (closed || ending) throw aborted();
      ending = true;
      try {
        if (grant.mock) {
          onText(DEMO_TEXT);
          return DEMO_TEXT;
        }
        if (streaming) {
          // Pad the final packet so all provider packet durations match.
          if (fill) pending.push(partial);
          flush();
          clearTimeout(timer);
          timer = setTimeout(() => stopSocket(), 2500);
        }
        const text = await result;
        if (closed) throw aborted();
        if (text) return text;

        // Only the client token is sent. The WAV copy is held in RAM until encoded.
        const bytes = new Uint8Array(await speechWav.arrayBuffer());
        let body: string;
        try {
          if (closed) throw aborted();
          body = JSON.stringify({ audio: base64(bytes), context });
        } finally {
          bytes.fill(0);
        }
        timer = setTimeout(() => request.abort(), 10000);
        const response = await fetch(CLIENT_REST, {
          method: "POST",
          headers: {
            Authorization: "Bearer " + grant.token,
            "Content-Type": "application/json",
          },
          body,
          cache: "no-store",
          signal: request.signal,
          referrerPolicy: "no-referrer",
        });
        if (response.status >= 500)
          window.dispatchEvent(new Event("svara-disconnect"));
        if (!response.ok)
          throw new Error(
            "Voice transcription is unavailable. Please try again.",
          );
        const output = await response.json();
        if (typeof output.text !== "string" || !output.text.trim()) {
          throw new Error("No speech was transcribed. Please try again.");
        }
        const transcript = output.text.trim();
        onText(transcript);
        return transcript;
      } catch (err) {
        if (
          !signal.aborted &&
          (err instanceof TypeError || request.signal.aborted)
        )
          window.dispatchEvent(new Event("svara-disconnect"));
        throw err;
      } finally {
        close();
      }
    },
    close,
  };
}
