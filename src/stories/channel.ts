// manager/preview 共通のイベントチャネル。React に依存しない。
type Listener = (...args: unknown[]) => void;

export class StoryChannel {
  private listeners = new Map<string, Set<Listener>>();
  private lastValues = new Map<string, unknown>();

  on(event: string, listener: Listener): () => void {
    const set = this.listeners.get(event) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(event, set);
    return () => this.off(event, listener);
  }

  once(event: string, listener: Listener): () => void {
    const wrapped: Listener = (...args) => {
      this.off(event, wrapped);
      listener(...args);
    };
    return this.on(event, wrapped);
  }

  off(event: string, listener: Listener): void {
    this.listeners.get(event)?.delete(listener);
  }

  removeListener(event: string, listener: Listener): void {
    this.off(event, listener);
  }

  removeAllListeners(event?: string): void {
    if (event) this.listeners.delete(event);
    else this.listeners.clear();
  }

  emit(event: string, ...args: unknown[]): void {
    this.lastValues.set(event, args);
    for (const listener of [...(this.listeners.get(event) ?? [])]) listener(...args);
  }

  last(event: string): unknown {
    return this.lastValues.get(event);
  }

  eventNames(): string[] {
    return [...this.listeners.keys()];
  }
}

export const channel = new StoryChannel();
