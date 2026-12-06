import workletURL from './recording-worklet.js?url&no-inline';
import type { CapturedAudio } from './audio-messages.ts';

export interface Recording {
  finish(): Promise<CapturedAudio>;
  dispose(): void;
}

export async function startRecording(onInterrupted: () => void): Promise<Recording> {
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) {
    throw new Error('Запись с микрофона доступна в браузере через HTTPS или localhost.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      sampleRate: { ideal: 48000 },
      echoCancellation: false,
      autoGainControl: false,
      noiseSuppression: false,
    },
  });
  let context: AudioContext | undefined;
  let node: AudioWorkletNode | undefined;
  const dispose = () => {
    stream.getTracks().forEach((track) => track.stop());
    node?.port.close();
    node?.disconnect();
    if (context && context.state !== 'closed') void context.close();
  };

  try {
    const sampleRate = stream.getAudioTracks()[0].getSettings().sampleRate;
    try {
      context = new AudioContext(sampleRate ? { sampleRate } : undefined);
    } catch {
      context = new AudioContext();
    }
    const rate = context.sampleRate;
    await context.audioWorklet.addModule(workletURL);
    const source = context.createMediaStreamSource(stream);
    node = new AudioWorkletNode(context, 'pcm-recorder', { outputChannelCount: [1] });
    const port = node.port;
    const chunks: CapturedAudio['chunks'] = [];
    let flushed: (() => void) | undefined;
    port.onmessage = ({ data }: MessageEvent<{ chunk?: CapturedAudio['chunks'][number]; stopped?: boolean }>) => {
      if (data.chunk) chunks.push(data.chunk);
      if (data.stopped) flushed?.();
    };
    source.connect(node);
    node.connect(context.destination);
    await context.resume();
    stream.getAudioTracks().forEach((track) => track.addEventListener('ended', onInterrupted, { once: true }));
    return {
      dispose,
      async finish() {
        try {
          await new Promise<void>((resolve, reject) => {
            const timeout = window.setTimeout(() => reject(new Error('Не удалось завершить запись.')), 2000);
            flushed = () => {
              window.clearTimeout(timeout);
              resolve();
            };
            port.postMessage('stop');
          });
          return { sampleRate: rate, chunks };
        } finally {
          dispose();
        }
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
