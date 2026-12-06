import { FFmpeg } from '@ffmpeg/ffmpeg';

export async function decodeAudio(file: File, onDecoding: () => void): Promise<Uint8Array<ArrayBuffer>> {
  const ffmpeg = new FFmpeg();
  let releaseAssets: (() => void) | undefined;
  try {
    try {
      const assets = import.meta.env.VITE_FFMPEG_CDN === 'true'
        ? await import('./decoder-assets-cdn.ts')
        : await import('./decoder-assets-local.ts');
      const { coreURL, wasmURL, release } = await assets.decoderAssets();
      releaseAssets = release;
      await ffmpeg.load({ coreURL, wasmURL });
    } catch (error) {
      console.error('FFmpeg initialization failed', error);
      throw new Error('Не удалось загрузить аудиодекодер. Проверьте подключение и попробуйте ещё раз.');
    }
    onDecoding();
    await ffmpeg.writeFile('input', new Uint8Array(await file.arrayBuffer()));
    const exitCode = await ffmpeg.exec([
      '-v', 'error', '-xerror', '-i', 'input', '-map', '0:a:0', '-vn', '-map_metadata', '-1',
      '-c:a', 'pcm_f32le', 'decoded.wav',
    ]);
    if (exitCode !== 0) {
      throw new Error('Не удалось прочитать аудио. Проверьте формат и целостность файла.');
    }
    const output = await ffmpeg.readFile('decoded.wav', 'binary');
    if (typeof output === 'string') throw new Error('Декодер вернул некорректный файл.');
    return new Uint8Array(output.buffer as ArrayBuffer, output.byteOffset, output.byteLength);
  } finally {
    ffmpeg.terminate();
    releaseAssets?.();
  }
}
