import { pcm } from './pcm.ts';
import type { PcmTrack } from './pcm.ts';

const FLOAT_GUID = [3, 0, 0, 0, 0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113];
const RIFF = 0x52494646;
const WAVE = 0x57415645;
const FMT = 0x666d7420;
const FACT = 0x66616374;
const DATA = 0x64617461;

export function decodeFloatWav(bytes: Uint8Array<ArrayBuffer>): PcmTrack {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.byteLength < 12 || view.getUint32(0) !== RIFF || view.getUint32(8) !== WAVE) {
    throw new Error('Декодер не вернул дорожку в формате WAV.');
  }

  let format = 0;
  let channelCount = 0;
  let sampleRate = 0;
  let blockAlign = 0;
  let channelMask = 0;
  let bits = 0;
  let dataStart = 0;
  let dataLength = 0;
  const riffEnd = view.getUint32(4, true) + 8;
  if (riffEnd > view.byteLength) {
    throw new Error('Декодированная дорожка обрезана.');
  }
  for (let offset = 12; offset + 8 <= riffEnd;) {
    const id = view.getUint32(offset);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (size > riffEnd - start) {
      throw new Error('Декодированная дорожка обрезана.');
    }
    if (id === FMT && size >= 16) {
      format = view.getUint16(start, true);
      channelCount = view.getUint16(start + 2, true);
      sampleRate = view.getUint32(start + 4, true);
      blockAlign = view.getUint16(start + 12, true);
      bits = view.getUint16(start + 14, true);
      if (format === 0xfffe && size >= 40 &&
          FLOAT_GUID.every((byte, index) => view.getUint8(start + 24 + index) === byte)) {
        format = 3;
        channelMask = view.getUint32(start + 20, true);
      }
    }
    if (id === DATA) {
      dataStart = start;
      dataLength = size;
    }
    offset = start + size + (size % 2);
  }

  if (format !== 3 || bits !== 32 || !channelCount || blockAlign !== channelCount * 4 ||
      !dataLength || dataLength % blockAlign !== 0) {
    throw new Error('Декодер не вернул полный WAV 32-bit float.');
  }
  const frames = dataLength / blockAlign;
  const channels = Array.from({ length: channelCount }, () => new Float32Array(frames));
  let offset = dataStart;
  for (let frame = 0; frame < frames; frame++) {
    for (const channel of channels) {
      channel[frame] = view.getFloat32(offset, true);
      offset += 4;
    }
  }
  return pcm(sampleRate, channels, channelMask);
}

export function encodeFloatWav(track: PcmTrack): ArrayBuffer {
  const channelCount = track.channels.length;
  const blockAlign = channelCount * 4;
  const dataLength = track.frames * blockAlign;
  const extensible = channelCount > 2 || track.channelMask !== 0;
  const formatLength = extensible ? 40 : 18;
  const factStart = 20 + formatLength;
  const dataHeader = factStart + 12;
  const headerLength = dataHeader + 8;
  if (dataLength > 0xffffffff - headerLength + 8) {
    throw new Error('Дорожка превышает максимальный размер файла WAV.');
  }

  const buffer = new ArrayBuffer(headerLength + dataLength);
  const view = new DataView(buffer);
  view.setUint32(0, RIFF);
  view.setUint32(4, buffer.byteLength - 8, true);
  view.setUint32(8, WAVE);
  view.setUint32(12, FMT);
  view.setUint32(16, formatLength, true);
  view.setUint16(20, extensible ? 0xfffe : 3, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, track.sampleRate, true);
  view.setUint32(28, track.sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 32, true);
  if (extensible) {
    view.setUint16(36, 22, true);
    view.setUint16(38, 32, true);
    view.setUint32(40, track.channelMask, true);
    new Uint8Array(buffer, 44, 16).set(FLOAT_GUID);
  }
  view.setUint32(factStart, FACT);
  view.setUint32(factStart + 4, 4, true);
  view.setUint32(factStart + 8, track.frames, true);
  view.setUint32(dataHeader, DATA);
  view.setUint32(dataHeader + 4, dataLength, true);

  let offset = headerLength;
  for (let frame = 0; frame < track.frames; frame++) {
    for (const channel of track.channels) {
      view.setFloat32(offset, channel[frame] * track.polarity, true);
      offset += 4;
    }
  }
  return buffer;
}
