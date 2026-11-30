export const RATE = 16000;
export const quietRoom = (db: number) => db <= -40;
export const usableVowel = (longest: number, peak: number) =>
  longest >= 3 && peak < 0.99;
export const coughPeak = (peak: number, floor: number) =>
  peak >= Math.max(0.045, 5 * 10 ** (floor / 20));

export class Voicing {
  private quietSamples = 0;
  private voicedSamples = 0;
  private longestSamples = 0;
  constructor(private floor: number) {}
  observe(db: number, count: number) {
    const voiced = db > Math.max(-65, this.floor + 6);
    this.quietSamples = voiced ? 0 : this.quietSamples + count;
    // Bridge up to 160 ms of low signal, counting only audible vowel frames.
    if (voiced) this.voicedSamples += count;
    else if (this.quietSamples > 0.16 * RATE) this.voicedSamples = 0;
    this.longestSamples = Math.max(this.longestSamples, this.voicedSamples);
  }
  get silent() {
    return this.quietSamples > 5 * RATE;
  }
  get longest() {
    return this.longestSamples / RATE;
  }
}
export type FrameInfo = {
  elapsed: number;
  level: number;
  db: number;
  peak: number;
};
export function wave(pcm: Int16Array): Blob {
  const buf = new ArrayBuffer(44 + pcm.byteLength),
    view = new DataView(buf);
  function word(pos: number, str: string) {
    for (let i = 0; i < str.length; i++)
      view.setUint8(pos + i, str.charCodeAt(i));
  }
  word(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  word(8, "WAVE");
  word(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  new Int16Array(buf, 44).set(pcm);
  const blob = new Blob([buf], { type: "audio/wav" });
  new Uint8Array(buf).fill(0);
  return blob;
}
export async function capture(
  seconds: number,
  signal: AbortSignal,
  onFrame: (samples: Int16Array, info: FrameInfo) => void,
) {
  signal.throwIfAborted();
  if (!navigator.mediaDevices?.getUserMedia)
    throw new DOMException("Microphone unavailable", "NotAllowedError");
  const context = new AudioContext();
  let stream: MediaStream | undefined, node: AudioWorkletNode | undefined;
  let abort: () => void = () => {};
  const stopTracks = () => stream?.getTracks().forEach((track) => track.stop());
  signal.addEventListener("abort", stopTracks, { once: true });
  const pcm = new Int16Array(seconds * RATE);
  try {
    await context.resume();
    signal.throwIfAborted();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    signal.throwIfAborted();
    await context.audioWorklet.addModule("/capture-worklet.js");
    signal.throwIfAborted();
    const source = context.createMediaStreamSource(stream);
    node = new AudioWorkletNode(context, "svara-capture");
    const mute = context.createGain();
    mute.gain.value = 0;
    source.connect(node).connect(mute).connect(context.destination);
    let used = 0,
      energy = 0,
      peak = 0;
    await new Promise<void>((resolve, reject) => {
      abort = () => reject(new DOMException("Stopped", "AbortError"));
      signal.addEventListener("abort", abort, { once: true });
      stream!.getAudioTracks()[0].onended = () =>
        reject(new Error("Microphone disconnected"));
      node!.port.onmessage = (event: MessageEvent<Int16Array>) => {
        const frame = event.data;
        try {
          if (signal.aborted) return abort();
          const count = Math.min(frame.length, pcm.length - used);
          if (!count) return;
          const part = frame.subarray(0, count);
          pcm.set(part, used);
          used += count;
          let sum = 0,
            max = 0;
          for (const sample of part) {
            const v = sample / 32768;
            sum += v * v;
            max = Math.max(max, Math.abs(v));
          }
          energy += sum;
          peak = Math.max(peak, max);
          const level = Math.sqrt(sum / count);
          onFrame(part, {
            elapsed: used / RATE,
            level,
            db: 20 * Math.log10(Math.max(level, 1e-6)),
            peak: max,
          });
          if (used === pcm.length) resolve();
        } catch (err) {
          reject(err);
        } finally {
          frame.fill(0);
        }
      };
    });
    return {
      pcm,
      db: 10 * Math.log10(Math.max(energy / pcm.length, 1e-12)),
      peak,
    };
  } catch (e) {
    pcm.fill(0);
    throw e;
  } finally {
    signal.removeEventListener("abort", stopTracks);
    signal.removeEventListener("abort", abort);
    if (node) {
      node.port.onmessage = null;
      node.port.close();
      node.disconnect();
    }
    stopTracks();
    await context.close().catch(() => {});
  }
}
