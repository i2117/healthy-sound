import { amplify, invert, invertSummary, mix, pcm, summarize } from '../core/pcm.ts';
import { decodeFloatWav, encodeFloatWav } from '../core/wav.ts';
import type { PcmTrack, TrackSummary } from '../core/pcm.ts';
import type {
  AudioAction, AudioActions, AudioRequest, AudioResponse, CapturedAudio, TrackId,
} from './audio-messages.ts';

const tracks = new Map<TrackId, { pcm: PcmTrack; summary: TrackSummary }>();

function getTrack(id: TrackId) {
  const track = tracks.get(id);
  if (!track) throw new Error('Сначала подготовьте дорожку.');
  return track;
}

function openSource(source: PcmTrack): TrackSummary {
  const summary = summarize(source);
  tracks.clear();
  tracks.set('source', { pcm: source, summary });
  return summary;
}

function fromRecording({ sampleRate, chunks }: CapturedAudio): PcmTrack {
  const frames = chunks.reduce((total, chunk) => total + chunk[0].length, 0);
  const channelCount = chunks[0]?.length ?? 0;
  const channels = Array.from({ length: channelCount }, () => new Float32Array(frames));
  let offset = 0;
  for (const chunk of chunks) {
    channels.forEach((channel, index) => channel.set(chunk[index], offset));
    offset += chunk[0].length;
  }
  return pcm(sampleRate, channels);
}

function process(message: AudioRequest, transfer: Transferable[]): AudioActions[AudioAction]['output'] {
  switch (message.action) {
    case 'openWav':
      return openSource(decodeFloatWav(message.input));
    case 'openRecording':
      return openSource(fromRecording(message.input));
    case 'amplify': {
      const boosted = amplify(getTrack('source').pcm, message.input);
      const boostedStats = summarize(boosted);
      const invertedStats = invertSummary(boostedStats);
      tracks.set('boosted', { pcm: boosted, summary: boostedStats });
      tracks.set('inverted', { pcm: invert(boosted), summary: invertedStats });
      tracks.delete('result');
      return { boosted: boostedStats, inverted: invertedStats };
    }
    case 'combine': {
      const result = mix(getTrack('boosted').pcm, getTrack('inverted').pcm);
      const summary = summarize(result);
      tracks.set('result', { pcm: result, summary });
      return summary;
    }
    case 'preview':
      return message.input.map((id) => {
        const { pcm: track, summary } = getTrack(id);
        const level = id === 'boosted' || id === 'inverted' ? getTrack('boosted').summary.peak : summary.peak;
        const attenuation = level > 0.5 ? 0.5 / level : 1;
        const channels = track.channels.map((channel) =>
          channel.map((sample) => sample * track.polarity * attenuation),
        );
        transfer.push(...channels.map((channel) => channel.buffer));
        return { sampleRate: track.sampleRate, channels };
      });
    case 'exportWav': {
      const wav = encodeFloatWav(getTrack(message.input).pcm);
      transfer.push(wav);
      return wav;
    }
  }
}

const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.addEventListener('message', ({ data }: MessageEvent<AudioRequest>) => {
  const transfer: Transferable[] = [];
  let response: AudioResponse;
  try {
    response = { id: data.id, output: process(data, transfer) };
  } catch (error) {
    response = { id: data.id, error: error instanceof Error ? error.message : 'Ошибка обработки аудио.' };
  }
  scope.postMessage(response, 'error' in response ? [] : transfer);
});
