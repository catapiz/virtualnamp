/** Ventana de efectos: reverberación, eco, graves, amplitud estéreo, normalizador y karaoke. */
import type { EchoTime, FxState, RoomSize } from "../lib/effects";
import type { Player } from "../lib/player";
import { $, toast } from "./dom";

type Key = keyof FxState;
interface Row {
  key: Key;
  label: string;
  title: string;
  slider?: { fmt: (v: number) => string };
  select?: { prop: "size" | "time"; opts: Array<[string, string]> };
}

const ROWS: Row[] = [
  { key: "reverb", label: "REVERB", title: "Reverberación: como si sonara en un salón", slider: { fmt: pct }, select: { prop: "size", opts: [["cuarto", "Cuarto"], ["sala", "Sala"], ["catedral", "Catedral"]] } },
  { key: "echo", label: "ECO", title: "Eco: repite el sonido unos instantes después", slider: { fmt: pct }, select: { prop: "time", opts: [["corto", "Corto"], ["medio", "Medio"], ["largo", "Largo"]] } },
  { key: "bass", label: "GRAVES", title: "Refuerzo de graves", slider: { fmt: (v) => `+${Math.round(v * 12)} dB` } },
  { key: "wide", label: "ESTÉREO", title: "Amplía la separación entre izquierda y derecha", slider: { fmt: pct } },
  { key: "normalize", label: "NIVEL", title: "Normalizador: iguala el volumen entre partes suaves y fuertes" },
  { key: "karaoke", label: "KARAOKE", title: "Quita la voz (lo que suena en el centro). Funciona mejor con grabaciones de estudio" },
];

function pct(v: number): string {
  return `${Math.round(v * 100)} %`;
}

export function mountFx(p: Player): void {
  const win = $("#win-fx");
  const list = $("#fx-list");
  const toggle = $("#t-fx");

  list.innerHTML = ROWS.map((r) => {
    const sl = r.slider ? `<input type="range" min="0" max="100" step="1" data-k="${r.key}" aria-label="${r.label}" />` : `<span class="fx-desc">${r.key === "normalize" ? "Iguala el volumen" : "Quita la voz"}</span>`;
    const sel = r.select
      ? `<select data-k="${r.key}" data-p="${r.select.prop}" aria-label="${r.label}">${r.select.opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select>`
      : `<span></span>`;
    return `<div class="fx-row" data-row="${r.key}">
      <button class="tog" data-on="${r.key}" title="${r.title}">${r.label}</button>
      ${sl}
      <span class="fx-val" data-v="${r.key}"></span>
      ${sel}
    </div>`;
  }).join("");

  const fx = () => p.settings.fx;
  const update = (key: Key, patch: Record<string, unknown>) => p.set("fx", { ...fx(), [key]: { ...fx()[key], ...patch } } as FxState);

  list.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-on]");
    if (!b) return;
    const key = b.dataset.on as Key;
    const turnOn = !fx()[key].on;
    // Karaoke y amplitud estéreo usan la misma mezcla: encender uno apaga el otro.
    if (turnOn && key === "karaoke" && fx().wide.on) p.set("fx", { ...fx(), wide: { ...fx().wide, on: false } });
    if (turnOn && key === "wide" && fx().karaoke.on) p.set("fx", { ...fx(), karaoke: { on: false } });
    update(key, { on: turnOn });
  });
  list.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.type !== "range") return;
    const key = t.dataset.k as Key;
    // Mover el deslizador enciende el efecto.
    update(key, { amount: Number(t.value) / 100, on: true });
  });
  list.addEventListener("change", (e) => {
    const t = e.target as HTMLSelectElement;
    if (t.tagName !== "SELECT") return;
    update(t.dataset.k as Key, { [t.dataset.p!]: t.value as RoomSize | EchoTime, on: true });
  });
  $("#fx-off").onclick = () => {
    const off = Object.fromEntries(Object.entries(fx()).map(([k, v]) => [k, { ...v, on: false }])) as unknown as FxState;
    p.set("fx", off);
    toast("Efectos apagados");
  };
  toggle.onclick = () => p.set("showFx", !p.settings.showFx);
  $("#fx-close").onclick = () => p.set("showFx", false);

  function sync(): void {
    const s = fx();
    for (const r of ROWS) {
      const st = s[r.key] as { on: boolean; amount?: number; size?: string; time?: string };
      list.querySelector(`[data-on=${r.key}]`)!.classList.toggle("on", st.on);
      list.querySelector(`[data-row=${r.key}]`)!.classList.toggle("off", !st.on);
      const sl = list.querySelector<HTMLInputElement>(`input[data-k=${r.key}]`);
      if (sl && st.amount != null) {
        const v = String(Math.round(st.amount * 100));
        if (sl.value !== v) sl.value = v;
        sl.style.setProperty("--fill", `${v}%`);
      }
      const val = list.querySelector<HTMLElement>(`[data-v=${r.key}]`)!;
      val.textContent = r.slider && st.amount != null ? r.slider.fmt(st.amount) : st.on ? "SÍ" : "NO";
      const sel = list.querySelector<HTMLSelectElement>(`select[data-k=${r.key}]`);
      if (sel) sel.value = String(st.size ?? st.time ?? "");
    }
    const anyOn = Object.values(s).some((v) => v.on);
    toggle.classList.toggle("on", p.settings.showFx || anyOn);
    win.hidden = !p.settings.showFx;
    const blocked = p.engine.compat ? "Con el modo compatible no hay efectos." : p.info?.live && !p.engine.usingGraph ? "Esta emisora no permite efectos (su servidor no lo autoriza)." : "";
    $("#fx-note").textContent = blocked;
  }
  p.on("settings", sync);
  p.engine.on("route", sync);
  p.on("track", sync);
  sync();
}

