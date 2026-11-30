import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";

// Exercise the production adapters with deterministic browser APIs and no provider credentials.
async function moduleFromSource(relativePath) {
  const source = await readFile(new URL(relativePath, import.meta.url), "utf8");
  const js = ts.transpile(source, {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
  });
  return import(
    "data:text/javascript;base64," + Buffer.from(js).toString("base64")
  );
}
const { capture, wave, Voicing, quietRoom, usableVowel, coughPeak } =
  await moduleFromSource("../src/lib/audio/capture.ts");

test("ambient noise, silence, clipped and short vowels, and missing cough peaks", () => {
  assert.equal(quietRoom(-40), true);
  assert.equal(quietRoom(-39.99), false);
  const voicing = new Voicing(-65);
  voicing.observe(-80, 80000);
  assert.equal(voicing.silent, false);
  voicing.observe(-80, 1);
  assert.equal(voicing.silent, true);
  voicing.observe(-20, 48000);
  assert.equal(voicing.silent, false);
  assert.equal(usableVowel(voicing.longest, 0.98), true);
  assert.equal(usableVowel(voicing.longest, 0.99), false);
  assert.equal(usableVowel(2.99, 0.4), false);
  assert.equal(coughPeak(0.01, -65), false);
  assert.equal(coughPeak(0.2, -65), true);
});
const { openSpeech } = await moduleFromSource("../src/lib/speech/client.ts");

test("brief microphone dips preserve audible vowel time but a pause splits it", () => {
  for (const [gap, expected] of [[0.16, 3], [0.18, 1.5]]) {
    const voicing = new Voicing(-60);
    voicing.observe(-32, 1.5 * 16000);
    voicing.observe(-75, gap * 16000);
    voicing.observe(-32, 1.5 * 16000);
    assert.equal(voicing.longest, expected);
  }
});
const grant = {
  mock: false,
  token: "temporary-test-grant",

};

test("offline input is rejected before any API upload", async (t) => {
  const { api } = await moduleFromSource("../src/lib/api.ts");
  const bus = new EventTarget();
  let disconnected = false;
  bus.addEventListener("svara-disconnect", () => {
    disconnected = true;
  });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    value: { onLine: false },
    configurable: true,
  });
  globalThis.window = bus;
  t.after(() => {
    delete globalThis.window;
    if (previous) Object.defineProperty(globalThis, "navigator", previous);
    else delete globalThis.navigator;
  });
  const upload = t.mock.method(globalThis, "fetch", () =>
    assert.fail("offline upload"),
  );
  await assert.rejects(
    api("/api/checkins/analyze", "", { method: "POST", body: new FormData() }),
    /Offline/,
  );
  assert.equal(upload.mock.callCount(), 0);
  assert.equal(disconnected, true);
});

function device(t) {
  let processor,
    stopped = false,
    closed = false;
  const track = {
    stop() {
      stopped = true;
    },
  };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  class AudioNode {
    connect(target) {
      return target;
    }
    disconnect() {}
  }
  class Worklet extends AudioNode {
    constructor() {
      super();
      processor = this;
      this.port = { close() {} };
    }
  }
  class Context {
    audioWorklet = { addModule: async () => {} };
    resume() {
      return Promise.resolve();
    }
    close() {
      closed = true;
      return Promise.resolve();
    }
    createMediaStreamSource() {
      return new AudioNode();
    }
    createGain() {
      return Object.assign(new AudioNode(), { gain: { value: 1 } });
    }
  }
  for (const [key, value] of Object.entries({
    navigator: { mediaDevices: { getUserMedia: async () => stream } },
    AudioContext: Context,
    AudioWorkletNode: Worklet,
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() =>
      previous
        ? Object.defineProperty(globalThis, key, previous)
        : delete globalThis[key],
    );
  }
  return {
    send(value) {
      const data = new Int16Array(320).fill(value);
      processor.port.onmessage({ data });
      return data;
    },
    get stopped() {
      return stopped;
    },
    get closed() {
      return closed;
    },
  };
}

test("completed captures fork identical PCM and produce a 16 kHz mono WAV", async (t) => {
  const mic = device(t),
    ctrl = new AbortController();
  let sum = 0;
  const result = capture(1, ctrl.signal, (frame) => {
    sum += frame.length;
  });
  await new Promise((r) => setImmediate(r));
  for (let i = 0; i < 50; i++) mic.send(4096);
  const audio = await result;
  assert.equal(audio.pcm.length, sum);
  assert.equal(sum, 16000);
  assert.ok(Math.abs(audio.db - 20 * Math.log10(0.125)) < 1e-10);
  const wav = Buffer.from(await wave(audio.pcm).arrayBuffer());
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.readInt16LE(44), 4096);
  assert.equal(mic.stopped, true);
  assert.equal(mic.closed, true);
});

test("a disconnect stops active tracks immediately and clears transferred frame data", async (t) => {
  const mic = device(t),
    ctrl = new AbortController();
  const recording = capture(18, ctrl.signal, () => {});
  await new Promise((r) => setImmediate(r));
  const transferred = mic.send(4000);
  assert.ok(transferred.every((v) => v === 0));
  ctrl.abort();
  assert.equal(mic.stopped, true);
  await assert.rejects(recording, { name: "AbortError" });
  assert.equal(mic.closed, true);
});

test("provider disconnect retries complete WAV through authenticated app endpoint", async (t) => {
  let socket;
  class Socket {
    constructor() {
      socket = this;
    }
    close() {}
    send() {}
  }
  globalThis.location = new URL("http://localhost:3000");
  t.after(() => { delete globalThis.location; });
  const previous = globalThis.WebSocket;
  globalThis.WebSocket = Socket;
  t.after(() => {
    globalThis.WebSocket = previous;
  });
  const pcm = new Int16Array(3200).fill(42),
    wav = wave(pcm),
    expected = Buffer.from(await wav.arrayBuffer()).toString("base64");
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.match(url, /api\/speech\/transcribe$/);
    assert.equal(options.headers.Authorization, "Bearer " + grant.token);
    assert.equal(Buffer.from(await options.body.arrayBuffer()).toString("base64"), expected);
    return Response.json({ text: "I have a cough." });
  });
  let text = "";
  const session = openSpeech(
    "http://localhost:8000", grant,
    new AbortController().signal,
    (v) => (text = v),
  );
  session.append(pcm);
  socket.onclose();
  assert.equal(await session.finish(wav), "I have a cough.");
  assert.equal(text, "I have a cough.");
});
test("an aborted transcription does not send a REST request", async (t) => {
  const ctrl = new AbortController();
  const fetch = t.mock.method(globalThis, "fetch", () =>
    assert.fail("unexpected request"),
  );
  const session = openSpeech("http://localhost:8000", grant, ctrl.signal, () => {}, true);
  ctrl.abort();
  await assert.rejects(session.finish(wave(new Int16Array(1600))), {
    name: "AbortError",
  });
  assert.equal(fetch.mock.callCount(), 0);
});
