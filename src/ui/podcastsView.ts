/**
 * Pestaña Podcasts: tus suscripciones, sus episodios y la búsqueda en el directorio de podcasts.
 */
import { formatTime } from "../lib/format";
import type { Player } from "../lib/player";
import { searchPodcasts, type Feed, type PodcastHit } from "../lib/podcasts";
import { $, ask, esc, toast } from "./dom";

const img = (src?: string) => (src && /^https?:\/\//i.test(src) ? `<img class="logo" loading="lazy" alt="" src="${esc(src)}" />` : `<span class="logo ph">🎙</span>`);
const day = (ms?: number) => (ms ? new Date(ms).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" }) : "");

export function mountPodcasts(p: Player): { activate(): void; refresh(): void } {
  const box = $("#pod-list");
  const foot = $("#pod-foot");
  const back = $<HTMLButtonElement>("#pod-back");
  const form = $<HTMLFormElement>("#pod-form");
  const input = $<HTMLInputElement>("#pod-q");
  /** Lo que se ve: tus podcasts, los episodios de uno o resultados de búsqueda. */
  let view: { kind: "feeds" } | { kind: "feed"; id: string } | { kind: "search"; hits: PodcastHit[]; q: string } = { kind: "feeds" };
  /** Buscando episodios nuevos / siguiendo un podcast (son independientes). */
  let busy = false;
  let subscribing = false;
  let refreshed = false;

  function render(): void {
    back.hidden = view.kind === "feeds";
    if (view.kind === "feeds") renderFeeds();
    else if (view.kind === "feed") renderFeed(view.id);
    else renderSearch(view.hits, view.q);
  }

  function renderFeeds(): void {
    const fs = p.podcasts.feeds;
    if (!fs.length) {
      box.innerHTML = `<div class="empty"><h4>Aún no sigues ningún podcast</h4>Busca uno por nombre arriba o pega la dirección de su feed RSS con <b>＋ Con enlace</b>. Los episodios nuevos aparecen solos y la app recuerda dónde ibas en cada uno.</div>`;
      foot.textContent = "";
      return;
    }
    box.innerHTML = fs
      .map((f) => {
        const pending = f.episodes.filter((e) => !p.podcasts.done.has(e.id)).length;
        const last = f.episodes[0];
        return `<div class="row" data-feed="${esc(f.id)}">
          ${img(f.image)}
          <span class="t"><span class="ti">${esc(f.title)}</span><span class="ar">${esc([f.author, last?.date ? `último: ${day(last.date)}` : ""].filter(Boolean).join(" · "))}</span></span>
          ${pending ? `<span class="badge" title="Episodios sin escuchar">${pending}</span>` : ""}
          <span class="acts"><button data-a="unsub" class="hov" title="Dejar de seguir" aria-label="Dejar de seguir ${esc(f.title)}">✕</button></span>
        </div>`;
      })
      .join("");
    foot.textContent = `${fs.length} ${fs.length === 1 ? "podcast" : "podcasts"} · se actualizan al abrir esta pestaña`;
  }

  function renderFeed(id: string): void {
    const f = p.podcasts.get(id);
    if (!f) {
      view = { kind: "feeds" };
      return render();
    }
    const playing = p.current?.item.kind === "episode" ? p.current.item.ep.id : "";
    box.innerHTML =
      `<div class="pod-head">${img(f.image)}<div><b>${esc(f.title)}</b>${f.author ? `<span>${esc(f.author)}</span>` : ""}${f.summary ? `<p>${esc(f.summary)}</p>` : ""}</div></div>` +
      (f.episodes.length
        ? f.episodes
            .map((e) => {
              const done = p.podcasts.done.has(e.id);
              return `<div class="row${e.id === playing ? " cur" : ""}${done ? " done" : ""}" data-ep="${esc(e.id)}" title="${esc(e.summary ?? e.title)}">
                <span class="n">${done ? "✓" : "●"}</span>
                <span class="t"><span class="ti">${esc(e.title)}</span><span class="ar">${esc([day(e.date), e.duration ? formatTime(e.duration) : ""].filter(Boolean).join(" · "))}</span></span>
                <span class="acts"><button data-a="done" class="hov" title="${done ? "Marcar como no escuchado" : "Marcar como escuchado"}" aria-label="${done ? "Marcar como no escuchado" : "Marcar como escuchado"}">${done ? "↺" : "✓"}</button></span>
              </div>`;
            })
            .join("")
        : `<div class="empty">Este podcast no tiene episodios con audio.</div>`);
    foot.textContent = `${f.episodes.length} episodios · actualizado ${new Date(f.updated).toLocaleString("es")}`;
  }

  function renderSearch(hits: PodcastHit[], q: string): void {
    box.innerHTML = hits.length
      ? hits
          .map(
            (h, i) => `<div class="row" data-hit="${i}">
              ${img(h.image)}
              <span class="t"><span class="ti">${esc(h.title)}</span><span class="ar">${esc([h.author, h.genre].filter(Boolean).join(" · "))}</span></span>
              <span class="acts"><button data-a="sub" class="btn-t${p.podcasts.isSubscribed(h.feedUrl) ? "" : " primary"}">${p.podcasts.isSubscribed(h.feedUrl) ? "Siguiendo" : "＋ Seguir"}</button></span>
            </div>`,
          )
          .join("")
      : `<div class="empty">No encontré podcasts con «${esc(q)}».</div>`;
    foot.textContent = "Resultados del directorio de Apple Podcasts";
  }

  async function subscribe(url: string): Promise<void> {
    if (subscribing) return;
    subscribing = true;
    foot.textContent = "Leyendo el podcast…";
    try {
      const f = await p.podcasts.subscribe(url);
      toast(`Siguiendo «${f.title}» (${f.episodes.length} episodios)`);
      view = { kind: "feed", id: f.id };
    } catch (e) {
      toast((e as Error).message || "No se pudo leer ese podcast");
    } finally {
      subscribing = false;
      render();
    }
  }

  function play(feed: Feed, epId: string): void {
    p.playIn("podcasts", feed.episodes.map((e) => e.id), epId);
  }

  box.addEventListener("click", (ev) => {
    const t = ev.target as HTMLElement;
    const a = t.closest<HTMLElement>("[data-a]")?.dataset.a;
    const feedRow = t.closest<HTMLElement>("[data-feed]");
    const epRow = t.closest<HTMLElement>("[data-ep]");
    const hitRow = t.closest<HTMLElement>("[data-hit]");
    if (feedRow) {
      const f = p.podcasts.get(feedRow.dataset.feed!);
      if (!f) return;
      if (a === "unsub") {
        void ask({ title: "Dejar de seguir", text: `¿Dejar de seguir «${f.title}»?`, ok: "Dejar de seguir" }).then((r) => {
          if (r == null) return;
          p.podcasts.unsubscribe(f.id);
          toast("Ya no sigues ese podcast");
        });
        return;
      }
      view = { kind: "feed", id: f.id };
      render();
      box.scrollTop = 0;
    } else if (epRow && view.kind === "feed") {
      const f = p.podcasts.get(view.id);
      const id = epRow.dataset.ep!;
      if (!f) return;
      if (a === "done") p.podcasts.markDone(id, !p.podcasts.done.has(id));
      else play(f, id);
    } else if (hitRow && view.kind === "search") {
      const h = view.hits[Number(hitRow.dataset.hit)];
      if (!h) return;
      const have = p.podcasts.feeds.find((f) => f.url === h.feedUrl);
      if (have) {
        view = { kind: "feed", id: have.id };
        render();
      } else void subscribe(h.feedUrl);
    }
  });

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    if (/^https?:\/\//i.test(q)) return void subscribe(q);
    foot.textContent = "Buscando…";
    try {
      view = { kind: "search", hits: await searchPodcasts(q), q };
    } catch (e) {
      toast((e as Error).message || "No se pudo buscar");
    }
    render();
  });

  $("#pod-add").onclick = async () => {
    const url = await ask({ title: "Seguir un podcast", text: "Pega la dirección del feed RSS del podcast (la encuentras en su página, como «RSS»).", input: "https://", ok: "Seguir" });
    if (url && url !== "https://") void subscribe(url);
  };
  $("#pod-refresh").onclick = () => void refreshAll(true);
  back.onclick = () => {
    view = { kind: "feeds" };
    render();
  };

  async function refreshAll(manual: boolean): Promise<void> {
    if (!p.podcasts.feeds.length || busy) return;
    busy = true;
    foot.textContent = "Buscando episodios nuevos…";
    const n = await p.podcasts.refresh();
    busy = false;
    if (manual || n) toast(n ? `${n} ${n === 1 ? "episodio nuevo" : "episodios nuevos"}` : "No hay episodios nuevos");
    render();
  }

  p.podcasts.on("change", render);
  render();
  return {
    activate() {
      render();
      // Una vez por sesión, al abrir la pestaña, se buscan episodios nuevos.
      if (!refreshed) {
        refreshed = true;
        void p.podcasts.whenReady().then(() => refreshAll(false));
      }
    },
    refresh() {
      if (view.kind === "feed") renderFeed(view.id);
    },
  };
}
