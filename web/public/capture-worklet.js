// Stream 20 ms frames at 16 kHz even when the device uses a 44.1/48 kHz clock.
class SvaraRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Int16Array(320);
    this.index = 0;
    this.phase = 0;
    this.sum = 0;
    this.count = 0;
  }
  process(inputs) {
    const channel = inputs[0][0];
    if (!channel) return true;
    for (const value of channel) {
      this.sum += value;
      this.count++;
      this.phase += 16000;
      if (this.phase >= sampleRate) {
        this.phase -= sampleRate;
        const sample = Math.max(-1, Math.min(1, this.sum / this.count));
        this.sum = 0;
        this.count = 0;
        this.frame[this.index++] = Math.round(
          sample * (sample < 0 ? 32768 : 32767),
        );
        if (this.index === 320) {
          this.port.postMessage(this.frame, [this.frame.buffer]);
          this.frame = new Int16Array(320);
          this.index = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor("svara-capture", SvaraRecorder);
