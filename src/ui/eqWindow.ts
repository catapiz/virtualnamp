/** Ventana del ecualizador: preamplificador, 10 bandas, preajustes y curva de respuesta. */
import { EQ_BANDS, EQ_LABELS, EQ_MAX_DB, EQ_PRESETS, type EqState } from "../lib/eq";
import type { Player } from "../lib/player";
import { $, esc } from "./dom";

export function mountEq(p: Player): () => void {
  const box = $("#eq-sliders");
  const preset = $<HTMLSelectElement>("#eq-preset");
  const onBtn = $("#eq-on");
  const curve = $<HTMLCanvasElement>("#eq-curve");

  preset.innerHTML =
    `<option value="Personalizado">Personalizado</option>` +
    Object.keys(EQ_PRESETS)
      .map((n) => `<option value="${esc(n)}">${esc(n)}</option>`)
      .join("");

  const slider = (label: string, cls = "") =>
    `<label class="eq-band ${cls}"><input type="range" min="-${EQ_MAX_DB}" max="${EQ_MAX_DB}" step="0.5" aria-label="${label}" /><span>${label}</span></label>`;
  box.innerHTML =
    slider("PRE", "pre") +
    `<span class="eq-scale" aria-hidden="true"><i>+12 db</i><i>+0 db</i><i>-12 db</i></span>` +
    EQ_LABELS.map((l) => slider(l)).join("");
  if (!verticalRangeSupported()) document.body.classList.add("eq-rot");
  const inputs = [...box.querySelectorAll<HTMLInputElement>("input")];
  const [pre, ...bands] = inputs;

  const current = (): EqState => ({ ...p.settings.eq, bands: [...p.settings.eq.bands] });
  const apply = (eq: EqState) => {
    p.set("eq", eq);
    sync();
  };

  /** Color de cada barra según su valor (verde abajo, amarillo al centro, rojo arriba). */
  const tint = (el: HTMLInputElement) => {
    const v = (Number(el.value) + EQ_MAX_DB) / (2 * EQ_MAX_DB);
    el.style.setProperty("--eqc", `hsl(${Math.round(120 - v * 120)} 85% ${42 + Math.round(Math.sin(v * Math.PI) * 8)}%)`);
  };

  pre.oninput = () => apply({ ...current(), preamp: Number(pre.value) });
  bands.forEach((b, i) => {
    b.oninput = () => {
      const eq = current();
      eq.bands[i] = Number(b.value);
      eq.preset = "Personalizado";
      apply(eq);
    };
    b.ondblclick = () => {
      const eq = current();
      eq.bands[i] = 0;
      eq.preset = "Personalizado";
      apply(eq);
    };
  });
  preset.onchange = () => {
    const vals = EQ_PRESETS[preset.value];
    if (vals) apply({ ...current(), bands: [...vals], preset: preset.value, enabled: true });
  };
  onBtn.onclick = () => apply({ ...current(), enabled: !p.settings.eq.enabled });
  $("#eq-reset").onclick = () => apply({ ...current(), bands: [...EQ_PRESETS.Plano], preamp: 0, preset: "Plano" });
  $("#eq-close").onclick = () => p.set("showEq", false);

  function sync(): void {
    const eq = p.settings.eq;
    pre.value = String(eq.preamp);
    bands.forEach((b, i) => (b.value = String(eq.bands[i])));
    inputs.forEach(tint);
    preset.value = EQ_PRESETS[eq.preset] ? eq.preset : "Personalizado";
    onBtn.classList.toggle("on", eq.enabled);
    drawCurve();
    // Los filtros cambian suavemente (~30 ms): se redibuja cuando ya llegaron al valor nuevo.
    clearTimeout(redraw);
    redraw = window.setTimeout(drawCurve, 150);
  }
  let redraw = 0;

  function drawCurve(): void {
    const ctx = curve.getContext("2d");
    if (!ctx || curve.offsetParent === null) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = curve.clientWidth;
    const h = curve.clientHeight;
    curve.width = w * dpr;
    curve.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cs = getComputedStyle(document.body);
    const color = cs.getPropertyValue("--lcd").trim();
    const dim = cs.getPropertyValue("--lcd-dim").trim();
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = dim;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    const eq = p.settings.eq;
    const n = Math.max(2, Math.floor(w));
    const freqs = new Float32Array(n);
    for (let i = 0; i < n; i++) freqs[i] = 30 * Math.pow(18000 / 30, i / (n - 1));
    let db = p.engine.response(freqs);
    if (!db) {
      // Sin Web Audio todavía: se interpola entre bandas para la vista previa.
      db = new Float32Array(n);
      const logs = EQ_BANDS.map((f) => Math.log(f));
      for (let i = 0; i < n; i++) {
        const lf = Math.log(freqs[i]);
        let k = logs.findIndex((l) => l >= lf);
        if (k <= 0) db[i] = eq.bands[k === 0 ? 0 : eq.bands.length - 1];
        else {
          const t = (lf - logs[k - 1]) / (logs[k] - logs[k - 1]);
          db[i] = eq.bands[k - 1] + (eq.bands[k] - eq.bands[k - 1]) * t;
        }
      }
    }
    ctx.strokeStyle = eq.enabled ? color : dim;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const v = eq.enabled ? db[i] + eq.preamp : 0;
      const y = h / 2 - (Math.max(-18, Math.min(18, v)) / 18) * (h / 2 - 2);
      if (i === 0) ctx.moveTo(i, y);
      else ctx.lineTo(i, y);
    }
    ctx.stroke();
  }

  new ResizeObserver(() => drawCurve()).observe(curve);
  p.engine.on("route", () => drawCurve());
  sync();
  return sync;
}

/** ¿El motor gira los deslizadores con writing-mode? (WebKit antiguo no: se giran con CSS). */
function verticalRangeSupported(): boolean {
  const probe = document.createElement("input");
  probe.type = "range";
  probe.style.cssText = "position:absolute;visibility:hidden;writing-mode:vertical-lr";
  document.body.appendChild(probe);
  const ok = probe.offsetHeight > probe.offsetWidth;
  probe.remove();
  return ok;
}
