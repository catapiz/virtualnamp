/**
 * Lista virtual: solo dibuja las filas visibles, así una biblioteca de miles de canciones
 * se mueve con fluidez también en el móvil.
 */
export class VirtualList<T> {
  private items: T[] = [];
  private spacer: HTMLDivElement;
  private win: HTMLDivElement;
  private rowH = 26;
  private first = -1;
  private last = -1;
  private raf = 0;
  private emptyHtml = "";

  constructor(
    private box: HTMLElement,
    private render: (item: T, index: number) => string,
  ) {
    this.spacer = document.createElement("div");
    this.spacer.className = "vl-spacer";
    this.win = document.createElement("div");
    this.win.className = "vl-window";
    this.spacer.append(this.win);
    box.append(this.spacer);
    box.addEventListener("scroll", () => this.schedule(), { passive: true });
    new ResizeObserver(() => {
      this.measure();
      this.draw(true);
    }).observe(box);
    this.measure();
  }

  private measure(): void {
    const v = parseFloat(getComputedStyle(this.box).getPropertyValue("--row-h"));
    if (v > 0) this.rowH = v;
  }

  get length(): number {
    return this.items.length;
  }

  setEmpty(html: string): void {
    this.emptyHtml = html;
  }

  setItems(items: T[]): void {
    this.items = items;
    this.draw(true);
  }

  /** Vuelve a dibujar las filas visibles (p. ej. cambió la pista actual). */
  refresh(): void {
    this.draw(true);
  }

  scrollToIndex(i: number): void {
    if (i < 0) return;
    const top = i * this.rowH;
    const h = this.box.clientHeight;
    if (top < this.box.scrollTop || top + this.rowH > this.box.scrollTop + h) {
      this.box.scrollTop = Math.max(0, top - h / 2 + this.rowH / 2);
    }
  }

  private schedule(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.draw(false);
    });
  }

  private draw(force: boolean): void {
    const n = this.items.length;
    if (!n) {
      this.spacer.style.height = "auto";
      this.win.style.transform = "";
      this.win.innerHTML = this.emptyHtml;
      this.first = this.last = -1;
      return;
    }
    this.spacer.style.height = `${n * this.rowH}px`;
    const h = this.box.clientHeight || 400;
    const over = 8;
    const first = Math.max(0, Math.floor(this.box.scrollTop / this.rowH) - over);
    const last = Math.min(n, Math.ceil((this.box.scrollTop + h) / this.rowH) + over);
    if (!force && first === this.first && last === this.last) return;
    this.first = first;
    this.last = last;
    let html = "";
    for (let i = first; i < last; i++) html += this.render(this.items[i], i);
    this.win.style.transform = `translateY(${first * this.rowH}px)`;
    this.win.innerHTML = html;
  }
}
