#!/usr/bin/env node
/**
 * Scarica i dati pubblici di Chess.com e scrive JSON compatti in data/.
 * Lo username si legge solo da config.json.
 * Le richieste sono sequenziali. Un 429 aspetta e riprova.
 * I mesi più vecchi del precedente si scaricano una sola volta.
 * I file vengono riscritti solo se il contenuto è cambiato.
 * Uno snapshot del rating viene accodato solo se i numeri sono diversi dall'ultimo.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  packPlayer,
  packSnapshot,
  packStats,
  snapshotSignature,
} from "../js/model.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "data");
const API = "https://api.chess.com/pub";
const USER_AGENT =
  "chess-dashboard/1.0 (https://github.com/crisdisclafani/chess-dashboard; contact: cris@crisandcris.net)";
const GAP_MS = 400;

const config = JSON.parse(fs.readFileSync(path.join(ROOT, "config.json"), "utf8"));
const USERNAME = String(config.username || "").trim();

if (!/^[A-Za-z0-9_-]{2,30}$/.test(USERNAME)) {
  console.error("Username non valido in config.json. Usa 2–30 caratteri: lettere, cifre, _ o -.");
  process.exit(1);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url) {
  let wait = 2000;
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const res = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
      },
    });
    if (res.status === 429 || res.status >= 500) {
      const retryAfter = Number(res.headers.get("retry-after"));
      const delay =
        Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 120000) : wait;
      console.warn(`HTTP ${res.status} su ${url} — attendo ${delay} ms (tentativo ${attempt}/6)`);
      await sleep(delay);
      wait = Math.min(wait * 2, 60000);
      continue;
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status} per ${url} ${body.slice(0, 200)}`);
    }
    return res.json();
  }
  throw new Error(`Troppi tentativi per ${url}`);
}

function header(pgn, key) {
  if (!pgn) return null;
  const match = pgn.match(new RegExp(`^\\[${key}\\s+"([^"]*)"\\]`, "m"));
  return match ? match[1] : null;
}

function monthFromUrl(url) {
  const match = String(url).match(/\/games\/(\d{4})\/(\d{2})$/);
  return match ? `${match[1]}-${match[2]}` : null;
}

function monthFromEnd(epoch) {
  const date = new Date(epoch * 1000);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function ym(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = `${JSON.stringify(value, null, 2)}\n`;
  fs.writeFileSync(file, text);
}

function parseGame(raw, month) {
  const me = USERNAME.toLowerCase();
  const white = raw.white || {};
  const black = raw.black || {};
  let color;
  let mine;
  let opp;
  if ((white.username || "").toLowerCase() === me) {
    color = "white";
    mine = white;
    opp = black;
  } else if ((black.username || "").toLowerCase() === me) {
    color = "black";
    mine = black;
    opp = white;
  } else {
    return null;
  }

  const pgn = raw.pgn || "";
  let accuracy = null;
  if (raw.accuracies && typeof raw.accuracies === "object") {
    const value = color === "white" ? raw.accuracies.white : raw.accuracies.black;
    if (typeof value === "number") accuracy = value;
  }

  const allowed = new Set(["bullet", "blitz", "rapid", "daily"]);
  const timeClass = allowed.has(raw.time_class) ? raw.time_class : raw.time_class || "rapid";

  return {
    uuid: raw.uuid || raw.url,
    url: raw.url,
    endTime: raw.end_time,
    month: month || (raw.end_time ? monthFromEnd(raw.end_time) : null),
    timeClass,
    timeControl: raw.time_control || "",
    rated: Boolean(raw.rated),
    rules: raw.rules || "chess",
    color,
    result: mine.result || "",
    opponentResult: opp.result || "",
    myRating: typeof mine.rating === "number" ? mine.rating : null,
    opponent: {
      username: opp.username || "sconosciuto",
      rating: typeof opp.rating === "number" ? opp.rating : null,
    },
    eco: header(pgn, "ECO"),
    openingUrl: header(pgn, "ECOUrl") || raw.eco || null,
    accuracy,
  };
}

async function main() {
  console.log(`Chess.com · ${USERNAME}`);
  console.log(`User-Agent: ${USER_AGENT}`);

  const playerRaw = await fetchJson(`${API}/player/${encodeURIComponent(USERNAME)}`);
  await sleep(GAP_MS);
  const statsRaw = await fetchJson(`${API}/player/${encodeURIComponent(USERNAME)}/stats`);
  await sleep(GAP_MS);
  const archivesRaw = await fetchJson(`${API}/player/${encodeURIComponent(USERNAME)}/games/archives`);
  await sleep(GAP_MS);

  const now = new Date();
  const current = ym(now);
  const previous = ym(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));
  const urls = Array.isArray(archivesRaw.archives) ? archivesRaw.archives : [];

  const statePath = path.join(DATA, "archive-state.json");
  const gamesPath = path.join(DATA, "games.json");
  const summaryPath = path.join(DATA, "summary.json");
  const historyPath = path.join(DATA, "ratings-history.json");

  const state = readJson(statePath, { completeMonths: {} });
  state.completeMonths ||= {};
  const existingGames = readJson(gamesPath, { username: USERNAME, games: [] });

  const toFetch = [];
  for (const url of urls) {
    const month = monthFromUrl(url);
    if (!month) continue;
    const recent = month === current || month === previous;
    const known = state.completeMonths[month];
    if (recent || !known) toFetch.push({ url, month });
    else console.log(`Salto ${month}: già in archivio (${known.games} partite).`);
  }

  const refetch = new Set(toFetch.map((item) => item.month));
  const kept = (existingGames.games || []).filter((game) => {
    const month = game.month || (game.endTime ? monthFromEnd(game.endTime) : null);
    return month && !refetch.has(month);
  });

  const byId = new Map();
  for (const game of kept) {
    if (game?.uuid) byId.set(game.uuid, game);
  }

  for (const item of toFetch) {
    console.log(`Scarico ${item.url}`);
    const payload = await fetchJson(item.url);
    await sleep(GAP_MS);
    const list = Array.isArray(payload.games) ? payload.games : [];
    for (const raw of list) {
      const parsed = parseGame(raw, item.month);
      if (parsed?.uuid) byId.set(parsed.uuid, parsed);
    }
    if (item.month !== current && item.month !== previous) {
      state.completeMonths[item.month] = {
        games: list.length,
        fetchedAt: now.toISOString(),
      };
    } else if (state.completeMonths[item.month]) {
      delete state.completeMonths[item.month];
    }
    console.log(`  ${item.month}: ${list.length} partite`);
  }

  const games = [...byId.values()].sort(
    (a, b) => a.endTime - b.endTime || String(a.uuid).localeCompare(String(b.uuid)),
  );

  const player = packPlayer(playerRaw);
  const stats = packStats(statsRaw);
  const generatedAt = now.toISOString();

  let changed = false;

  const prevGames = readJson(gamesPath, null);
  if (!prevGames || JSON.stringify(prevGames.games) !== JSON.stringify(games) || prevGames.username !== USERNAME) {
    writeJson(gamesPath, { username: USERNAME, generatedAt, games });
    changed = true;
    console.log(`games.json aggiornato (${games.length} partite).`);
  } else {
    console.log("games.json invariato.");
  }

  const summary = { username: USERNAME, generatedAt, player, stats };
  const prevSummary = readJson(summaryPath, null);
  const summarySig = (doc) => JSON.stringify({ username: doc?.username, player: doc?.player, stats: doc?.stats });
  if (!prevSummary || summarySig(prevSummary) !== summarySig(summary)) {
    writeJson(summaryPath, summary);
    changed = true;
    console.log("summary.json aggiornato.");
  } else {
    console.log("summary.json invariato.");
  }

  const history = readJson(historyPath, { username: USERNAME, snapshots: [] });
  history.username = USERNAME;
  history.snapshots ||= [];
  const snap = packSnapshot(stats, generatedAt);
  const last = history.snapshots[history.snapshots.length - 1];
  if (!last || snapshotSignature(last) !== snapshotSignature(snap)) {
    history.snapshots.push(snap);
    writeJson(historyPath, history);
    changed = true;
    console.log(`ratings-history.json: snapshot #${history.snapshots.length}.`);
  } else {
    console.log("ratings-history.json invariato.");
  }

  const prevState = readJson(statePath, null);
  if (JSON.stringify(prevState) !== JSON.stringify(state)) {
    writeJson(statePath, state);
    changed = true;
    console.log("archive-state.json aggiornato.");
  }

  console.log(changed ? "Dati cambiati: il workflow può fare commit." : "Nessun cambiamento: niente commit.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
