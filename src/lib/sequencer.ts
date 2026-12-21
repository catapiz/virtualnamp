/** Orden de reproducción: siguiente/anterior con aleatorio y repetición. Lógica pura. */

export type RepeatMode = "off" | "all" | "one";

export class Sequencer {
  private ids: string[] = [];
  private order: number[] = [];
  private pos = -1;
  shuffle = false;
  repeat: RepeatMode = "off";

  constructor(private random: () => number = Math.random) {}

  get list(): readonly string[] {
    return this.ids;
  }

  current(): string | undefined {
    return this.pos >= 0 ? this.ids[this.order[this.pos]] : undefined;
  }

  /** Cambia la lista conservando la pista actual si sigue en ella. */
  setList(ids: string[], currentId?: string): void {
    this.ids = [...ids];
    const idx = currentId != null ? this.ids.indexOf(currentId) : -1;
    this.rebuild(idx);
  }

  setShuffle(on: boolean): void {
    if (this.shuffle === on) return;
    this.shuffle = on;
    const cur = this.pos >= 0 ? this.order[this.pos] : -1;
    this.rebuild(cur);
  }

  /** Salta a una pista elegida por el usuario. */
  jumpTo(id: string): boolean {
    const idx = this.ids.indexOf(id);
    if (idx < 0) return false;
    if (this.shuffle) this.rebuild(idx);
    else this.pos = idx;
    return true;
  }

  /**
   * Siguiente pista. `auto` = terminó la anterior (respeta "repetir una" y el fin de la lista);
   * manual = botón siguiente (siempre avanza y da la vuelta).
   */
  next(auto = false): string | undefined {
    const n = this.ids.length;
    if (n === 0) return undefined;
    if (this.pos < 0) {
      this.pos = 0;
      return this.current();
    }
    if (auto && this.repeat === "one") return this.current();
    if (this.pos + 1 < n) {
      this.pos++;
      return this.current();
    }
    if (auto && this.repeat === "off") return undefined;
    if (this.shuffle) {
      const last = this.order[this.pos];
      this.order = this.shuffled(n);
      // Evita repetir justo la misma pista al barajar de nuevo.
      if (n > 1 && this.order[0] === last) [this.order[0], this.order[1]] = [this.order[1], this.order[0]];
    }
    this.pos = 0;
    return this.current();
  }

  /** true si `next(auto)` daría una pista (sin avanzar). */
  hasNext(auto = false): boolean {
    const n = this.ids.length;
    if (n === 0) return false;
    if (this.pos < 0 || (auto && this.repeat === "one") || this.pos + 1 < n) return true;
    return !(auto && this.repeat === "off");
  }

  prev(): string | undefined {
    const n = this.ids.length;
    if (n === 0) return undefined;
    if (this.pos <= 0) {
      this.pos = this.shuffle ? 0 : n - 1;
      return this.current();
    }
    this.pos--;
    return this.current();
  }

  private rebuild(currentIdx: number): void {
    const n = this.ids.length;
    if (!this.shuffle) {
      this.order = Array.from({ length: n }, (_, i) => i);
      this.pos = currentIdx;
      return;
    }
    const rest = this.shuffled(n).filter((i) => i !== currentIdx);
    this.order = currentIdx >= 0 ? [currentIdx, ...rest] : rest;
    this.pos = currentIdx >= 0 ? 0 : -1;
  }

  private shuffled(n: number): number[] {
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
}
