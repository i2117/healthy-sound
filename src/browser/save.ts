type SavePicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle>;

export async function saveWav(name: string, load: () => Promise<ArrayBuffer>): Promise<void> {
  const browser = window as Window & { showSaveFilePicker?: SavePicker };
  if (typeof browser.showSaveFilePicker === 'function') {
    const handle = await browser.showSaveFilePicker({
      suggestedName: name,
      types: [{ description: 'WAV 32-bit float', accept: { 'audio/wav': ['.wav'] } }],
    });
    const content = await load();
    const file = await handle.createWritable();
    try {
      await file.write(content);
      await file.close();
    } catch (error) {
      await file.abort().catch(() => undefined);
      throw error;
    }
    return;
  }

  const url = URL.createObjectURL(new Blob([await load()], { type: 'audio/wav' }));
  const link = document.createElement('a');
  link.download = name;
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
