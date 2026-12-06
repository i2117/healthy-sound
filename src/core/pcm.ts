export interface PcmTrack {
  readonly sampleRate: number;
  readonly channels: readonly Float32Array<ArrayBuffer>[];
  readonly frames: number;
  readonly channelMask: number;
  readonly polarity: 1 | -1;
}

export interface WaveLane {
  readonly low: Float32Array;
  readonly high: Float32Array;
}

export interface TrackSummary {
  readonly sampleRate: number;
  readonly channelCount: number;
  readonly frames: number;
  readonly peak: number;
  readonly rms: number;
  readonly wave: readonly WaveLane[];
}

export function pcm(
  sampleRate: number,
  channels: readonly Float32Array<ArrayBuffer>[],
  channelMask = 0,
): PcmTrack {
  const frames = channels[0]?.length ?? 0;
  if (!Number.isInteger(sampleRate) || sampleRate <= 0 || !frames ||
      channels.some((channel) => channel.length !== frames)) {
    throw new Error('В дорожке нет корректных аудиоотсчётов.');
  }
  return { sampleRate, channels, frames, channelMask, polarity: 1 };
}

export function amplify(track: PcmTrack, gain: number): PcmTrack {
  if (!Number.isFinite(gain) || gain <= 0) {
    throw new Error('Введите конечный коэффициент больше нуля.');
  }

  const channels = track.channels.map((source) => {
    const output = new Float32Array(track.frames);
    for (let frame = 0; frame < track.frames; frame++) {
      const sample = Math.fround(source[frame] * track.polarity * gain);
      if (!Number.isFinite(sample)) {
        throw new Error('Усиление вывело отсчёты за диапазон 32-bit float. Уменьшите коэффициент.');
      }
      output[frame] = sample;
    }
    return output;
  });
  return pcm(track.sampleRate, channels, track.channelMask);
}

export function invert(track: PcmTrack): PcmTrack {
  return { ...track, polarity: track.polarity === 1 ? -1 : 1 };
}

export function mix(first: PcmTrack, second: PcmTrack): PcmTrack {
  if (first.sampleRate !== second.sampleRate || first.frames !== second.frames ||
      first.channelMask !== second.channelMask || first.channels.length !== second.channels.length) {
    throw new Error('У дорожек различается частота, число отсчётов или раскладка каналов.');
  }

  const channels = first.channels.map((left, channel) => {
    const right = second.channels[channel];
    const output = new Float32Array(first.frames);
    for (let frame = 0; frame < first.frames; frame++) {
      const sample = Math.fround(left[frame] * first.polarity + right[frame] * second.polarity);
      if (!Number.isFinite(sample)) {
        throw new Error('Сумма отсчётов превышает диапазон 32-bit float.');
      }
      output[frame] = sample;
    }
    return output;
  });
  return pcm(first.sampleRate, channels, first.channelMask);
}

export function summarize(track: PcmTrack): TrackSummary {
  const buckets = Math.min(512, track.frames);
  const separateLanes = track.channels.length <= 2;
  const wave: WaveLane[] = Array.from({ length: separateLanes ? track.channels.length : 1 }, () => ({
    low: new Float32Array(buckets).fill(Infinity),
    high: new Float32Array(buckets).fill(-Infinity),
  }));
  let peak = 0;
  let squares = 0;
  track.channels.forEach((channel, index) => {
    const { low, high } = wave[separateLanes ? index : 0];
    for (let bucket = 0; bucket < buckets; bucket++) {
      const start = Math.floor(bucket * track.frames / buckets);
      const end = Math.floor((bucket + 1) * track.frames / buckets);
      let minimum = low[bucket];
      let maximum = high[bucket];
      for (let frame = start; frame < end; frame++) {
        const sample = channel[frame] * track.polarity;
        if (!Number.isFinite(sample)) {
          throw new Error('В аудио обнаружены отсчёты, которые нельзя обработать.');
        }
        minimum = Math.min(minimum, sample);
        maximum = Math.max(maximum, sample);
        squares += sample * sample;
      }
      low[bucket] = minimum;
      high[bucket] = maximum;
      peak = Math.max(peak, Math.abs(minimum), Math.abs(maximum));
    }
  });
  return {
    sampleRate: track.sampleRate,
    channelCount: track.channels.length,
    frames: track.frames,
    peak,
    rms: Math.sqrt(squares / (track.frames * track.channels.length)),
    wave,
  };
}

export function invertSummary(summary: TrackSummary): TrackSummary {
  return {
    ...summary,
    wave: summary.wave.map(({ low, high }) => ({
      low: high.map((sample) => -sample),
      high: low.map((sample) => -sample),
    })),
  };
}
