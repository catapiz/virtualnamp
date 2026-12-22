/**
 * Ventana de efectos: reverberación, eco, graves, amplitud estéreo, normalizador, karaoke, trémolo
 * y canales; y abajo, opciones de reproducción: transición, velocidad y nivelar volumen.
 */
import { applyPreset, FX_PRESETS, STEREO_FX, type FxState } from "../lib/effects";
import type { Player } from "../lib/player";
import { $, toast } from "./dom";

type Key = keyof FxState;
interface Row {
  key: Key;
  label: string;
  title: string;
  slider?: { fmt: (v: number) => string };
  select?: { prop: "size" | "time" | "speed" | "mode"; opts: Array<[string, string]> };
  /** Título de sección antes de esta fila. */
  group?: string;
  desc?: string;
}

const ROWS: Row[] = [
  { key: "reverb", group: "AMBIENTE", label: "REVERB", title: "Reverberación: como si sonara en un salón", slider: { fmt: pct }, select: { prop: "size", opts: [["cuarto", "Cuarto"], ["sala", "Sala"], ["catedral", "Catedral"]] } },
  { key: "echo", label: "ECO", title: "Eco: repite el sonido unos instantes después", slider: { fmt: pct }, select: { prop: "time", opts: [["corto", "Corto"], ["medio", "Medio"], ["largo", "Largo"]] } },
  { key: "chorus", label: "CORO", title: "Coro: suma una copia que oscila apenas, como varias voces o guitarras a la vez", slider: { fmt: pct }, select: { prop: "speed", opts: [["lento", "Lento"], ["medio", "Medio"], ["rapido", "Rápido"]] } },
  { key: "bass", group: "TONO", label: "GRAVES", title: "Refuerzo de graves", slider: { fmt: (v) => `+${Math.round(v * 12)} dB` } },
  { key: "treble", label: "AGUDOS", title: "Refuerzo de agudos: más brillo y detalle", slider: { fmt: (v) => `+${Math.round(v * 12)} dB` } },
  { key: "distortion", label: "DISTORS.", title: "Distorsión: satura el sonido, como un amplificador al máximo", slider: { fmt: pct } },
  { key: "lofi", label: "RADIO", title: "Sonido de radio antigua, teléfono o disco de vinilo", desc: "Sonido de época", select: { prop: "mode", opts: [["am", "Radio AM"], ["telefono", "Teléfono"], ["vinilo", "Vinilo"]] } },
  { key: "normalize", label: "COMPRES.", title: "Compresor: acerca el volumen de las partes suaves y las fuertes de una canción", desc: "Suaves y fuertes parejas" },
  { key: "wide", group: "ESPACIO", label: "ESTÉREO", title: "Amplía la separación entre izquierda y derecha", slider: { fmt: pct } },
  { key: "karaoke", label: "KARAOKE", title: "Quita la voz (lo que suena en el centro). Funciona mejor con grabaciones de estudio", desc: "Quita la voz" },
  { key: "spin", label: "GIRO 8D", title: "Audio 8D: el sonido da vueltas alrededor de tu cabeza (mejor con audífonos)", slider: { fmt: pct }, select: { prop: "speed", opts: [["lento", "Lento"], ["medio", "Medio"], ["rapido", "Rápido"]] } },
  { key: "tremolo", label: "TRÉMOLO", title: "Trémolo: el volumen sube y baja rítmicamente", slider: { fmt: pct }, select: { prop: "speed", opts: [["lento", "Lento"], ["medio", "Medio"], ["rapido", "Rápido"]] } },
  { key: "channels", label: "CANALES", title: "Mono (los dos lados iguales) o invertir izquierda y derecha", desc: "Mezcla de lados", select: { prop: "mode", opts: [["mono", "Mono"], ["invertir", "Invertir"]] } },
];

function pct(v: number): string {
  return `${Math.round(v * 100)} %`;
}

export function mountFx(p: Player): void {
  const win = $("#win-fx");
  const list = $("#fx-list");
  const toggle = $("#t-fx");

  list.innerHTML = ROWS.map((r) => {
    const sl = r.slider ? `<input type="range" min="0" max="100" step="1" data-k="${r.key}" aria-label="${r.label}" />` : `<span class="fx-desc">${r.desc ?? ""}</span>`;
    const sel = r.select
      ? `<select data-k="${r.key}" data-p="${r.select.prop}" aria-label="${r.label}">${r.select.opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select>`
      : `<span></span>`;
    return `${r.group ? `<div class="fx-sep">${r.group}</div>` : ""}<div class="fx-row" data-row="${r.key}">
      <button class="tog" data-on="${r.key}" title="${r.title}">${r.label}</button>
      ${sl}
      <span class="fx-val" data-v="${r.key}"></span>
      ${sel}
    </div>`;
  }).join("");

  const fx = () => p.settings.fx;
  const update = (key: Key, patch: Record<string, unknown>) => {
    const next = { ...fx(), [key]: { ...fx()[key], ...patch } } as FxState;
    // Amplitud, karaoke y canales usan la misma mezcla estéreo: encender uno apaga los otros.
    if (patch.on === true && (STEREO_FX as readonly string[]).includes(key)) {
      for (const k of STEREO_FX) if (k !== key && next[k].on) next[k] = { ...next[k], on: false } as never;
    }
    p.set("fx", next);
  };
  const setOn = (key: Key, on: boolean) => update(key, { on });

  list.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-on]");
    if (!b) return;
    const key = b.dataset.on as Key;
    const turnOn = !fx()[key].on;
    setOn(key, turnOn);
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
    update(t.dataset.k as Key, { [t.dataset.p!]: t.value, on: true });
  });
  const presets = $<HTMLSelectElement>("#fx-preset");
  presets.innerHTML = `<option value="">Ambientes…</option>${Object.entries(FX_PRESETS)
    .map(([k, v]) => `<option value="${k}">${v.label}</option>`)
    .join("")}`;
  presets.onchange = () => {
    const k = presets.value;
    presets.value = "";
    if (!k) return;
    p.set("fx", applyPreset(fx(), k));
    toast(`Ambiente: ${FX_PRESETS[k].label}`);
  };
  $("#fx-off").onclick = () => {
    const off = Object.fromEntries(Object.entries(fx()).map(([k, v]) => [k, { ...v, on: false }])) as unknown as FxState;
    p.set("fx", off);
    toast("Efectos apagados");
  };
  // Reproducción
  const play = $("#fx-play");
  let lastFade = p.settings.crossfade || 5;
  play.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-play]");
    if (!b) return;
    const k = b.dataset.play;
    if (k === "crossfade") {
      if (p.settings.crossfade) lastFade = p.settings.crossfade;
      p.set("crossfade", p.settings.crossfade ? 0 : lastFade);
    }
    if (k === "speed") p.set("speed", 1);
    if (k === "level") p.set("level", !p.settings.level);
  });
  play.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.pk === "crossfade") p.set("crossfade", Number(t.value));
    if (t.dataset.pk === "speed") p.set("speed", Number(t.value) / 100);
  });

  toggle.onclick = () => p.set("showFx", !p.settings.showFx);
  $("#fx-close").onclick = () => p.set("showFx", false);

  function sync(): void {
    const s = fx();
    for (const r of ROWS) {
      const st = s[r.key] as { on: boolean; amount?: number } & Record<string, unknown>;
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
      if (sel && r.select) sel.value = String(st[r.select.prop] ?? "");
    }
    const st = p.settings;
    const rows: Array<[string, boolean, string, number, number, number]> = [
      ["crossfade", st.crossfade > 0, st.crossfade ? `${st.crossfade} s` : "NO", st.crossfade, 0, 12],
      ["speed", st.speed !== 1, `${st.speed.toFixed(2).replace(".", ",")}×`, Math.round(st.speed * 100), 50, 200],
      ["level", st.level, st.level ? "SÍ" : "NO", 0, 0, 1],
    ];
    for (const [k, on, txt, v, min, max] of rows) {
      play.querySelector(`[data-play=${k}]`)!.classList.toggle("on", on);
      play.querySelector(`[data-row=${k}]`)!.classList.toggle("off", !on);
      play.querySelector<HTMLElement>(`[data-pv=${k}]`)!.textContent = txt;
      const sl = play.querySelector<HTMLInputElement>(`[data-pk=${k}]`);
      if (sl) {
        if (sl.value !== String(v)) sl.value = String(v);
        sl.style.setProperty("--fill", `${((v - min) / (max - min)) * 100}%`);
      }
    }
    const anyOn = Object.values(s).some((v) => v.on);
    toggle.classList.toggle("on", p.settings.showFx || anyOn);
    win.hidden = !p.settings.showFx;
    const blocked = p.engine.compat ? "Con el modo compatible no hay efectos." : p.info?.live && !p.engine.usingGraph ? (p.engine.decode ? "En la app de Mac las radios suenan sin efectos, para que la velocidad sea exacta." : "Esta emisora no permite efectos (su servidor no lo autoriza).") : "";
    $("#fx-note").textContent = blocked;
  }
  p.on("settings", sync);
  p.engine.on("route", sync);
  p.on("track", sync);
  sync();
}

