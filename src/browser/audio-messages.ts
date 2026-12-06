import type { TrackSummary } from '../core/pcm.ts';

export type TrackId = 'source' | 'boosted' | 'inverted' | 'result';

export interface CapturedAudio {
  sampleRate: number;
  chunks: Float32Array<ArrayBuffer>[][];
}

export interface PlaybackAudio {
  sampleRate: number;
  channels: Float32Array<ArrayBuffer>[];
}

export interface AudioActions {
  openWav: { input: Uint8Array<ArrayBuffer>; output: TrackSummary };
  openRecording: { input: CapturedAudio; output: TrackSummary };
  amplify: { input: number; output: { boosted: TrackSummary; inverted: TrackSummary } };
  combine: { input: null; output: TrackSummary };
  preview: { input: TrackId[]; output: PlaybackAudio[] };
  exportWav: { input: TrackId; output: ArrayBuffer };
}

export type AudioAction = keyof AudioActions;
export type AudioRequest = {
  [Action in AudioAction]: { id: number; action: Action; input: AudioActions[Action]['input'] }
}[AudioAction];

export type AudioResponse =
  | { id: number; output: AudioActions[AudioAction]['output'] }
  | { id: number; error: string };
