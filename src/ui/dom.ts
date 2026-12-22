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

/**
 * Ventana de diálogo propia (en vez de prompt/confirm del sistema, que algunas vistas web de
 * escritorio no muestran). Con `input` pide un texto; devuelve el texto, "" si solo se aceptó, o
 * null si se canceló.
 */
export function ask(opts: { title: string; text?: string; input?: string; ok?: string; cancel?: string | false; html?: string; wide?: boolean; cls?: string }): Promise<string | null> {
  return new Promise((resolve) => {
    const back = document.createElement("div");
    back.className = "dlg-back";
    const hasInput = opts.input != null;
    back.innerHTML = `<div class="win dlg${opts.wide ? " wide" : ""}${opts.cls ? ` ${opts.cls}` : ""}" role="dialog" aria-modal="true" aria-label="${esc(opts.title)}">
      <header class="titlebar"><span class="grip"></span><span class="wtitle">${esc(opts.title.toUpperCase())}</span><span class="grip"></span></header>
      ${opts.text ? `<p class="dlg-text">${esc(opts.text)}</p>` : ""}
      ${opts.html ?? ""}
      ${hasInput ? `<input class="dlg-input" type="text" maxlength="80" value="${esc(opts.input)}" />` : ""}
      <div class="dlg-btns">
        ${opts.cancel === false ? "" : `<button class="btn-t" data-r="no">${esc(opts.cancel ?? "Cancelar")}</button>`}
        <button class="btn-t primary" data-r="ok">${esc(opts.ok ?? "Aceptar")}</button>
      </div>
    </div>`;
    const input = back.querySelector<HTMLInputElement>(".dlg-input");
    const done = (v: string | null) => {
      back.remove();
      document.removeEventListener("keydown", key, true);
      resolve(v);
    };
    const ok = () => {
      if (input && !input.value.trim()) return input.focus();
      done(input ? input.value.trim() : "");
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        done(null);
      } else if (e.key === "Enter" && (!e.target || (e.target as HTMLElement).tagName !== "BUTTON")) {
        e.preventDefault();
        ok();
      } else e.stopPropagation();
    };
    back.addEventListener("click", (e) => {
      const r = (e.target as HTMLElement).closest<HTMLElement>("[data-r]")?.dataset.r;
      if (r === "ok") ok();
      else if (r === "no" || e.target === back) done(null);
    });
    document.addEventListener("keydown", key, true);
    document.body.append(back);
    (input ?? back.querySelector<HTMLElement>("[data-r=ok]"))!.focus();
    input?.select();
  });
}
