const packageRoot = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm';

async function load(filename: string, integrity: string): Promise<Blob> {
  const response = await fetch(`${packageRoot}/${filename}`, { integrity, credentials: 'omit' });
  if (!response.ok) throw new Error(`FFmpeg asset returned HTTP ${response.status}`);
  return response.blob();
}

export async function decoderAssets() {
  const [script, wasm] = await Promise.all([
    load('ffmpeg-core.js', 'sha384-9KlAmgHu5wDqdgQvFhQGZOtKdCwGcMppDhM/kBkUpZ5LS7KGuAHbE+NgtJQEf84i'),
    load('ffmpeg-core.wasm', 'sha384-U1VDhkPYrM3wTCT4/vjSpSsKqG/UjljYrYCI4hBSJ02svbCkxuCi6U6u/peg5vpW'),
  ]);
  const coreURL = URL.createObjectURL(script);
  const wasmURL = URL.createObjectURL(wasm);
  return {
    coreURL,
    wasmURL,
    release() {
      URL.revokeObjectURL(coreURL);
      URL.revokeObjectURL(wasmURL);
    },
  };
}
