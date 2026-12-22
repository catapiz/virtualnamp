/** Temporizador para apagar: fila APAGAR en la ventana de efectos e indicador ZZ en la pantalla. */
import type { Player } from "../lib/player";
import { $, toast } from "./dom";

export function mountSleep(p: Player): void {
  const sel = $<HTMLSelectElement>("#sleep-sel");
  const val = $("#sleep-val");
  const tog = $("#sleep-tog");
  const ind = $("#ind-sleep");

  const fmt = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}` : `${Math.ceil(s / 60)} min`);

  function render(): void {
    const left = p.sleepLeft;
    const on = left != null || p.sleepEnd;
    tog.classList.toggle("on", on);
    ind.hidden = !on;
    ind.classList.toggle("on", on);
    val.textContent = left != null ? fmt(left) : p.sleepEnd ? "al final" : "";
    ind.textContent = left != null ? `ZZ ${fmt(left).replace(" min", "'")}` : "ZZ";
    if (!on && sel.value !== "0") sel.value = "0";
  }

  sel.onchange = () => {
    const v = sel.value;
    p.setSleep(v === "end" ? "end" : Number(v));
    if (v === "end") toast("Se apaga al terminar esta canción");
    else if (v !== "0") toast(`La música se apaga en ${sel.selectedOptions[0].textContent?.replace(/^En /, "")}`);
    else toast("Temporizador cancelado");
  };
  tog.onclick = () => {
    if (p.sleepLeft != null || p.sleepEnd) {
      sel.value = "0";
      sel.onchange?.(new Event("change"));
    } else sel.focus();
  };
  p.on("sleep", render);
  render();
}
