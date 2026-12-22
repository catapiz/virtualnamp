/** Documentos legales dentro de la app: aviso de privacidad y licencias de terceros. */
import { renderMarkdown } from "../lib/markdown";
import { ask, toast } from "./dom";

const DOCS = {
  privacidad: { title: "Aviso de privacidad", url: "/legal/privacidad.md" },
  licencias: { title: "Licencias de terceros", url: "/legal/licencias.md" },
  licencia: { title: "Licencia de VirtualNamp (MIT)", url: "/legal/licencia.md" },
} as const;

export type LegalDoc = keyof typeof DOCS;

export async function showLegal(which: LegalDoc): Promise<void> {
  const d = DOCS[which];
  let text: string;
  try {
    const res = await fetch(d.url, { cache: "no-cache" });
    if (!res.ok) throw new Error(String(res.status));
    text = await res.text();
  } catch {
    toast("No se pudo abrir el documento");
    return;
  }
  void ask({
    title: d.title,
    html: `<div class="help"><div class="help-body"><div class="legal-text">${renderMarkdown(text)}</div></div></div>`,
    ok: "Cerrar",
    cancel: false,
    wide: true,
    cls: "help-dlg",
  });
}
