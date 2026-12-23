const svg = (d: string) => `<svg class="ic-vec" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

/**
 * Íconos de píxeles para la piel Clásica, dibujados aquí. Cada figura es un mapa de puntos
 * ("#" = lleno); el sombreado grabado se calcula solo: borde superior/izquierdo oscuro,
 * borde inferior/derecho claro y relleno medio. Se dibujan con rectángulos nítidos.
 */
function pixel(rows: string[]): string {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const on = (x: number, y: number) => y >= 0 && y < h && rows[y][x] === "#";
  const rects: string[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!on(x, y)) continue;
      const cls = !on(x, y - 1) || !on(x - 1, y) ? "d" : !on(x, y + 1) || !on(x + 1, y) ? "l" : "f";
      rects.push(`<rect class="${cls}" x="${x}" y="${y}" width="1" height="1"/>`);
    }
  return `<svg class="ic-pix" viewBox="0 0 ${w} ${h}" width="${w * 2}" height="${h * 2}" shape-rendering="crispEdges" aria-hidden="true">${rects.join("")}</svg>`;
}

const PIX = {
  prev: pixel([
    "###......###",
    "###.....####",
    "###....#####",
    "###...######",
    "###..#######",
    "###.########",
    "###..#######",
    "###...######",
    "###....#####",
    "###.....####",
    "###......###",
  ]),
  play: pixel([
    "###.......",
    "#####.....",
    "######....",
    "#######...",
    "########..",
    "##########",
    "########..",
    "#######...",
    "######....",
    "#####.....",
    "###.......",
  ]),
  pause: pixel(Array(11).fill("####..####")),
  stop: pixel(Array(11).fill("###########")),
  next: pixel([
    "###......###",
    "####.....###",
    "#####....###",
    "######...###",
    "#######..###",
    "########.###",
    "#######..###",
    "######...###",
    "#####....###",
    "####.....###",
    "###......###",
  ]),
  open: pixel([
    ".....##.....",
    "....####....",
    "...######...",
    "..########..",
    ".##########.",
    "############",
    "............",
    "############",
    "############",
  ]),
};

export const ICONS = {
  prev: svg("M5 4h3v16H5zM20 4v16L9 12z") + PIX.prev,
  play: svg("M7 4v16l13-8z") + PIX.play,
  pause: svg("M6 4h4v16H6zM14 4h4v16h-4z") + PIX.pause,
  stop: svg("M5 5h14v14H5z") + PIX.stop,
  next: svg("M16 4h3v16h-3zM4 4v16l11-8z") + PIX.next,
  open: svg("M4 15h16v3H4zM12 4l8 9H4z") + PIX.open,
};
