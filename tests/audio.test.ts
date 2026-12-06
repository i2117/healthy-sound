import assert from 'node:assert/strict';
import { test } from 'node:test';
import { amplitudeToDecibels, readGain } from '../src/core/gain.ts';
import { amplify, invert, invertSummary, mix, pcm, summarize } from '../src/core/pcm.ts';
import { decodeFloatWav, encodeFloatWav } from '../src/core/wav.ts';

test('gain accepts powers, decimal comma and scientific notation', () => {
  assert.equal(readGain('37', 'power'), 1e37);
  assert.equal(readGain('10000000000000000000000000000000000000', 'number'), 1e37);
  assert.equal(readGain('1e37', 'number'), 1e37);
  assert.equal(readGain('10 ^ −2', 'number'), 0.01);
  assert.equal(readGain('1,5', 'number'), 1.5);
  for (const input of ['0', '-1', '1e999', '3x', '']) {
    assert.throws(() => readGain(input, 'number'), /коэффициент/);
  }
});

test('amplitude in decibels handles unity, silence, and extreme gain', () => {
  assert.equal(amplitudeToDecibels(1), 0);
  assert.equal(amplitudeToDecibels(0), -Infinity);
  assert.equal(amplitudeToDecibels(readGain('37', 'power')), 740);
  assert.equal(amplitudeToDecibels(0.1), -20);
});

test('stereo gain and inversion cancel exactly at 1e37 after WAV round trip', () => {
  const original = pcm(44100, [
    Float32Array.of(0.5, -0.25, 0, 0.125),
    Float32Array.of(0.75, 0.25, -1, 0.375),
  ], 3);
  const boosted = amplify(original, 1e37);
  const inverted = invert(boosted);
  const stats = summarize(boosted);
  assert.equal(stats.peak, Math.fround(1e37));
  assert.equal(stats.rms, summarize(inverted).rms);
  assert.deepEqual(invertSummary(stats), summarize(inverted));
  assert.equal(summarize(pcm(48000, [Float32Array.of(-0.5), Float32Array.of(0.5)])).rms, 0.5);

  const reimport = (track: typeof original) => decodeFloatWav(new Uint8Array(encodeFloatWav(track)));
  const first = reimport(boosted);
  const second = reimport(inverted);
  assert.equal(first.sampleRate, 44100);
  assert.equal(first.channelMask, 3);
  assert.equal(first.channels.length, 2);
  assert.equal(first.channels[0][0], Math.fround(0.5e37));
  assert.equal(second.channels[0][0], -Math.fround(0.5e37));

  const result = mix(first, second);
  assert.equal(summarize(result).rms, 0);
  assert.equal(summarize(result).peak, 0);
  assert.deepEqual(result.channels, [new Float32Array(4), new Float32Array(4)]);
  assert.deepEqual(reimport(result).channels, result.channels);
});

test('mix adds corresponding samples and rejects mismatched audio', () => {
  const first = pcm(48000, [Float32Array.of(0.5, -0.25)]);
  const second = pcm(48000, [Float32Array.of(0.25, 0.75)]);
  assert.deepEqual(mix(first, second).channels[0], Float32Array.of(0.75, 0.5));
  assert.throws(() => mix(first, pcm(44100, second.channels)), /различается/);
  assert.throws(() => amplify(first, 1e40), /диапазон/);
});

test('mono float WAV preserves samples over full scale and rejects truncation', () => {
  const track = pcm(48000, [Float32Array.of(-3, 2, 0.125)]);
  const wav = encodeFloatWav(track);
  assert.deepEqual(decodeFloatWav(new Uint8Array(wav)).channels, track.channels);
  assert.throws(() => decodeFloatWav(new Uint8Array(wav, 0, wav.byteLength - 1)), /обрезана/);
});
