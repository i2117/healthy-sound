import './style.css';
import './ui/palettes.css';
import { AudioEngine } from './browser/audio-engine.ts';
import { Player } from './browser/player.ts';
import { startRecording } from './browser/recorder.ts';
import { saveWav } from './browser/save.ts';
import { amplitudeToDecibels, readGain } from './core/gain.ts';
import { timecode, TrackView } from './ui/track-view.ts';
import type { TrackId } from './browser/audio-messages.ts';
import type { Recording } from './browser/recorder.ts';
import type { GainMode } from './core/gain.ts';
import type { TrackSummary } from './core/pcm.ts';

const get = <ElementType extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as ElementType;
const button = (id: string) => get<HTMLButtonElement>(id);
const fileInput = get<HTMLInputElement>('audio-file');
const gainInput = get<HTMLInputElement>('gain');
const gainEstimate = get<HTMLOutputElement>('gain-estimate');
const estimateLabel = gainEstimate.querySelector('span')!;
const estimateValue = gainEstimate.querySelector('strong')!;
const fileButton = button('choose-file');
const recordButton = button('record');
const recordLabel = get('record-label');
const recordTime = get('record-time');
const amplifyButton = button('amplify');
const combineButton = button('combine');
const runAllButton = button('run-all');
const pairButton = button('play-pair');
const modeButtons = { number: button('mode-number'), power: button('mode-power') };
const status = get('status');
const sourceLabel = get('source-label');
const engine = new AudioEngine();

const palettePicker = get<HTMLSelectElement>('palette');
const root = document.documentElement;
const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!;
const paletteStorageKey = 'healthy-sound.palette';

function applyPalette(palette: string) {
  root.dataset.palette = palette;
  themeColor.content = getComputedStyle(root).getPropertyValue('--palette-background').trim();
}

try {
  const saved = localStorage.getItem(paletteStorageKey);
  if (saved && Array.from(palettePicker.options).some((option) => option.value === saved)) {
    palettePicker.value = saved;
  }
} catch {
  // The picker can still be used when the browser blocks storage.
}
applyPalette(palettePicker.value);

const tracks = {
  source: new TrackView('source', 'Исходное аудио', get('source-slot')),
  boosted: new TrackView('boosted', 'Усиленное аудио', get('pair-slot')),
  inverted: new TrackView('inverted', 'Усиленное и инвертированное аудио', get('pair-slot')),
  result: new TrackView('result', 'Результат', get('result-slot')),
} satisfies Record<TrackId, TrackView>;
const views = Object.values(tracks);
palettePicker.addEventListener('change', () => {
  const palette = palettePicker.value;
  applyPalette(palette);
  views.forEach((track) => track.redrawWaveform());
  try {
    localStorage.setItem(paletteStorageKey, palette);
  } catch {
    // Keep the active palette for the current page.
  }
});
const exportSuffix: Record<TrackId, string> = {
  source: 'исходное', boosted: 'усиленное', inverted: 'усиленное-инвертированное', result: 'результат',
};

let busy = false;
let gainMode: GainMode = 'power';
let sourceName = '';
let recording: Recording | undefined;
let timer = 0;
let runAfterFileSelection = false;
const remembered: Partial<Record<GainMode, { text: string; value: number }>> = {};
const decimal = new Intl.NumberFormat('ru-RU', { useGrouping: false, maximumSignificantDigits: 17 });
const decibels = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

const player = new Player(engine, (playing, progress) => {
  views.forEach((track) => track.setPlayback(playing.includes(track.id), progress));
  const pairPlaying = playing.length === 2;
  const label = pairPlaying ? 'Остановить обе' : 'Воспроизвести обе';
  const text = pairButton.querySelector('span')!;
  if (text.textContent !== label) {
    text.textContent = label;
    pairButton.querySelector('use')!.setAttribute('href', pairPlaying ? '#icon-stop' : '#icon-play');
  }
});

function setStatus(message = '', kind: 'info' | 'error' = 'info') {
  status.dataset.kind = kind;
  status.textContent = message;
}

function syncControls() {
  const prevented = busy || !!recording;
  fileButton.disabled = prevented;
  recordButton.disabled = busy;
  runAllButton.disabled = prevented;
  gainInput.disabled = prevented;
  modeButtons.number.disabled = prevented;
  modeButtons.power.disabled = prevented;
  amplifyButton.disabled = prevented || !tracks.source.summary;
  combineButton.disabled = pairButton.disabled = prevented || !tracks.boosted.summary;
  for (const track of views) {
    track.play.disabled = track.save.disabled = prevented || !track.summary;
  }
  recordButton.toggleAttribute('data-recording', !!recording);
  recordButton.querySelector('use')!.setAttribute('href', recording ? '#icon-stop' : '#icon-mic');
  recordLabel.textContent = recording ? 'Остановить запись' : 'Записать с микрофона';
  recordTime.hidden = !recording;
}

async function execute(message: string, task: () => Promise<void>) {
  if (busy) return;
  busy = true;
  setStatus(message);
  syncControls();
  try {
    await task();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') setStatus();
    else setStatus(error instanceof Error ? error.message : 'Операция с аудио завершилась ошибкой.', 'error');
  } finally {
    busy = false;
    syncControls();
  }
}

function currentGain(): number {
  const rememberedValue = remembered[gainMode];
  return rememberedValue?.text === gainInput.value
    ? rememberedValue.value : readGain(gainInput.value, gainMode);
}

function updateGainEstimate() {
  let change: number | undefined;
  try {
    change = amplitudeToDecibels(currentGain());
  } catch {
    // Incomplete input has no level estimate.
  }
  const label = change !== undefined && change < 0 ? 'Будет ослаблено на' : 'Будет усилено на';
  const value = change === undefined ? '— дБ' : `${decibels.format(Math.abs(change))} дБ`;
  if (estimateLabel.textContent !== label) estimateLabel.textContent = label;
  if (estimateValue.textContent !== value) estimateValue.textContent = value;
}

function validGain(): number | undefined {
  try {
    const value = currentGain();
    gainInput.removeAttribute('aria-invalid');
    return value;
  } catch (error) {
    gainInput.setAttribute('aria-invalid', 'true');
    gainInput.focus();
    setStatus((error as Error).message, 'error');
    return undefined;
  }
}

function changeMode(mode: GainMode) {
  if (mode === gainMode) return;
  let gain: number;
  try {
    gain = currentGain();
    remembered[gainMode] = { text: gainInput.value, value: gain };
  } catch {
    gain = remembered[gainMode]?.value ?? 10 ** 37;
  }
  gainMode = mode;
  const prior = remembered[mode];
  const text = prior?.value === gain ? prior.text
    : mode === 'power' ? String(Math.log10(gain)).replace('.', ',') : decimal.format(gain);
  remembered[mode] = { text, value: gain };
  gainInput.value = text;
  gainInput.setAttribute('aria-label', mode === 'power'
    ? 'Коэффициент усиления, показатель степени 10' : 'Коэффициент усиления');
  gainInput.removeAttribute('aria-invalid');
  get('gain-prefix').hidden = mode === 'number';
  modeButtons.number.setAttribute('aria-pressed', String(mode === 'number'));
  modeButtons.power.setAttribute('aria-pressed', String(mode === 'power'));
  updateGainEstimate();
  if (status.dataset.kind === 'error') setStatus();
}

function showSource(summary: TrackSummary, name: string) {
  player.stop();
  tracks.source.setSummary(summary);
  tracks.boosted.setSummary(undefined);
  tracks.inverted.setSummary(undefined);
  tracks.result.setSummary(undefined);
  sourceName = name;
  sourceLabel.hidden = false;
  sourceLabel.textContent = name;
  sourceLabel.title = name;
}

async function applyGain(gain: number) {
  player.stop();
  setStatus('Усиливаем и инвертируем аудио…');
  const { boosted, inverted } = await engine.request('amplify', gain);
  tracks.boosted.setSummary(boosted);
  tracks.inverted.setSummary(inverted);
  tracks.result.setSummary(undefined);
}

async function combine() {
  player.stop();
  setStatus('Складываем дорожки…');
  tracks.result.setSummary(await engine.request('combine', null));
}

async function openFile(file: File, gain?: number) {
  await execute('Загружаем аудиодекодер…', async () => {
    const { decodeAudio } = await import('./browser/decoder.ts');
    const wav = await decodeAudio(file, () => setStatus('Декодируем аудиофайл…'));
    const summary = await engine.request('openWav', wav, [wav.buffer]);
    showSource(summary, file.name);
    if (gain !== undefined) {
      await applyGain(gain);
      await combine();
    }
    setStatus();
  });
}

async function finishRecording(current: Recording) {
  await execute('Сохраняем запись в проекте…', async () => {
    try {
      const capture = await current.finish();
      const buffers = capture.chunks.flat().map((samples) => samples.buffer);
      const summary = await engine.request('openRecording', capture, buffers);
      showSource(summary, 'Запись с микрофона');
    } finally {
      clearInterval(timer);
      recording = undefined;
    }
    setStatus();
  });
}

fileButton.addEventListener('click', () => {
  runAfterFileSelection = false;
  fileInput.click();
});
fileInput.addEventListener('cancel', () => { runAfterFileSelection = false; });
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  fileInput.value = '';
  const runAll = runAfterFileSelection;
  runAfterFileSelection = false;
  if (!file || busy || recording) return;
  const gain = runAll ? validGain() : undefined;
  if (!runAll || gain !== undefined) void openFile(file, gain);
});
fileButton.addEventListener('dragover', (event) => {
  if (!event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = busy || recording ? 'none' : 'copy';
  if (!busy && !recording) fileButton.setAttribute('data-dragging', '');
});
fileButton.addEventListener('dragleave', (event) => {
  if (!(event.relatedTarget instanceof Node) || !fileButton.contains(event.relatedTarget)) {
    fileButton.removeAttribute('data-dragging');
  }
});
fileButton.addEventListener('drop', (event) => {
  event.preventDefault();
  fileButton.removeAttribute('data-dragging');
  const file = event.dataTransfer?.files[0];
  if (file && !busy && !recording) void openFile(file);
});

recordButton.addEventListener('click', () => {
  if (recording) {
    void finishRecording(recording);
    return;
  }
  void execute('Запрашиваем доступ к микрофону…', async () => {
    player.stop();
    try {
      recording = await startRecording(() => {
        if (recording) void finishRecording(recording);
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        throw new Error('Браузер не разрешил доступ к микрофону. Проверьте разрешение для этой страницы.');
      }
      if (error instanceof DOMException && error.name === 'NotFoundError') {
        throw new Error('Подключите микрофон, чтобы начать запись.');
      }
      throw error;
    }
    const start = performance.now();
    recordTime.textContent = '0:00';
    timer = window.setInterval(() => {
      recordTime.textContent = timecode((performance.now() - start) / 1000);
    }, 250);
    setStatus('Идёт запись с микрофона.');
  });
});

modeButtons.number.addEventListener('click', () => changeMode('number'));
modeButtons.power.addEventListener('click', () => changeMode('power'));
gainInput.addEventListener('input', () => {
  delete remembered[gainMode];
  if (gainInput.hasAttribute('aria-invalid')) setStatus();
  gainInput.removeAttribute('aria-invalid');
  updateGainEstimate();
});
amplifyButton.addEventListener('click', () => {
  const gain = validGain();
  if (gain !== undefined) void execute('Усиливаем и инвертируем аудио…', async () => {
    await applyGain(gain);
    setStatus();
  });
});
combineButton.addEventListener('click', () => {
  void execute('Складываем дорожки…', async () => {
    await combine();
    setStatus();
  });
});
runAllButton.addEventListener('click', () => {
  const gain = validGain();
  if (gain === undefined) return;
  if (!tracks.source.summary) {
    runAfterFileSelection = true;
    fileInput.click();
    return;
  }
  void execute('Усиливаем и инвертируем аудио…', async () => {
    await applyGain(gain);
    await combine();
    setStatus();
  });
});

function play(ids: TrackId[]) {
  void player.toggle(ids).catch((error: unknown) => {
    setStatus(error instanceof Error ? error.message : 'Ошибка воспроизведения.', 'error');
  });
}

pairButton.addEventListener('click', () => play(['boosted', 'inverted']));
for (const track of views) {
  track.play.addEventListener('click', () => play([track.id]));
  track.save.addEventListener('click', () => {
    const base = sourceName.replace(/\.[^./]+$/, '').trim() || 'audio';
    const filename = `${base} — ${exportSuffix[track.id]}.wav`;
    void execute('Подготавливаем экспорт WAV…', async () => {
      await saveWav(filename, () => engine.request('exportWav', track.id));
      setStatus(`Экспорт готов: ${filename}`);
    });
  });
}

window.addEventListener('pagehide', () => {
  player.stop();
  recording?.dispose();
  recording = undefined;
  clearInterval(timer);
  syncControls();
});
syncControls();
updateGainEstimate();
