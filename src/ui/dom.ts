export function $<T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`No existe ${sel}`);
  return el;
}

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
}

export function toast(msg: string, ms = 3200): void {
  const box = document.getElementById("toasts");
  if (!box) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  box.append(el);
  while (box.children.length > 3) box.firstElementChild?.remove();
  setTimeout(() => el.remove(), ms);
}

export function download(name: string, text: string, mime = "application/json"): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Abre un <input type=file> oculto y devuelve lo elegido. */
export function pickFiles(input: HTMLInputElement): Promise<File[]> {
  return new Promise((resolve) => {
    input.value = "";
    const done = () => {
      input.removeEventListener("change", done);
      resolve([...(input.files ?? [])]);
    };
    input.addEventListener("change", done);
    input.click();
  });
}

/** Rellena el fondo de un range hasta su valor (Chrome no lo hace solo). */
export function paintRange(r: HTMLInputElement): void {
  const min = Number(r.min || 0);
  const max = Number(r.max || 100);
  const pct = ((Number(r.value) - min) / (max - min || 1)) * 100;
  r.style.setProperty("--fill", `${pct}%`);
}

export const isTouch = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
