import { buildView, formatPct, packPlayer, packStats, TIME_LABELS } from "./model.js";

const app = document.querySelector("#app");
const boot = document.querySelector("#boot");
const charts = {};
const ui = {
  range: "all",
  result: "all",
  query: "",
  tc: "all",
  chartTc: null,
  shown: 20,
};

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const whenFmt = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const gameFmt = new Intl.DateTimeFormat("it-IT", {
  timeZone: "Europe/Rome",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const dayFmt = new Intl.DateTimeFormat("it-IT", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
});

init();

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

function safeHttps(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function tidy(text) {
  return String(text).replace(/\./g, "");
}

function formatWhen(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "n.d.";
  return `${tidy(whenFmt.format(date))} · ora di Roma`;
}

function formatGameTime(epochSec) {
  return tidy(gameFmt.format(new Date(epochSec * 1000)));
}

function formatDay(dateStr) {
  const [year, month, day] = dateStr.split("-").map(Number);
  return tidy(dayFmt.format(new Date(Date.UTC(year, month - 1, day))));
}

function deltaHtml(value) {
  if (value == null || Number.isNaN(value)) return '<span class="delta na">n.d.</span>';
  if (value > 0) return `<span class="delta up">+${value}</span>`;
  if (value < 0) return `<span class="delta down">−${Math.abs(value)}</span>`;
  return '<span class="delta flat">0</span>';
}

function stackHtml(bucket) {
  const total = bucket.games || 0;
  if (!total) return "";
  const win = (bucket.win / total) * 100;
  const draw = (bucket.draw / total) * 100;
  const loss = (bucket.loss / total) * 100;
  return `<div class="stack" aria-hidden="true"><span class="s-win" style="width:${win}%"></span><span class="s-draw" style="width:${draw}%"></span><span class="s-loss" style="width:${loss}%"></span></div>`;
}

function recordText(record) {
  return `${record.win}V · ${record.draw}P · ${record.loss}S`;
}

function streakText(streak) {
  if (!streak?.count) return "Nessuna serie in corso";
  const n = streak.count;
  if (streak.type === "win") return n === 1 ? "Serie attuale: 1 vittoria" : `Serie attuale: ${n} vittorie`;
  if (streak.type === "loss") return n === 1 ? "Serie attuale: 1 sconfitta" : `Serie attuale: ${n} sconfitte`;
  return n === 1 ? "Serie attuale: 1 patta" : `Serie attuale: ${n} patte`;
}

function outcomeLabel(outcome) {
  if (outcome === "win") return "Vittoria";
  if (outcome === "draw") return "Patta";
  return "Sconfitta";
}

function scoreColor(score, games) {
  if (!games || score == null) return "rgba(255,255,255,0.08)";
  const t = Math.max(0, Math.min(1, score));
  const loss = [255, 107, 138];
  const mid = [228, 192, 122];
  const win = [61, 206, 151];
  const [from, to, u] = t < 0.5 ? [loss, mid, t / 0.5] : [mid, win, (t - 0.5) / 0.5];
  const rgb = from.map((channel, index) => Math.round(channel + (to[index] - channel) * u));
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

async function getJson(url) {
  const bust = navigator.onLine ? `?v=${Date.now()}` : "";
  const response = await fetch(`${url}${bust}`, { cache: "no-cache" });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}

async function fetchLive(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

function registerSW() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

function bindShell() {
  const install = document.querySelector("#install");
  let deferred = null;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event;
    install.hidden = false;
  });
  install.addEventListener("click", async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice.catch(() => {});
    deferred = null;
    install.hidden = true;
  });

  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  let dismissed = false;
  try {
    dismissed = localStorage.getItem("ios-tip-hide") === "1";
  } catch {
    dismissed = false;
  }
  const tip = document.querySelector("#ios-tip");
  if (ios && !standalone && !dismissed) tip.hidden = false;
  document.querySelector("#ios-dismiss").addEventListener("click", () => {
    tip.hidden = true;
    try {
      localStorage.setItem("ios-tip-hide", "1");
    } catch {
      /* ignore */
    }
  });

  const note = document.querySelector("#offline-note");
  const syncNet = () => {
    note.hidden = navigator.onLine;
  };
  window.addEventListener("online", syncNet);
  window.addEventListener("offline", syncNet);
  syncNet();
}

function avatarHtml(player) {
  const initial = (player.name || player.username || "?").trim().charAt(0).toUpperCase() || "?";
  const src = safeHttps(player.avatar);
  if (!src) return `<div class="avatar" aria-hidden="true">${esc(initial)}</div>`;
  return `<div class="avatar"><img src="${esc(src)}" alt="" width="72" height="72" /><span>${esc(initial)}</span></div>`;
}

function ratingCards(view) {
  const solo = view.statsCards.length === 1 ? " solo" : "";
  const cards = view.statsCards
    .map((card) => {
      const best = card.best
        ? `<span>Record <b>${card.best.rating}</b>${
            safeHttps(card.best.game)
              ? ` · <a href="${esc(safeHttps(card.best.game))}" target="_blank" rel="noopener noreferrer">partita</a>`
              : ""
          }</span>`
        : "";
      const rd = card.rd != null ? `<span>RD <b>${Math.round(card.rd)}</b></span>` : "";
      return `<article class="card rating-card">
        <header>
          <span class="tc-name">${esc(card.label)}</span>
          <span>${esc(card.timeControl || "")}</span>
        </header>
        <div class="rating-main">
          <p class="rating-value">${card.rating}</p>
          <div class="deltas">
            <div><span>24 ore</span>${deltaHtml(card.deltaDay)}</div>
            <div><span>7 giorni</span>${deltaHtml(card.deltaWeek)}</div>
          </div>
        </div>
        <div class="rating-foot">
          ${best}
          ${rd}
          <span>${esc(recordText(card.record))}</span>
        </div>
      </article>`;
    })
    .join("");
  return `<div class="rating-grid${solo}">${cards}</div>`;
}

function openingsHtml(rows, empty) {
  if (!rows.length) return `<p class="empty">${empty}</p>`;
  return rows
    .map((row) => {
      const href = safeHttps(row.url);
      const name = href
        ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(row.name)}</a>`
        : esc(row.name);
      const width = Math.round((row.score || 0) * 100);
      return `<div class="opening">
        <div class="opening-top">
          <p class="opening-name">${name}</p>
          <span>${row.games} · ${formatPct(row.score)}</span>
        </div>
        <div class="bar" aria-hidden="true"><span style="width:${width}%"></span></div>
      </div>`;
    })
    .join("");
}

function endingsHtml(rows, kind) {
  if (!rows.length) {
    return `<p class="empty">${kind === "win" ? "Nessuna vittoria ancora." : "Nessuna sconfitta ancora."}</p>`;
  }
  const max = Math.max(...rows.map((row) => row.count));
  return rows
    .map((row) => {
      const width = max ? (row.count / max) * 100 : 0;
      return `<div class="end-row">
        <span>${esc(row.label)}</span>
        <div class="bar" aria-hidden="true"><span style="width:${width}%"></span></div>
        <b>${row.count}</b>
      </div>`;
    })
    .join("");
}

function heatmapHtml(view) {
  const cols = view.heatmap.columns;
  const show = ["L", "", "M", "", "V", "", "D"];
  const months = cols.map((column) => `<span class="hm-month">${esc(column.month)}</span>`).join("");
  const rows = show
    .map((label, day) => {
      const cells = cols
        .map((column) => {
          const cell = column.cells[day];
          const title = cell.outside
            ? ""
            : `${formatDay(cell.date)} · ${cell.games} ${cell.games === 1 ? "partita" : "partite"}`;
          return `<i class="hm-cell lv-${cell.level}${cell.outside ? " outside" : ""}" title="${esc(title)}"></i>`;
        })
        .join("");
      return `<span class="hm-dow">${label}</span>${cells}`;
    })
    .join("");
  return `<div class="hm-scroll"><div class="hm-grid" style="--weeks:${cols.length}" role="img" aria-label="Calendario delle partite, ora di Roma"><span class="hm-corner"></span>${months}${rows}</div></div>
    <p class="legend"><span>Meno</span><i class="hm-cell lv-0"></i><i class="hm-cell lv-1"></i><i class="hm-cell lv-2"></i><i class="hm-cell lv-3"></i><i class="hm-cell lv-4"></i><span>Più</span></p>`;
}

function formHtml(view) {
  if (!view.form.length) return `<p class="empty">Nessuna partita da mostrare.</p>`;
  const chips = view.form
    .map((item) => {
      const label = `${outcomeLabel(item.outcome)} contro ${item.opponent || "avversario"}, ${TIME_LABELS[item.timeClass] || item.timeClass}`;
      return `<li class="${esc(item.outcome)}" title="${esc(label)}"></li>`;
    })
    .join("");
  const n = view.form.length;
  return `<p class="fine">Ultime ${n} ${n === 1 ? "partita" : "partite"}, dalla più vecchia alla più recente. L'ultima ha il bordo chiaro.</p>
    <ol class="form">${chips}</ol>
    <p class="streak">${esc(streakText(view.streak))}</p>`;
}

function tipsHtml(view) {
  const mark = { warn: "!", good: "↑", info: "i" };
  return view.insights
    .map(
      (tip) => `<article class="card tip ${esc(tip.tone)}">
        <span class="tip-mark" aria-hidden="true">${mark[tip.tone] || "i"}</span>
        <div>
          <h3>${esc(tip.title)}</h3>
          <p>${esc(tip.text)}</p>
        </div>
      </article>`,
    )
    .join("");
}

function chartTcButtons(view) {
  const withData = view.classes.filter((tc) => (view.series[tc] || []).length);
  if (withData.length < 2) return "";
  return `<div class="seg" role="group" aria-label="Cadenza del grafico">${withData
    .map((tc) => {
      const pressed = ui.chartTc === tc ? "true" : "false";
      return `<button type="button" data-chart-tc="${esc(tc)}" aria-pressed="${pressed}">${esc(TIME_LABELS[tc] || tc)}</button>`;
    })
    .join("")}</div>`;
}

function classFilters(view) {
  if (view.classes.length < 2) return "";
  const buttons = ["all", ...view.classes]
    .map((tc) => {
      const label = tc === "all" ? "Tutte le cadenze" : TIME_LABELS[tc] || tc;
      const pressed = ui.tc === tc ? "true" : "false";
      return `<button type="button" class="chip" data-tc="${esc(tc)}" aria-pressed="${pressed}">${esc(label)}</button>`;
    })
    .join("");
  return buttons;
}

function markup(view, player, updatedLine) {
  const profile = safeHttps(player.url);
  const name = player.title ? `${player.title} ${player.name}` : player.name;
  const place = [player.country, player.league ? `Lega ${player.league}` : null].filter(Boolean).join(" · ");
  const joined = player.joined
    ? new Intl.DateTimeFormat("it-IT", {
        timeZone: "Europe/Rome",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date(player.joined * 1000))
    : "";
  const totals = view.totals;
  const pct = (part) => (totals.games ? `${Math.round((part / totals.games) * 100)}%` : "0%");
  const tcRows = view.classes
    .filter((tc) => view.byTimeClass[tc]?.games)
    .map((tc) => {
      const bucket = view.byTimeClass[tc];
      return `<div class="tc-line"><span>${esc(TIME_LABELS[tc] || tc)}</span><span>${bucket.win}V · ${bucket.draw}P · ${bucket.loss}S · ${formatPct(bucket.score)}</span></div>${stackHtml(bucket)}`;
    })
    .join("");

  return `<nav class="subnav" aria-label="Sezioni">
      <a href="#panoramica" class="active">Panoramica</a>
      <a href="#rating">Rating</a>
      <a href="#risultati">Risultati</a>
      <a href="#aperture">Aperture</a>
      <a href="#finali">Finali</a>
      <a href="#attivita">Attività</a>
      <a href="#precisione">Precisione</a>
      <a href="#partite">Partite</a>
      <a href="#consigli">Consigli</a>
    </nav>
    <section id="panoramica">
      <article class="card hero">
        <div class="identity">
          ${avatarHtml(player)}
          <div>
            <p class="eyebrow">${esc(place || "Chess.com")}</p>
            <h1>${esc(name || player.username)}</h1>
            <p class="handle">${profile ? `<a href="${esc(profile)}" target="_blank" rel="noopener noreferrer">@${esc(player.username)}</a>` : `@${esc(player.username)}`}</p>
            ${joined ? `<p class="joined">Iscritto il ${esc(joined)}</p>` : ""}
          </div>
        </div>
        <div class="hero-meta">
          <p class="updated">Ultimo aggiornamento<br /><strong>${esc(updatedLine)}</strong></p>
          <p class="archive-count"><b>${totals.games}</b> in archivio</p>
        </div>
      </article>
      ${ratingCards(view)}
    </section>
    <section id="rating">
      <div class="section-head">
        <h2>Andamento</h2>
        <div class="chart-tools">
          ${chartTcButtons(view)}
          <div class="seg" role="group" aria-label="Periodo">
            <button type="button" data-range="7" aria-pressed="${ui.range === "7" ? "true" : "false"}" aria-label="Ultimi 7 giorni">7g</button>
            <button type="button" data-range="30" aria-pressed="${ui.range === "30" ? "true" : "false"}" aria-label="Ultimi 30 giorni">30g</button>
            <button type="button" data-range="all" aria-pressed="${ui.range === "all" ? "true" : "false"}" aria-label="Tutto lo storico">Tutto</button>
          </div>
        </div>
      </div>
      <article class="card">
        <div class="chart-box"><canvas id="ratingChart" aria-label="Rating nel tempo"></canvas></div>
        <p class="caption" id="rating-caption"></p>
      </article>
    </section>
    <section id="risultati">
      <div class="section-head"><h2>Risultati</h2><p class="fine">${formatPct(view.score)} di punteggio</p></div>
      <div class="wdl">
        <article class="card win"><strong>${totals.win}</strong><span>Vittorie</span><em>${pct(totals.win)}</em></article>
        <article class="card draw"><strong>${totals.draw}</strong><span>Patte</span><em>${pct(totals.draw)}</em></article>
        <article class="card loss"><strong>${totals.loss}</strong><span>Sconfitte</span><em>${pct(totals.loss)}</em></article>
      </div>
      <div class="card" style="margin-top:12px">${stackHtml(totals)}
        <div class="split">
          <div class="color-card">
            <h3>Con il bianco</h3>
            <p class="meta"><span>${view.byColor.white.win}V · ${view.byColor.white.draw}P · ${view.byColor.white.loss}S</span><span>${formatPct(view.byColor.white.score)}</span></p>
            ${stackHtml(view.byColor.white)}
          </div>
          <div class="color-card">
            <h3>Con il nero</h3>
            <p class="meta"><span>${view.byColor.black.win}V · ${view.byColor.black.draw}P · ${view.byColor.black.loss}S</span><span>${formatPct(view.byColor.black.score)}</span></p>
            ${stackHtml(view.byColor.black)}
          </div>
        </div>
        <div style="margin-top:14px">${tcRows}</div>
        ${formHtml(view)}
        ${view.archiveDiffers ? '<p class="note">Il conteggio ufficiale Chess.com non coincide ancora con le partite in archivio.</p>' : ""}
      </div>
    </section>
    <section id="aperture">
      <div class="section-head"><h2>Aperture</h2><p class="fine">Punteggio: vittoria 1, patta ½</p></div>
      <div class="two">
        <article class="card"><h3>Con il bianco</h3>${openingsHtml(view.openings.white, "Nessuna partita con il bianco.")}</article>
        <article class="card"><h3>Con il nero</h3>${openingsHtml(view.openings.black, "Nessuna partita con il nero.")}</article>
      </div>
    </section>
    <section id="finali">
      <div class="section-head"><h2>Come finiscono</h2></div>
      <div class="two">
        <article class="card"><h3>Nelle vittorie</h3>${endingsHtml(view.endings.wins, "win")}</article>
        <article class="card losses"><h3>Nelle sconfitte</h3>${endingsHtml(view.endings.losses, "loss")}</article>
      </div>
    </section>
    <section id="attivita">
      <div class="section-head"><h2>Attività</h2><p class="fine">Ora di Roma</p></div>
      <article class="card">
        <h3>Calendario</h3>
        ${heatmapHtml(view)}
      </article>
      <div class="activity-grid">
        <article class="card"><h3>Partite al giorno · 30 giorni</h3><div class="chart-box"><canvas id="dayChart" aria-label="Partite al giorno"></canvas></div></article>
        <article class="card"><h3>Partite a settimana · 12 settimane</h3><div class="chart-box"><canvas id="weekChart" aria-label="Partite a settimana"></canvas></div></article>
        <article class="card"><h3>Per ora del giorno</h3><div class="chart-box"><canvas id="hourChart" aria-label="Partite per ora"></canvas></div></article>
        <article class="card"><h3>Per giorno della settimana</h3><div class="chart-box"><canvas id="weekdayChart" aria-label="Partite per giorno della settimana"></canvas></div></article>
      </div>
    </section>
    <section id="precisione">
      <div class="section-head"><h2>Precisione</h2></div>
      <article class="card">
        ${
          view.accuracy.length
            ? `<div class="chart-box"><canvas id="accuracyChart" aria-label="Precisione nel tempo"></canvas></div>`
            : `<p class="empty">Chess.com non ha ancora pubblicato la precisione di queste partite. Quando arriva, la curva compare qui.</p>`
        }
      </article>
    </section>
    <section id="partite">
      <div class="section-head"><h2>Partite</h2><p class="fine" id="game-count"></p></div>
      <article class="card">
        <div class="filters" role="toolbar" aria-label="Filtra le partite">
          <button type="button" class="chip" data-result="all" aria-pressed="true">Tutte</button>
          <button type="button" class="chip" data-result="win" aria-pressed="false">Vittorie</button>
          <button type="button" class="chip" data-result="draw" aria-pressed="false">Patte</button>
          <button type="button" class="chip" data-result="loss" aria-pressed="false">Sconfitte</button>
          ${classFilters(view)}
        </div>
        <label class="search"><span class="visually-hidden">Cerca avversario</span>
          <input id="q" type="search" placeholder="Cerca avversario" enterkeyhint="search" autocomplete="off" />
        </label>
        <div id="game-list"></div>
        <button type="button" class="more" id="more" hidden>Mostra altre</button>
      </article>
    </section>
    <section id="consigli">
      <div class="section-head"><h2>Consigli</h2></div>
      <div class="tips">${tipsHtml(view)}</div>
    </section>`;
}

function filteredGames(view) {
  return view.list.filter((game) => {
    if (ui.result !== "all" && game.outcome !== ui.result) return false;
    if (ui.tc !== "all" && game.timeClass !== ui.tc) return false;
    if (ui.query && !String(game.opponent?.username || "").toLowerCase().includes(ui.query)) return false;
    return true;
  });
}

function renderGames(view) {
  const host = document.querySelector("#game-list");
  const more = document.querySelector("#more");
  const count = document.querySelector("#game-count");
  if (!host) return;
  const rows = filteredGames(view);
  count.textContent = `${rows.length} ${rows.length === 1 ? "partita" : "partite"}`;
  const slice = rows.slice(0, ui.shown);
  if (!slice.length) {
    host.innerHTML = `<p class="empty">Nessuna partita con questi filtri.</p>`;
  } else {
    host.innerHTML = slice
      .map((game) => {
        const href = safeHttps(game.url);
        const delta =
          game.delta == null
            ? ""
            : `<span class="delta ${game.delta > 0 ? "up" : game.delta < 0 ? "down" : "flat"}">${game.delta > 0 ? "+" : game.delta < 0 ? "−" : ""}${Math.abs(game.delta)}</span>`;
        const variant = game.rules && game.rules !== "chess" ? ` · ${esc(game.rules)}` : "";
        const friendly = game.rated ? "" : " · amichevole";
        const oppRating = game.opponent?.rating != null ? ` · ${game.opponent.rating}` : "";
        const mine = typeof game.myRating === "number" ? `<span class="fine">${game.myRating}</span>` : "";
        return `<article class="game">
          <div>
            <div class="game-top">
              <span class="pill ${esc(game.outcome)}">${outcomeLabel(game.outcome)}</span>
              ${delta}
              ${mine}
            </div>
            <p><strong class="opp">${esc(game.opponent?.username || "sconosciuto")}</strong>${oppRating}</p>
            <p>${esc(game.openingName)}${game.eco ? ` · ${esc(game.eco)}` : ""}</p>
            <p>${esc(TIME_LABELS[game.timeClass] || game.timeClass)}${game.timeLabel ? ` · ${esc(game.timeLabel)}` : ""}${friendly}${variant} · ${esc(formatGameTime(game.endTime))}${game.color === "white" ? " · bianco" : " · nero"}</p>
          </div>
          ${href ? `<a class="game-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Apri</a>` : ""}
        </article>`;
      })
      .join("");
  }
  more.hidden = rows.length <= ui.shown;
}

function pointsForRange(view) {
  const tc = ui.chartTc;
  const points = view.series[tc] || [];
  if (ui.range === "all") return points;
  const days = ui.range === "7" ? 7 : 30;
  const cut = view.now - days * 86400000;
  return points.filter((point) => point.t >= cut);
}

function ratingCaption(points) {
  const label = TIME_LABELS[ui.chartTc] || ui.chartTc || "Rating";
  if (!points.length) return `Nessuna partita ${label} in questo periodo.`;
  const first = points[0].y;
  const last = points[points.length - 1].y;
  const min = Math.min(...points.map((point) => point.y));
  const max = Math.max(...points.map((point) => point.y));
  const word = points.length === 1 ? "partita" : "partite";
  return `${label}: da ${first} a ${last} in ${points.length} ${word}. Minimo ${min}, massimo ${max}.`;
}

function mount(id, config) {
  const canvas = document.getElementById(id);
  if (!canvas || typeof Chart === "undefined") return;
  if (charts[id]) charts[id].destroy();
  charts[id] = new Chart(canvas, config);
}

function axis() {
  return {
    grid: { color: "rgba(255,255,255,0.05)" },
    ticks: { color: "#c5cedd", maxRotation: 0, autoSkip: true, maxTicksLimit: 6 },
    border: { display: false },
  };
}

function tooltip() {
  return {
    backgroundColor: "rgba(10, 12, 18, 0.94)",
    borderColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    titleColor: "#f4f0e6",
    bodyColor: "#d5dbe6",
    padding: 10,
    displayColors: false,
  };
}

function drawRating(view) {
  const points = pointsForRange(view);
  const caption = document.querySelector("#rating-caption");
  if (caption) caption.textContent = ratingCaption(points);
  if (!points.length) {
    if (charts.ratingChart) charts.ratingChart.destroy();
    delete charts.ratingChart;
    const canvas = document.getElementById("ratingChart");
    if (canvas) {
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    return;
  }
  const canvas = document.getElementById("ratingChart");
  const gradient = canvas.getContext("2d").createLinearGradient(0, 0, 0, 240);
  gradient.addColorStop(0, "rgba(228, 192, 122, 0.38)");
  gradient.addColorStop(1, "rgba(228, 192, 122, 0)");
  const maxY = Math.max(...points.map((point) => point.y));
  mount("ratingChart", {
    type: "line",
    data: {
      datasets: [
        {
          data: points.map((point) => ({ x: point.t, y: point.y })),
          borderColor: "#e4c07a",
          backgroundColor: gradient,
          fill: true,
          tension: 0.28,
          borderWidth: 2,
          pointRadius: points.map((point) => (point.y === maxY ? 5 : 3)),
          pointBackgroundColor: "#f6e7c4",
          pointBorderColor: "#e4c07a",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: reduceMotion ? false : { duration: 700 },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...tooltip(),
          callbacks: {
            title: (items) => formatWhen(items[0].parsed.x),
            label: (item) => `Rating ${item.parsed.y}`,
          },
        },
      },
      scales: {
        x: {
          type: "linear",
          ...axis(),
          ticks: {
            ...axis().ticks,
            maxTicksLimit: 5,
            callback: (value) => tidy(gameFmt.format(new Date(value))),
          },
        },
        y: {
          ...axis(),
          grace: "12%",
          beginAtZero: false,
          ticks: { ...axis().ticks, precision: 0 },
        },
      },
    },
  });
}

function countChart(id, labels, games, scores) {
  mount(id, {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          data: games,
          backgroundColor: games.map((count, index) => scoreColor(scores[index], count)),
          borderRadius: 6,
          maxBarThickness: 28,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: reduceMotion ? false : { duration: 600 },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...tooltip(),
          callbacks: {
            label: (item) => {
              const gamesN = item.parsed.y;
              const score = scores[item.dataIndex];
              const pct = gamesN ? ` · ${formatPct(score)}` : "";
              return `${gamesN} ${gamesN === 1 ? "partita" : "partite"}${pct}`;
            },
          },
        },
      },
      scales: {
        x: axis(),
        y: {
          ...axis(),
          beginAtZero: true,
          ticks: { ...axis().ticks, precision: 0 },
        },
      },
    },
  });
}

function drawActivity(view) {
  countChart(
    "dayChart",
    view.days.map((day) => day.label),
    view.days.map((day) => day.games),
    view.days.map((day) => day.score),
  );
  countChart(
    "weekChart",
    view.weeks.map((week) => week.label),
    view.weeks.map((week) => week.games),
    view.weeks.map((week) => week.score),
  );
  countChart(
    "hourChart",
    view.byHour.map((row) => row.label),
    view.byHour.map((row) => row.games),
    view.byHour.map((row) => row.score),
  );
  countChart(
    "weekdayChart",
    view.byWeekday.map((row) => row.label),
    view.byWeekday.map((row) => row.games),
    view.byWeekday.map((row) => row.score),
  );
  if (!view.accuracy.length) return;
  mount("accuracyChart", {
    type: "line",
    data: {
      datasets: [
        {
          data: view.accuracy.map((point) => ({ x: point.t, y: point.y })),
          borderColor: "#7eb6ff",
          backgroundColor: "rgba(126, 182, 255, 0.15)",
          fill: true,
          tension: 0.25,
          pointRadius: 3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: reduceMotion ? false : { duration: 600 },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...tooltip(),
          callbacks: {
            title: (items) => formatWhen(items[0].parsed.x),
            label: (item) => `Precisione ${item.parsed.y}`,
          },
        },
      },
      scales: {
        x: {
          type: "linear",
          ...axis(),
          ticks: {
            ...axis().ticks,
            callback: (value) => tidy(gameFmt.format(new Date(value))),
          },
        },
        y: { ...axis(), min: 0, max: 100 },
      },
    },
  });
}

function syncPressed(selector, attr, value) {
  for (const button of document.querySelectorAll(selector)) {
    button.setAttribute("aria-pressed", button.getAttribute(attr) === value ? "true" : "false");
  }
}

function bind(view) {
  app.addEventListener("click", (event) => {
    const range = event.target.closest("[data-range]");
    if (range) {
      ui.range = range.getAttribute("data-range");
      syncPressed("[data-range]", "data-range", ui.range);
      drawRating(view);
      return;
    }
    const chartTc = event.target.closest("[data-chart-tc]");
    if (chartTc) {
      ui.chartTc = chartTc.getAttribute("data-chart-tc");
      syncPressed("[data-chart-tc]", "data-chart-tc", ui.chartTc);
      drawRating(view);
      return;
    }
    const result = event.target.closest("[data-result]");
    if (result) {
      ui.result = result.getAttribute("data-result");
      ui.shown = 20;
      syncPressed("[data-result]", "data-result", ui.result);
      renderGames(view);
      return;
    }
    const tc = event.target.closest("[data-tc]");
    if (tc) {
      ui.tc = tc.getAttribute("data-tc");
      ui.shown = 20;
      syncPressed("[data-tc]", "data-tc", ui.tc);
      renderGames(view);
      return;
    }
    if (event.target.id === "more") {
      ui.shown += 20;
      renderGames(view);
    }
  });

  app.addEventListener("input", (event) => {
    if (event.target.id !== "q") return;
    ui.query = event.target.value.trim().toLowerCase();
    ui.shown = 20;
    renderGames(view);
  });

  const links = [...document.querySelectorAll(".subnav a")];
  const sections = links.map((link) => document.querySelector(link.getAttribute("href"))).filter(Boolean);
  const spy = () => {
    let current = sections[0];
    for (const section of sections) {
      if (section.getBoundingClientRect().top <= 140) current = section;
    }
    for (const link of links) {
      link.classList.toggle("active", current && link.getAttribute("href") === `#${current.id}`);
    }
  };
  document.addEventListener("scroll", spy, { passive: true });
  spy();
}

async function init() {
  registerSW();
  bindShell();
  if (typeof Chart !== "undefined") {
    Chart.defaults.font.family = '"Outfit", system-ui, sans-serif';
    Chart.defaults.color = "#c5cedd";
  }
  try {
    const config = await getJson("./config.json");
    const username = String(config.username || "").trim();
    if (!/^[A-Za-z0-9_-]{2,30}$/.test(username)) throw new Error("username");
    const [summary, gamesDoc, history] = await Promise.all([
      getJson("./data/summary.json"),
      getJson("./data/games.json"),
      getJson("./data/ratings-history.json").catch(() => ({ snapshots: [] })),
    ]);

    let player = summary.player;
    let stats = summary.stats;
    let live = false;
    const liveResults = await Promise.allSettled([
      fetchLive(`https://api.chess.com/pub/player/${encodeURIComponent(username)}`),
      fetchLive(`https://api.chess.com/pub/player/${encodeURIComponent(username)}/stats`),
    ]);
    if (liveResults[0].status === "fulfilled") player = packPlayer(liveResults[0].value);
    if (liveResults[1].status === "fulfilled") {
      stats = packStats(liveResults[1].value);
      live = true;
    }

    const view = buildView({
      games: gamesDoc.games || [],
      stats,
      snapshots: history.snapshots || [],
      now: Date.now(),
    });
    ui.chartTc = view.statsCards.find((card) => card.id === "rapid")?.id || view.statsCards[0]?.id || view.classes[0] || "rapid";
    boot.remove();
    app.innerHTML = markup(view, player, live ? `${formatWhen(Date.now())} · rating live` : formatWhen(summary.generatedAt));
    renderGames(view);
    drawRating(view);
    drawActivity(view);
    bind(view);
  } catch (error) {
    console.error(error);
    boot.remove();
    app.innerHTML = `<section class="card"><h1>Dati non disponibili</h1><p class="empty">Non riesco a leggere l'archivio. Se sei offline, apri la pagina una volta mentre sei connesso: da lì resta sul dispositivo.</p></section>`;
  }
}
