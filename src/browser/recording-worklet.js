class PcmRecorder extends AudioWorkletProcessor {
  channels = [];
  used = 0;
  running = true;
  chunkSize = 4096;

  constructor() {
    super();
    this.port.onmessage = () => {
      this.running = false;
      this.flush();
      this.port.postMessage({ stopped: true });
    };
  }

  flush() {
    if (!this.used) return;
    const chunk = this.channels.map((channel) => channel.slice(0, this.used));
    this.port.postMessage({ chunk }, chunk.map((channel) => channel.buffer));
    this.used = 0;
  }

  process(inputs) {
    if (!this.running) return false;
    const input = inputs[0];
    if (!input.length) return true;
    if (!this.channels.length) {
      this.channels = input.map(() => new Float32Array(this.chunkSize));
    }
    const frames = input[0].length;
    for (let offset = 0; offset < frames;) {
      const size = Math.min(this.chunkSize - this.used, frames - offset);
      this.channels.forEach((channel, index) => {
        if (input[index]) channel.set(input[index].subarray(offset, offset + size), this.used);
        else channel.fill(0, this.used, this.used + size);
      });
      this.used += size;
      offset += size;
      if (this.used === this.chunkSize) this.flush();
    }
    return true;
  }
}

registerProcessor('pcm-recorder', PcmRecorder);
