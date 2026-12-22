import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./markdown";

describe("markdown de los documentos", () => {
  it("títulos, párrafos, listas y formato", () => {
    const html = renderMarkdown("# Aviso\n\nTexto **fuerte** y `código`\nsigue.\n\n- uno\n  dos\n- tres\n\n1. a\n2. b");
    expect(html).toContain("<h2>Aviso</h2>");
    expect(html).toContain("<p>Texto <b>fuerte</b> y <code>código</code> sigue.</p>");
    expect(html).toContain("<ul><li>uno dos</li><li>tres</li></ul>");
    expect(html).toContain("<ol><li>a</li><li>b</li></ol>");
  });

  it("tablas y enlaces", () => {
    const html = renderMarkdown("| A | B |\n|---|---|\n| 1 | [web](https://example.com) |");
    expect(html).toBe('<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td><a href="https://example.com" target="_blank" rel="noopener noreferrer">web</a></td></tr></tbody></table>');
  });

  it("escapa el HTML del documento", () => {
    const html = renderMarkdown('<script>alert(1)</script> [x](javascript:alert(1)) "a"');
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('href="javascript');
    expect(html).toContain("&lt;script&gt;");
  });
});
