export class Emitter<E extends Record<string, unknown>> {
  private map: { [K in keyof E]?: Set<(v: E[K]) => void> } = {};

  on<K extends keyof E>(ev: K, fn: (v: E[K]) => void): () => void {
    const s = (this.map[ev] ??= new Set());
    s.add(fn);
    return () => s.delete(fn);
  }

  emit<K extends keyof E>(ev: K, v: E[K]): void {
    this.map[ev]?.forEach((fn) => fn(v));
  }
}
