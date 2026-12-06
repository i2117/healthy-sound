import type { AudioEngine } from './audio-engine.ts';
import type { TrackId } from './audio-messages.ts';

export class Player {
  private context?: AudioContext;
  private nodes: AudioBufferSourceNode[] = [];
  private tracks: TrackId[] = [];
  private generation = 0;
  private animation = 0;

  constructor(
    private engine: AudioEngine,
    private onChange: (tracks: readonly TrackId[], progress: number) => void,
  ) {}

  async toggle(tracks: TrackId[]): Promise<void> {
    if (tracks.length === this.tracks.length && tracks.every((track, i) => track === this.tracks[i])) {
      this.stop();
      return;
    }
    this.stop();
    const generation = this.generation;
    this.tracks = tracks;
    this.onChange(tracks, 0);

    try {
      const context = this.context ??= new AudioContext();
      const [audio] = await Promise.all([this.engine.request('preview', tracks), context.resume()]);
      if (generation !== this.generation) return;

      this.nodes = audio.map(({ sampleRate, channels }) => {
        const buffer = context.createBuffer(channels.length, channels[0].length, sampleRate);
        channels.forEach((samples, index) => buffer.copyToChannel(samples, index));
        const node = context.createBufferSource();
        node.buffer = buffer;
        node.connect(context.destination);
        return node;
      });
      const first = this.nodes[0];
      const duration = first.buffer!.duration;
      const start = context.currentTime + 0.04;
      first.onended = () => {
        if (generation === this.generation) this.stop();
      };
      this.nodes.forEach((node) => node.start(start));
      const tick = () => {
        if (generation !== this.generation) return;
        this.onChange(tracks, Math.min(1, Math.max(0, (context.currentTime - start) / duration)));
        this.animation = requestAnimationFrame(tick);
      };
      this.animation = requestAnimationFrame(tick);
    } catch (error) {
      if (generation !== this.generation) return;
      this.stop();
      throw error;
    }
  }

  stop(): void {
    this.generation++;
    cancelAnimationFrame(this.animation);
    for (const node of this.nodes) {
      node.onended = null;
      try {
        node.stop();
      } catch {
        // A failed start may leave an initialized source that never played.
      }
      node.disconnect();
    }
    this.nodes = [];
    this.tracks = [];
    this.onChange([], 0);
  }
}
