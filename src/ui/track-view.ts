import { amplitudeToDecibels } from '../core/gain.ts';
import type { TrackSummary } from '../core/pcm.ts';
import type { TrackId } from '../browser/audio-messages.ts';

const number = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 6 });
const scientific = new Intl.NumberFormat('ru-RU', { notation: 'scientific', maximumSignificantDigits: 6 });
const decibels = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });

export function timecode(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function plot(canvas: HTMLCanvasElement, summary: TrackSummary | undefined) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.scale(ratio, ratio);

  const style = getComputedStyle(canvas);
  context.strokeStyle = style.getPropertyValue('--wave-grid').trim();
  context.lineWidth = 1;
  context.beginPath();
  for (let step = 1; step < 8; step++) {
    const x = Math.floor(width * step / 8) + 0.5;
    context.moveTo(x, 0);
    context.lineTo(x, height);
  }
  context.stroke();

  const laneCount = summary?.wave.length ?? 1;
  const laneHeight = height / laneCount;
  const color = style.color;
  for (let index = 0; index < laneCount; index++) {
    const lane = summary?.wave[index];
    const center = Math.floor((index + 0.5) * laneHeight) + 0.5;
    context.strokeStyle = summary?.peak === 0 ? color : style.getPropertyValue('--wave-axis').trim();
    context.beginPath();
    context.moveTo(0, center);
    context.lineTo(width, center);
    context.stroke();
    if (!lane || !summary?.peak) continue;

    const count = lane.low.length;
    const range = laneHeight * 0.44;
    context.strokeStyle = color;
    context.lineWidth = Math.min(2, Math.max(1, width / count));
    context.beginPath();
    for (let bucket = 0; bucket < count; bucket++) {
      const x = (bucket + 0.5) * width / count;
      const top = center - lane.high[bucket] / summary.peak * range;
      const bottom = center - lane.low[bucket] / summary.peak * range;
      context.moveTo(x, top);
      context.lineTo(x, Math.max(top + 1, bottom));
    }
    context.stroke();
  }
}

export class TrackView {
  readonly article: HTMLElement;
  readonly play: HTMLButtonElement;
  readonly save: HTMLButtonElement;
  private rms: HTMLOutputElement;
  private level: HTMLOutputElement;
  private canvas: HTMLCanvasElement;
  private time: HTMLElement;
  private format: HTMLElement;
  private playhead: HTMLElement;
  private playbackActive = false;
  summary?: TrackSummary;

  constructor(readonly id: TrackId, readonly title: string, parent: HTMLElement) {
    const template = document.querySelector<HTMLTemplateElement>('#track-template')!;
    this.article = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
    this.article.dataset.track = id;
    this.article.querySelector('h3')!.textContent = title;
    this.rms = this.article.querySelector('.track-rms')!;
    this.level = this.article.querySelector('.track-level')!;
    this.canvas = this.article.querySelector('canvas')!;
    this.time = this.article.querySelector('.track-time')!;
    this.format = this.article.querySelector('.track-format')!;
    this.playhead = this.article.querySelector('.playhead')!;
    this.play = this.article.querySelector('.play')!;
    this.save = this.article.querySelector('.save')!;
    this.play.title = `Воспроизвести: ${this.title}`;
    this.play.setAttribute('aria-label', this.play.title);
    this.save.title = `Сохранить WAV: ${title}`;
    this.save.setAttribute('aria-label', this.save.title);
    this.rms.setAttribute('aria-label', `RMS: ${title}`);
    this.level.setAttribute('aria-label', `Уровень RMS в дБFS · ${title}`);
    parent.append(this.article);
    const observer = new ResizeObserver(() => this.redrawWaveform());
    observer.observe(this.canvas);
    this.setSummary(undefined);
  }

  setSummary(summary: TrackSummary | undefined): void {
    this.summary = summary;
    const rms = summary?.rms ?? 0;
    this.rms.textContent = summary ? (rms !== 0 && (rms >= 10_000 || rms < 0.001)
      ? scientific.format(rms)
      : number.format(rms)) : '—';
    this.rms.title = summary ? String(rms) : '';
    const level = amplitudeToDecibels(rms);
    this.level.textContent = summary ? (rms === 0 ? '−∞' : decibels.format(level)) : '—';
    this.level.title = summary ? `${this.level.textContent} дБFS` : '';
    const channels = summary?.channelCount === 1 ? 'моно' : summary?.channelCount === 2 ? 'стерео'
      : `${summary?.channelCount} кан.`;
    this.format.textContent = summary ? `${number.format(summary.sampleRate / 1000)} кГц · ${channels}` : '';
    this.format.title = this.format.textContent;
    const caption = summary ? `Осциллограмма «${this.title}»` : `«${this.title}» пока отсутствует`;
    this.canvas.setAttribute('aria-label', caption);
    this.canvas.title = summary ? `${caption}. Пиковая амплитуда ±${scientific.format(summary.peak)}` : caption;
    this.setPlayback(false, 0);
    this.redrawWaveform();
  }

  redrawWaveform(): void {
    plot(this.canvas, this.summary);
  }

  setPlayback(active: boolean, progress: number): void {
    if (active !== this.playbackActive) {
      this.playbackActive = active;
      this.play.title = `${active ? 'Остановить' : 'Воспроизвести'}: ${this.title}`;
      this.play.setAttribute('aria-label', this.play.title);
      this.play.querySelector('use')!.setAttribute('href', active ? '#icon-stop' : '#icon-play');
      this.playhead.hidden = !active;
    }
    const summary = this.summary;
    const duration = summary ? summary.frames / summary.sampleRate : 0;
    const time = summary ? (active ? `${timecode(duration * progress)} / ${timecode(duration)}` : timecode(duration)) : '—';
    if (this.time.textContent !== time) this.time.textContent = time;
    if (active) this.playhead.style.left = `${progress * 100}%`;
  }
}
