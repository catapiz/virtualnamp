/**
 * Markdown mínimo para mostrar los documentos de la app (privacidad y licencias): títulos,
 * párrafos, listas, tablas, negritas, código y enlaces. Todo el texto se escapa primero, así
 * que el resultado es HTML seguro aunque el documento traiga etiquetas.
 */

function escape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Formato dentro de una línea (sobre texto ya escapado). */
function inline(s: string): string {
  return escape(s)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

export function renderMarkdown(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let para: string[] = [];
  let list: string[] = [];
  let listTag = "ul";
  const flushPara = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list.length) out.push(`<${listTag}>${list.map((l) => `<li>${inline(l)}</li>`).join("")}</${listTag}>`);
    list = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    const li = /^\s*[-*]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+\.\s+(.*)$/.exec(line);
    if (h) {
      flushPara();
      flushList();
      const n = Math.min(4, h[1].length + 1);
      out.push(`<h${n}>${inline(h[2])}</h${n}>`);
    } else if (/^\s*\|.*\|\s*$/.test(line)) {
      flushPara();
      flushList();
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        const cells = lines[i].trim().slice(1, -1).split("|").map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      i--;
      const [head, ...body] = rows;
      out.push(
        `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body
          .map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table>`,
      );
    } else if (li || ol) {
      flushPara();
      const tag = li ? "ul" : "ol";
      if (list.length && tag !== listTag) flushList();
      listTag = tag;
      list.push((li ?? ol)![1]);
    } else if (/^\s+\S/.test(line) && list.length) {
      // Continuación de un elemento de la lista.
      list[list.length - 1] += " " + line.trim();
    } else if (!line.trim()) {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushPara();
  flushList();
  return out.join("\n");
}
