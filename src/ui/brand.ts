import brandUrl from './brand.png';

const logo = document.querySelector<HTMLImageElement>('.brand-mark')!;
const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')!;
const original = new Image();
original.src = brandUrl;
const raster = original.decode().then(() => {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = Math.round(canvas.width * original.naturalHeight / original.naturalWidth);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.imageSmoothingQuality = 'high';
  context.drawImage(original, 0, 0, canvas.width, canvas.height);
  return { context, source: context.getImageData(0, 0, canvas.width, canvas.height) };
}).catch(() => null);
const variants = new Map([['clear-sky', brandUrl]]);
let activePalette = '';

function showBrand(url: string): void {
  logo.src = url;
  favicon.href = url;
}

function paletteColor(styles: CSSStyleDeclaration, name: string): number[] {
  const hex = styles.getPropertyValue(name).trim();
  return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
}

export function updateBrand(styles: CSSStyleDeclaration, id: string): void {
  activePalette = id;
  const cached = variants.get(id);
  if (cached) {
    showBrand(cached);
    return;
  }

  const [dark, middle, light] = ['--palette-text', '--palette-primary', '--palette-background']
    .map((name) => paletteColor(styles, name));
  void raster.then((image) => {
    if (!image || activePalette !== id) return;
    const { context, source } = image;
    const output = recolor(source, dark, middle, light);
    context.putImageData(output, 0, 0);
    const url = context.canvas.toDataURL('image/png');
    variants.set(id, url);
    showBrand(url);
  });
}

function recolor(source: ImageData, dark: number[], middle: number[], light: number[]): ImageData {
  const output = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height);
  const pixels = output.data;
  for (let offset = 0; offset < pixels.length; offset += 4) {
    if (pixels[offset + 3] === 0) continue;
    const brightness = 0.30 * pixels[offset] + 0.59 * pixels[offset + 1] + 0.11 * pixels[offset + 2];
    const low = brightness < 133;
    const start = low ? dark : middle;
    const end = low ? middle : light;
    const mix = low ? Math.max(0, (brightness - 35) / 98) : Math.min(1, (brightness - 133) / 111);
    for (let channel = 0; channel < 3; channel++) {
      pixels[offset + channel] = start[channel] + mix * (end[channel] - start[channel]);
    }
  }
  return output;
}
