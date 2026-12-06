export type GainMode = 'number' | 'power';

const numeric = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i;
const explicitPower = /^10\s*\^\s*/;

export function amplitudeToDecibels(amplitude: number): number {
  return 20 * Math.log10(amplitude);
}

export function readGain(raw: string, mode: GainMode): number {
  const text = raw.trim().replace('−', '-');
  const asPower = mode === 'power' || explicitPower.test(text);
  const digits = text.replace(explicitPower, '');
  const value = numeric.test(digits) ? Number(digits.replace(',', '.')) : NaN;
  const gain = asPower ? 10 ** value : value;
  if (!Number.isFinite(gain) || gain <= 0) {
    throw new Error('Введите конечный коэффициент больше нуля.');
  }
  return gain;
}
