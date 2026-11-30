export interface SpeechGrant {
  token: string;
  mock: boolean;
}

export interface SpeechSession {
  append(pcm: Int16Array): void;
  finish(wav: Blob): Promise<string>;
  close(): void;
}

const SAMPLE = "Sample transcript: I have had a dry cough for two days.";

export function openSpeech(
  base: string,
  grant: SpeechGrant,
  signal: AbortSignal,
  onText: (text: string) => void,
  forceRest = false,
): SpeechSession {
  const aborted = () => new DOMException("Transcription stopped.", "AbortError");
  if (signal.aborted) throw aborted();
  const request = new AbortController();
  let socket: WebSocket | null = null;
  let ready = false;
  let ending = false;
  let closed = false;
  let samples = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pending: Int16Array[] = [];
  let settle!: (text: string | null) => void;
  const result = new Promise<string | null>((resolve) => { settle = resolve; });

  function stopSocket(text: string | null = null) {
    clearTimeout(timer);
    for (const pcm of pending) pcm.fill(0);
    pending.length = 0;
    if (socket) {
      socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
      socket.close();
      socket = null;
    }
    settle(text);
  }

  function close() {
    closed = true;
    signal.removeEventListener("abort", close);
    request.abort();
    stopSocket();
  }

  signal.addEventListener("abort", close, { once: true });
  if (grant.mock || forceRest) {
    settle(null);
  } else {
    try {
      const url = new URL(base + "/api/speech/stream", location.href);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(url);
      timer = setTimeout(() => stopSocket(), 7000);
      socket.onopen = () => socket?.send(grant.token);
      socket.onerror = socket.onclose = () => stopSocket();
      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.ready) {
            ready = true;
            if (!ending) clearTimeout(timer);
            for (const pcm of pending) {
              socket!.send(pcm);
              pcm.fill(0);
            }
            pending.length = 0;
            if (ending) socket!.send("finish");
          } else if (typeof msg.text === "string") {
            const text = msg.text.trim();
            if (text) onText(text);
            if (msg.final) stopSocket(text || null);
          }
        } catch {
          stopSocket();
        }
      };
    } catch {
      stopSocket();
    }
  }

  return {
    append(pcm) {
      if (closed || ending) return;
      if (grant.mock) {
        const before = samples;
        samples += pcm.length;
        if (before < 16000 && samples >= 16000) onText(SAMPLE);
      } else if (socket) {
        try {
          if (ready) socket.send(pcm);
          else pending.push(pcm.slice());
        } catch {
          stopSocket();
        }
      }
    },
    async finish(wav) {
      if (closed || ending) throw aborted();
      ending = true;
      try {
        if (grant.mock) {
          onText(SAMPLE);
          return SAMPLE;
        }
        if (socket) {
          clearTimeout(timer);
          timer = setTimeout(() => stopSocket(), 6000);
          if (ready) {
            try { socket.send("finish"); } catch { stopSocket(); }
          }
        }
        const streamed = await result;
        if (closed) throw aborted();
        if (streamed) return streamed;
        timer = setTimeout(() => request.abort(), 20000);
        const response = await fetch(base + "/api/speech/transcribe", {
          method: "POST",
          headers: { Authorization: "Bearer " + grant.token, "Content-Type": "audio/wav" },
          body: wav,
          signal: request.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Voice transcription failed.");
        const { text } = await response.json();
        if (typeof text !== "string" || !text.trim()) throw new Error("No speech was transcribed.");
        if (closed) throw aborted();
        onText(text.trim());
        return text.trim();
      } finally {
        close();
      }
    },
    close,
  };
}
