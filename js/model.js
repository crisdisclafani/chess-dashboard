/**
 * Pure data transforms shared by the hourly fetch script and the PWA.
 * No DOM. Safe to import from Node and from the browser.
 */

export const TIMEZONE = "Europe/Rome";

export const TIME_CLASSES = ["bullet", "blitz", "rapid", "daily"];

export const TIME_LABELS = {
  bullet: "Bullet",
  blitz: "Blitz",
  rapid: "Rapid",
  daily: "Daily",
};

const STAT_KEYS = {
  bullet: "chess_bullet",
  blitz: "chess_blitz",
  rapid: "chess_rapid",
  daily: "chess_daily",
};

const DRAW_RESULTS = new Set([
  "agreed",
  "repetition",
  "stalemate",
  "insufficient",
  "50move",
  "timevsinsufficient",
]);

export const REASON_LABELS = {
  checkmated: "Scacco matto",
  resigned: "Resa",
  timeout: "Tempo scaduto",
  abandoned: "Abbandonata",
  agreed: "Accordo",
  repetition: "Ripetizione",
  stalemate: "Stallo",
  insufficient: "Materiale insufficiente",
  "50move": "Regola delle 50 mosse",
  timevsinsufficient: "Tempo e materiale",
  lose: "Sconfitta",
  win: "Non specificato",
};

const WEEKDAYS = [
  { key: "Mon", label: "Lun" },
  { key: "Tue", label: "Mar" },
  { key: "Wed", label: "Mer" },
  { key: "Thu", label: "Gio" },
  { key: "Fri", label: "Ven" },
  { key: "Sat", label: "Sab" },
  { key: "Sun", label: "Dom" },
];

export function packStats(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const key of Object.values(STAT_KEYS)) {
    const block = raw[key];
    if (!block?.last || typeof block.last.rating !== "number") continue;
    out[key] = {
      last: {
        rating: block.last.rating,
        date: block.last.date ?? null,
        rd: block.last.rd ?? null,
      },
      best: block.best
        ? {
            rating: block.best.rating ?? null,
            date: block.best.date ?? null,
            game: block.best.game ?? null,
          }
        : null,
      record: {
        win: block.record?.win ?? 0,
        loss: block.record?.loss ?? 0,
        draw: block.record?.draw ?? 0,
      },
    };
  }
  return out;
}

export function packPlayer(raw) {
  const username = raw?.username || "";
  const code = String(raw?.country || "").split("/").pop() || null;
  let country = null;
  if (code && /^[A-Z]{2}$/.test(code)) {
    try {
      country = new Intl.DisplayNames(["it"], { type: "region" }).of(code) || code;
    } catch {
      country = code;
    }
  }
  return {
    username,
    name: raw?.name || username,
    avatar: raw?.avatar || null,
    url: raw?.url || (username ? `https://www.chess.com/member/${username}` : null),
    country,
    countryCode: code,
    joined: raw?.joined ?? null,
    league: raw?.league || null,
    followers: raw?.followers ?? 0,
    title: raw?.title || null,
  };
}

export function packSnapshot(packedStats, at) {
  const one = (block) => {
    if (!block?.last || typeof block.last.rating !== "number") return null;
    return {
      rating: block.last.rating,
      rd: block.last.rd ?? null,
      best: block.best?.rating ?? null,
      win: block.record?.win ?? 0,
      loss: block.record?.loss ?? 0,
      draw: block.record?.draw ?? 0,
    };
  };
  return {
    at,
    bullet: one(packedStats.chess_bullet),
    blitz: one(packedStats.chess_blitz),
    rapid: one(packedStats.chess_rapid),
    daily: one(packedStats.chess_daily),
  };
}

export function snapshotSignature(snap) {
  return JSON.stringify({
    bullet: snap.bullet,
    blitz: snap.blitz,
    rapid: snap.rapid,
    daily: snap.daily,
  });
}

export function outcomeOf(result) {
  if (result === "win") return "win";
  if (DRAW_RESULTS.has(result)) return "draw";
  return "loss";
}

export function prettifyOpening(url, eco) {
  if (!url) return eco ? `ECO ${eco}` : "Apertura non indicata";
  let slug = String(url).split("/openings/")[1] || "";
  try {
    slug = decodeURIComponent(slug);
  } catch {
    /* keep the raw slug */
  }
  let name = slug.replace(/-/g, " ").replace(/\s+/g, " ").trim();
  if (!name) return eco ? `ECO ${eco}` : "Apertura non indicata";
  const fixes = [
    [/\bQueens\b/g, "Queen's"],
    [/\bKings\b/g, "King's"],
    [/\bPetrovs\b/g, "Petrov's"],
    [/\bAlekhines\b/g, "Alekhine's"],
    [/\bGrunfeld\b/g, "Grünfeld"],
    [/\bReti\b/g, "Réti"],
    [/\bCaro Kann\b/g, "Caro-Kann"],
    [/\bVan t Kruijs\b/g, "Van 't Kruijs"],
  ];
  for (const [re, to] of fixes) name = name.replace(re, to);
  name = name.replace(/\b(Opening|Defense|Defence|Game|Gambit|Attack|System)\b/, "$1:");
  name = name.replace(/:\s*$/, "");
  return name;
}

export function formatTimeControl(tc) {
  if (!tc) return "";
  if (String(tc).includes("/")) {
    const secs = Number(String(tc).split("/")[1]);
    if (!Number.isFinite(secs) || secs <= 0) return String(tc);
    const days = secs / 86400;
    if (Number.isInteger(days) && days >= 1) {
      return days === 1 ? "1 giorno/mossa" : `${days} giorni/mossa`;
    }
    const hours = Math.round(secs / 3600);
    return hours <= 1 ? "1 ora/mossa" : `${hours} ore/mossa`;
  }
  const [baseStr, inc] = String(tc).split("+");
  const base = Number(baseStr);
  if (!Number.isFinite(base)) return String(tc);
  const minutes = base / 60;
  let baseLabel;
  if (Number.isInteger(minutes)) baseLabel = String(minutes);
  else if (base < 60) baseLabel = `${base}s`;
  else baseLabel = `${Math.floor(minutes)}m${String(base % 60).padStart(2, "0")}`;
  if (inc) return `${baseLabel}+${inc}`;
  return Number.isInteger(minutes) ? `${minutes} min` : baseLabel;
}

export function formatPct(score) {
  if (score == null || Number.isNaN(score)) return "–";
  return `${Math.round(score * 100)}%`;
}

export function romeParts(epochSec) {
  const dtf = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });
  const map = {};
  for (const part of dtf.formatToParts(new Date(epochSec * 1000))) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: Number(map.hour),
    weekday: map.weekday,
    date: `${map.year}-${map.month}-${map.day}`,
  };
}

function emptyBucket() {
  return { win: 0, draw: 0, loss: 0, games: 0 };
}

function addResult(bucket, outcome) {
  bucket.games += 1;
  if (outcome === "win") bucket.win += 1;
  else if (outcome === "draw") bucket.draw += 1;
  else bucket.loss += 1;
}

function scoreOf(bucket) {
  if (!bucket.games) return null;
  return (bucket.win + bucket.draw * 0.5) / bucket.games;
}

function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

function mondayOnOrBefore(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() - (day - 1));
  return dt.toISOString().slice(0, 10);
}

function isoWeek(mondayStr) {
  const [y, m, d] = mondayStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((dt - yearStart) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function shortMonth(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("it-IT", { month: "short", timeZone: "UTC" })
    .format(dt)
    .replace(".", "");
}

function dayLabel(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return `${d} ${shortMonth(dateStr)}`;
}

function reasonFor(game) {
  if (game.outcome === "win") return game.opponentResult || "win";
  if (game.outcome === "loss") return game.result || "lose";
  return null;
}

function baselineRating(tc, cutoffSec, games, snapshots) {
  let best = null;
  for (const snap of snapshots) {
    const at = Date.parse(snap.at) / 1000;
    const rating = snap?.[tc]?.rating;
    if (typeof rating !== "number" || !Number.isFinite(at) || at > cutoffSec) continue;
    if (!best || at >= best.at) best = { at, rating };
  }
  for (const game of games) {
    if (game.timeClass !== tc || typeof game.myRating !== "number") continue;
    if (game.endTime > cutoffSec) continue;
    if (!best || game.endTime >= best.at) best = { at: game.endTime, rating: game.myRating };
  }
  return best ? best.rating : null;
}

function typicalTimeControl(games) {
  const counts = new Map();
  for (const game of games) {
    if (!game.timeControl) continue;
    counts.set(game.timeControl, (counts.get(game.timeControl) || 0) + 1);
  }
  let best = "";
  let n = 0;
  for (const [key, value] of counts) {
    if (value > n) {
      best = key;
      n = value;
    }
  }
  return best;
}

function buildInsights(ctx) {
  const tips = [];
  const { pool, byColor, endings, statsCards, byHour } = ctx;
  const n = pool.length;

  if (!n) {
    return [
      {
        id: "empty",
        tone: "info",
        title: "Nessuna partita in archivio",
        text: "Quando giochi su Chess.com le partite compaiono qui entro un'ora. Il primo obiettivo è semplice: dieci partite rapid, con calma.",
      },
    ];
  }

  if (n < 30) {
    tips.push({
      id: "sample",
      tone: "info",
      title: "Poche partite, rating mobile",
      text: `In archivio ci sono ${n} ${n === 1 ? "partita" : "partite"}. Con così pochi risultati il rating fa salti ampi: leggilo come una direzione, non come un voto.`,
    });
  }

  if (ctx.streak.count >= 3 && ctx.streak.type === "loss") {
    tips.push({
      id: "tilt",
      tone: "warn",
      title: "Serie negativa",
      text: `${ctx.streak.count} sconfitte di fila. Meglio chiudere Chess.com per un po': la partita successiva, giocata di fretta per rifarsi, di solito vale meno.`,
    });
  } else if (ctx.streak.count >= 3 && ctx.streak.type === "win") {
    tips.push({
      id: "streak",
      tone: "good",
      title: "Serie positiva",
      text: `${ctx.streak.count} vittorie di fila. Tieni lo stesso tempo per mossa: la serie si rompe quando si inizia a giocare più in fretta del solito.`,
    });
  }

  const afterLoss = [];
  for (let i = 1; i < pool.length; i += 1) {
    if (pool[i - 1].outcome === "loss") afterLoss.push(pool[i]);
  }
  if (afterLoss.length >= 4) {
    const bucket = emptyBucket();
    for (const game of afterLoss) addResult(bucket, game.outcome);
    const overall = scoreOf(ctx.totals);
    const next = scoreOf(bucket);
    if (overall != null && next != null && next + 0.15 < overall) {
      tips.push({
        id: "after-loss",
        tone: "warn",
        title: "Dopo una sconfitta",
        text: `Nella partita subito dopo una sconfitta il punteggio è ${formatPct(next)} (su ${afterLoss.length}), contro ${formatPct(overall)} complessivo. Una pausa corta rende più della rivincita immediata.`,
      });
    }
  }

  const white = byColor.white;
  const black = byColor.black;
  if (white.games >= 4 && black.games >= 4) {
    const sw = scoreOf(white);
    const sb = scoreOf(black);
    if (sw != null && sb != null && Math.abs(sw - sb) >= 0.15) {
      const weak = sw < sb ? "bianco" : "nero";
      const weakScore = sw < sb ? sw : sb;
      const strong = sw < sb ? "nero" : "bianco";
      const strongScore = sw < sb ? sb : sw;
      const weakN = sw < sb ? white.games : black.games;
      const strongN = sw < sb ? black.games : white.games;
      tips.push({
        id: "color",
        tone: "warn",
        title: `Il ${weak} rende meno`,
        text: `Con il ${strong} il punteggio è ${formatPct(strongScore)} su ${strongN} partite, con il ${weak} ${formatPct(weakScore)} su ${weakN}. Il divario è ancora giovane, ma il ${weak} è il colore da sistemare per primo: due schemi corti, sempre gli stessi.`,
      });
    }
  }

  const lossTotal = endings.losses.reduce((sum, row) => sum + row.count, 0);
  const clock =
    (endings.losses.find((row) => row.key === "timeout")?.count || 0) +
    (endings.losses.find((row) => row.key === "abandoned")?.count || 0);
  if (lossTotal >= 3 && clock >= 2 && clock / lossTotal >= 0.3) {
    tips.push({
      id: "clock",
      tone: "warn",
      title: "L'orologio pesa",
      text: `${clock} sconfitte su ${lossTotal} arrivano per tempo scaduto o partita lasciata a metà. Sotto i due minuti cambia piano: scambia pezzi e gioca mosse solide, non tattiche lunghe.`,
    });
  }

  const weakOpening = [...ctx.openings.white, ...ctx.openings.black]
    .filter((row) => row.games >= 2 && row.score != null && row.score < 0.4)
    .sort((a, b) => a.score - b.score || b.games - a.games)[0];
  if (weakOpening) {
    const color = weakOpening.color === "white" ? "bianco" : "nero";
    tips.push({
      id: "opening",
      tone: "warn",
      title: "Apertura da rivedere",
      text: `«${weakOpening.name}» con il ${color}: punteggio ${formatPct(weakOpening.score)} in ${weakOpening.games} partite. Vale ripetere le prime mosse con calma, oppure cambiare prima mossa.`,
    });
  }

  const busyHours = byHour.filter((row) => row.games >= 2);
  const overallScore = scoreOf(ctx.totals);
  if (n >= 8 && busyHours.length && overallScore != null) {
    const worst = busyHours.slice().sort((a, b) => a.score - b.score)[0];
    if (worst.score != null && overallScore - worst.score >= 0.25) {
      const hh = String(worst.hour).padStart(2, "0");
      tips.push({
        id: "hour",
        tone: "info",
        title: "Orario debole",
        text: `Tra le ${hh} e le ${hh}:59 (ora di Roma) il punteggio è ${formatPct(worst.score)} su ${worst.games} partite, contro ${formatPct(overallScore)} complessivo. Se puoi scegliere, gioca quando pensi più pulito.`,
      });
    }
  }

  for (const card of statsCards) {
    if (!card) continue;
    if (card.best && card.rating != null && card.best.rating - card.rating >= 80) {
      tips.push({
        id: `peak-${card.id}`,
        tone: "info",
        title: `Il picco ${card.label} c'è già stato`,
        text: `Il miglior ${card.label} è ${card.best.rating}, adesso sei a ${card.rating}. Quel massimo dice che il numero può risalire; con la deviazione ancora alta oscilla molto da una partita all'altra.`,
      });
    }
    if (card.rd != null && card.rd >= 80) {
      tips.push({
        id: `rd-${card.id}`,
        tone: "info",
        title: `Deviazione ${card.label} alta`,
        text: `La deviazione del ${card.label} è ${Math.round(card.rd)}. Finché resta sopra 80, ogni partita sposta il rating di parecchio. Si abbassa giocando con regolarità, senza accavallare le partite.`,
      });
    }
  }

  const resigns = endings.losses.find((row) => row.key === "resigned")?.count || 0;
  if (lossTotal >= 4 && resigns >= 3 && resigns / lossTotal >= 0.45) {
    tips.push({
      id: "resign",
      tone: "info",
      title: "Molte rese",
      text: `${resigns} sconfitte su ${lossTotal} arrivano per resa. In una posizione peggiore ma non persa, altre mosse insegnano più difesa che uscire subito.`,
    });
  }

  if (!tips.length) {
    tips.push({
      id: "steady",
      tone: "good",
      title: "Passo costante",
      text: `Punteggio complessivo ${formatPct(scoreOf(ctx.totals))} su ${n} partite. Il passo utile è giocare poche partite classificate, senza accavallarle.`,
    });
  }

  const selected = [];
  const sample = tips.find((tip) => tip.id === "sample");
  if (sample) selected.push(sample);
  for (const tone of ["warn", "good", "info"]) {
    for (const tip of tips) {
      if (tip.tone !== tone || tip.id === "sample") continue;
      if (selected.some((item) => item.id === tip.id)) continue;
      if (selected.length >= 4) break;
      selected.push(tip);
    }
  }
  return selected.slice(0, 4);
}

export function buildView({ games, stats, snapshots, now = Date.now() }) {
  const nowSec = Math.floor(now / 1000);
  const chronoAll = (games || [])
    .map((game) => ({
      ...game,
      outcome: outcomeOf(game.result),
      openingName: prettifyOpening(game.openingUrl, game.eco),
    }))
    .filter((game) => typeof game.endTime === "number")
    .sort((a, b) => a.endTime - b.endTime || String(a.uuid).localeCompare(String(b.uuid)));

  const chess = chronoAll.filter((game) => !game.rules || game.rules === "chess");
  const pool = chess.length ? chess : chronoAll;

  const classes = TIME_CLASSES.filter((tc) => {
    const key = STAT_KEYS[tc];
    return Boolean(stats?.[key]) || pool.some((game) => game.timeClass === tc);
  });
  for (const game of pool) {
    if (game.timeClass && !classes.includes(game.timeClass)) classes.push(game.timeClass);
  }

  const totals = emptyBucket();
  const byColor = { white: emptyBucket(), black: emptyBucket() };
  const byTimeClass = {};
  for (const tc of classes) byTimeClass[tc] = emptyBucket();

  for (const game of pool) {
    addResult(totals, game.outcome);
    if (byColor[game.color]) addResult(byColor[game.color], game.outcome);
    if (!byTimeClass[game.timeClass]) byTimeClass[game.timeClass] = emptyBucket();
    addResult(byTimeClass[game.timeClass], game.outcome);
  }

  let streak = { type: null, count: 0 };
  if (pool.length) {
    const type = pool[pool.length - 1].outcome;
    let count = 0;
    for (let i = pool.length - 1; i >= 0; i -= 1) {
      if (pool[i].outcome !== type) break;
      count += 1;
    }
    streak = { type, count };
  }

  const form = pool.slice(-20).map((game) => ({
    outcome: game.outcome,
    timeClass: game.timeClass,
    endTime: game.endTime,
    opponent: game.opponent?.username || "",
  }));

  const openingMap = new Map();
  for (const game of pool) {
    const key = `${game.color}|${game.openingUrl || game.eco || game.openingName}`;
    if (!openingMap.has(key)) {
      openingMap.set(key, {
        color: game.color,
        name: game.openingName,
        url: game.openingUrl || null,
        eco: game.eco || null,
        ...emptyBucket(),
      });
    }
    addResult(openingMap.get(key), game.outcome);
  }
  const openings = { white: [], black: [] };
  for (const row of openingMap.values()) {
    row.score = scoreOf(row);
    if (openings[row.color]) openings[row.color].push(row);
  }
  for (const color of ["white", "black"]) {
    openings[color].sort((a, b) => b.games - a.games || (b.score ?? 0) - (a.score ?? 0));
    openings[color] = openings[color].slice(0, 8);
  }

  const endingCounts = { win: new Map(), loss: new Map() };
  for (const game of pool) {
    const reason = reasonFor(game);
    if (!reason || (game.outcome !== "win" && game.outcome !== "loss")) continue;
    const map = endingCounts[game.outcome];
    map.set(reason, (map.get(reason) || 0) + 1);
  }
  const toRows = (map) =>
    [...map.entries()]
      .map(([key, count]) => ({
        key,
        label: REASON_LABELS[key] || key,
        count,
      }))
      .sort((a, b) => b.count - a.count);
  const endings = { wins: toRows(endingCounts.win), losses: toRows(endingCounts.loss) };

  const snaps = Array.isArray(snapshots) ? snapshots : [];
  const statsCards = classes.map((tc) => {
    const block = stats?.[STAT_KEYS[tc]] || null;
    const mine = pool.filter((game) => game.timeClass === tc && typeof game.myRating === "number");
    if (!block && !mine.length) return null;
    const rating = block?.last?.rating ?? mine[mine.length - 1].myRating;
    const dayBase = baselineRating(tc, nowSec - 86400, pool, snaps);
    const weekBase = baselineRating(tc, nowSec - 7 * 86400, pool, snaps);
    return {
      id: tc,
      label: TIME_LABELS[tc] || tc,
      rating,
      rd: block?.last?.rd ?? null,
      date: block?.last?.date ?? mine[mine.length - 1]?.endTime ?? null,
      best: block?.best?.rating
        ? { rating: block.best.rating, date: block.best.date ?? null, game: block.best.game ?? null }
        : null,
      record: block?.record || {
        win: byTimeClass[tc]?.win || 0,
        loss: byTimeClass[tc]?.loss || 0,
        draw: byTimeClass[tc]?.draw || 0,
      },
      deltaDay: dayBase == null ? null : rating - dayBase,
      deltaWeek: weekBase == null ? null : rating - weekBase,
      timeControl: formatTimeControl(typicalTimeControl(mine)),
      games: mine.length,
    };
  }).filter(Boolean);

  const series = {};
  for (const tc of classes) {
    series[tc] = pool
      .filter((game) => game.timeClass === tc && typeof game.myRating === "number")
      .map((game) => ({ t: game.endTime * 1000, y: game.myRating }));
    const card = statsCards.find((item) => item.id === tc);
    const last = series[tc][series[tc].length - 1];
    if (card && last && card.rating !== last.y) {
      series[tc].push({ t: now, y: card.rating });
    }
  }

  const today = romeParts(nowSec).date;
  const dayCounts = new Map();
  const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({ hour, ...emptyBucket() }));
  const weekdayBuckets = new Map(WEEKDAYS.map((day) => [day.key, { ...day, ...emptyBucket() }]));

  for (const game of pool) {
    const parts = romeParts(game.endTime);
    if (!dayCounts.has(parts.date)) dayCounts.set(parts.date, emptyBucket());
    addResult(dayCounts.get(parts.date), game.outcome);
    if (parts.hour >= 0 && parts.hour <= 23) addResult(hourBuckets[parts.hour], game.outcome);
    const weekday = weekdayBuckets.get(parts.weekday);
    if (weekday) addResult(weekday, game.outcome);
  }

  const days = [];
  for (let i = 29; i >= 0; i -= 1) {
    const date = addDays(today, -i);
    const bucket = dayCounts.get(date) || emptyBucket();
    days.push({
      date,
      label: dayLabel(date),
      games: bucket.games,
      score: scoreOf(bucket),
    });
  }

  const thisMonday = mondayOnOrBefore(today);
  const weeks = [];
  for (let i = 11; i >= 0; i -= 1) {
    const monday = addDays(thisMonday, -7 * i);
    const bucket = emptyBucket();
    for (let d = 0; d < 7; d += 1) {
      const date = addDays(monday, d);
      const day = dayCounts.get(date);
      if (!day) continue;
      bucket.win += day.win;
      bucket.draw += day.draw;
      bucket.loss += day.loss;
      bucket.games += day.games;
    }
    weeks.push({
      id: isoWeek(monday),
      label: dayLabel(monday),
      games: bucket.games,
      score: scoreOf(bucket),
    });
  }

  const firstDate = pool.length ? romeParts(pool[0].endTime).date : today;
  let heatStart = mondayOnOrBefore(firstDate);
  const minStart = addDays(thisMonday, -7 * 15);
  const yearAgo = addDays(thisMonday, -7 * 52);
  if (heatStart > minStart) heatStart = minStart;
  if (heatStart < yearAgo) heatStart = yearAgo;
  const columns = [];
  for (let cursor = heatStart; cursor <= today; cursor = addDays(cursor, 7)) {
    const cells = [];
    for (let d = 0; d < 7; d += 1) {
      const date = addDays(cursor, d);
      const gamesN = dayCounts.get(date)?.games || 0;
      const outside = date > today;
      let level = 0;
      if (!outside && gamesN >= 1) level = gamesN === 1 ? 1 : gamesN === 2 ? 2 : gamesN <= 4 ? 3 : 4;
      cells.push({ date, games: outside ? 0 : gamesN, level, outside });
    }
    const firstOfMonth = cells.find((cell) => cell.date.endsWith("-01"));
    let month = "";
    if (cursor === heatStart) {
      month = shortMonth(cells.find((cell) => !cell.outside)?.date || cursor);
    } else if (firstOfMonth) {
      month = shortMonth(firstOfMonth.date);
    }
    columns.push({ month, cells });
  }

  const accuracy = pool
    .filter((game) => typeof game.accuracy === "number")
    .map((game) => ({
      t: game.endTime * 1000,
      y: game.accuracy,
      timeClass: game.timeClass,
    }));

  const previousByClass = {};
  const list = [];
  for (const game of pool) {
    const prev = previousByClass[game.timeClass];
    const delta =
      prev != null && typeof game.myRating === "number" ? game.myRating - prev : null;
    if (typeof game.myRating === "number") previousByClass[game.timeClass] = game.myRating;
    list.push({
      ...game,
      delta,
      timeLabel: formatTimeControl(game.timeControl),
    });
  }
  list.reverse();

  const byHour = hourBuckets.map((bucket) => ({
    hour: bucket.hour,
    label: String(bucket.hour).padStart(2, "0"),
    games: bucket.games,
    score: scoreOf(bucket),
  }));
  const byWeekday = WEEKDAYS.map((day) => {
    const bucket = weekdayBuckets.get(day.key);
    return {
      label: day.label,
      games: bucket.games,
      score: scoreOf(bucket),
    };
  });

  const official = { win: 0, draw: 0, loss: 0 };
  for (const card of statsCards) {
    official.win += card.record.win || 0;
    official.draw += card.record.draw || 0;
    official.loss += card.record.loss || 0;
  }
  const archiveDiffers =
    official.win + official.draw + official.loss > 0 &&
    (official.win !== totals.win || official.draw !== totals.draw || official.loss !== totals.loss);

  const insights = buildInsights({
    pool,
    totals,
    byColor,
    endings,
    statsCards,
    byHour,
    streak,
    openings,
  });

  return {
    now,
    classes,
    totals,
    score: scoreOf(totals),
    byColor: {
      white: { ...byColor.white, score: scoreOf(byColor.white) },
      black: { ...byColor.black, score: scoreOf(byColor.black) },
    },
    byTimeClass: Object.fromEntries(
      Object.entries(byTimeClass).map(([key, bucket]) => [key, { ...bucket, score: scoreOf(bucket) }]),
    ),
    streak,
    form,
    openings,
    endings,
    statsCards,
    series,
    days,
    weeks,
    byHour,
    byWeekday,
    heatmap: { columns },
    accuracy,
    list,
    archiveDiffers,
    insights,
    maxDay: days.reduce((max, day) => Math.max(max, day.games), 0),
  };
}
