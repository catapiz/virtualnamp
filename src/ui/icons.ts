const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

export const ICONS = {
  prev: svg("M5 4h3v16H5zM20 4v16L9 12z"),
  play: svg("M7 4v16l13-8z"),
  pause: svg("M6 4h4v16H6zM14 4h4v16h-4z"),
  stop: svg("M5 5h14v14H5z"),
  next: svg("M16 4h3v16h-3zM4 4v16l11-8z"),
  open: svg("M4 15h16v3H4zM12 4l8 9H4z"),
};
