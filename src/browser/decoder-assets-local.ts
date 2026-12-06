import coreURL from '@ffmpeg/core?url';
import wasmURL from '@ffmpeg/core/wasm?url';

export async function decoderAssets() {
  return {
    coreURL: new URL(coreURL, location.href).href,
    wasmURL: new URL(wasmURL, location.href).href,
    release: undefined,
  };
}
