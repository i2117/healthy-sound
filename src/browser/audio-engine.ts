import type { AudioAction, AudioActions, AudioResponse } from './audio-messages.ts';

export class AudioEngine {
  private worker = new Worker(new URL('./audio-worker.ts', import.meta.url), { type: 'module' });
  private pending = new Map<number, (reply: AudioResponse) => void>();
  private nextId = 0;
  private failure: string | undefined;

  constructor() {
    this.worker.addEventListener('message', ({ data }: MessageEvent<AudioResponse>) => {
      this.pending.get(data.id)?.(data);
      this.pending.delete(data.id);
    });
    this.worker.addEventListener('error', () => {
      this.failure = 'Модуль обработки аудио остановился. Перезагрузите страницу.';
      for (const [id, reply] of this.pending) reply({ id, error: this.failure });
      this.pending.clear();
    });
  }

  request<Action extends AudioAction>(
    action: Action,
    input: AudioActions[Action]['input'],
    transfer: Transferable[] = [],
  ): Promise<AudioActions[Action]['output']> {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      if (this.failure) {
        reject(new Error(this.failure));
        return;
      }
      this.pending.set(id, (reply) => {
        if ('error' in reply) reject(new Error(reply.error));
        else resolve(reply.output as AudioActions[Action]['output']);
      });
      try {
        this.worker.postMessage({ id, action, input }, transfer);
      } catch (error) {
        this.pending.delete(id);
        reject(error);
      }
    });
  }
}
