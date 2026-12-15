#!/usr/bin/env node
// Nuvio/Stremio catalog addon (static JSON) — data: TMDB only.
// Catalogs:
//  1. Film Trending di Indonesia   — populer + tersedia streaming di region ID
//  2. Series Trending di Indonesia — populer + tersedia streaming di region ID
//  3. Film Indonesia Trending      — origin country ID, urut popularitas
//  4. Series Indonesia Trending    — origin country ID, urut popularitas
// IDs are IMDb (tt...) so stream/meta addons already in Nuvio recognise them.
// Usage: TMDB_API_KEY=xxx node generate.mjs [--out docs] [--mock]

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
const mock = args.includes("--mock");
const empty = args.includes("--empty"); // manifest + katalog kosong (sebelum API key masuk)
const outDir = path.resolve(args[args.indexOf("--out") + 1] && args.includes("--out")
  ? args[args.indexOf("--out") + 1] : "docs");
const API_KEY = process.env.TMDB_API_KEY || "";
const BASE = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p";
const LANG = "id-ID";
const MAX_ITEMS = 60;

if (!mock && !empty && !API_KEY) {
  console.error("TMDB_API_KEY belum diisi. Ambil gratis di themoviedb.org/settings/api");
  process.exit(1);
}

async function tmdb(pathname, params = {}) {
  const url = new URL(BASE + pathname);
  url.searchParams.set("api_key", API_KEY);
  url.searchParams.set("language", LANG);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`TMDB ${pathname} -> HTTP ${res.status}`);
  return res.json();
}

const iso = (d) => d.toISOString().slice(0, 10);
const TODAY = iso(new Date());
const monthsAgo = (n) => { const d = new Date(); d.setMonth(d.getMonth() - n); return iso(d); };

const CATALOGS = [
  {
    // Sudah rilis (bukan upcoming), rilis 18 bulan terakhir, tersedia streaming di ID.
    type: "movie", id: "id-trending-movie", name: "🔥 Film Trending di Indonesia",
    endpoint: "/discover/movie",
    params: { watch_region: "ID", with_watch_monetization_types: "flatrate|free|ads",
              sort_by: "popularity.desc", include_adult: "false", "vote_count.gte": "20",
              "primary_release_date.gte": monthsAgo(18), "primary_release_date.lte": TODAY },
  },
  {
    // Ada episode tayang 12 bulan terakhir (series lama yang masih jalan ikut),
    // tersedia streaming di ID.
    type: "series", id: "id-trending-series", name: "🔥 Series Trending di Indonesia",
    endpoint: "/discover/tv",
    params: { watch_region: "ID", with_watch_monetization_types: "flatrate|free|ads",
              sort_by: "popularity.desc", include_adult: "false", "vote_count.gte": "10",
              "air_date.gte": monthsAgo(12), "air_date.lte": TODAY },
  },
  {
    type: "movie", id: "indonesia-movie", name: "🇮🇩 Film Indonesia Trending",
    endpoint: "/discover/movie",
    params: { with_origin_country: "ID", sort_by: "popularity.desc",
              include_adult: "false", "vote_count.gte": "3",
              "primary_release_date.lte": TODAY },
  },
  {
    type: "series", id: "indonesia-series", name: "🇮🇩 Series Indonesia Trending",
    endpoint: "/discover/tv",
    params: { with_origin_country: "ID", sort_by: "popularity.desc",
              include_adult: "false", "vote_count.gte": "3",
              "first_air_date.lte": TODAY },
  },
];

let genreMap = { movie: {}, series: {} };
async function loadGenres() {
  if (empty) return;
  if (mock) { genreMap = { movie: { 28: "Action" }, series: { 18: "Drama" } }; return; }
  for (const [type, ep] of [["movie", "/genre/movie/list"], ["series", "/genre/tv/list"]]) {
    const data = await tmdb(ep);
    for (const g of data.genres || []) genreMap[type][g.id] = g.name;
  }
}

async function imdbId(type, tmdbId) {
  if (mock) return `tt${String(tmdbId).padStart(7, "0")}`;
  try {
    if (type === "movie") {
      const d = await tmdb(`/movie/${tmdbId}`);
      return d.imdb_id || null;
    }
    const d = await tmdb(`/tv/${tmdbId}/external_ids`);
    return d.imdb_id || null;
  } catch { return null; }
}

function toMeta(type, item, imdb) {
  const date = item.release_date || item.first_air_date || "";
  return {
    id: imdb,
    type,
    name: item.title || item.name,
    poster: item.poster_path ? `${IMG}/w500${item.poster_path}` : undefined,
    posterShape: "poster",
    background: item.backdrop_path ? `${IMG}/w780${item.backdrop_path}` : undefined,
    description: item.overview || undefined,
    releaseInfo: date ? date.slice(0, 4) : undefined,
    imdbRating: item.vote_average ? Number(item.vote_average.toFixed(1)) : undefined,
    genres: (item.genre_ids || []).map((g) => genreMap[type][g]).filter(Boolean),
  };
}

async function buildCatalog(cat) {
  if (empty) return [];
  let items = [];
  if (mock) {
    items = Array.from({ length: 3 }, (_, i) => ({
      id: 1000 + i, title: `Contoh ${cat.name} ${i + 1}`, name: `Contoh ${cat.name} ${i + 1}`,
      poster_path: "/mock.jpg", backdrop_path: "/mock-bg.jpg", overview: "Mock untuk tes struktur.",
      release_date: "2026-01-01", first_air_date: "2026-01-01", vote_average: 7.5,
      genre_ids: [cat.type === "movie" ? 28 : 18],
    }));
  } else {
    for (let page = 1; page <= 3 && items.length < MAX_ITEMS; page++) {
      const data = await tmdb(cat.endpoint, { ...cat.params, page: String(page) });
      // Fallback en-US: judul non-Latin (mis. Hangul) & sinopsis kosong di id-ID
      const en = await tmdb(cat.endpoint, { ...cat.params, page: String(page), language: "en-US" });
      const enById = new Map((en.results || []).map((r) => [r.id, r]));
      for (const item of data.results || []) {
        const alt = enById.get(item.id);
        if (alt) {
          const title = item.title || item.name || "";
          const altTitle = alt.title || alt.name || "";
          if (/[^\u0000-\u024F]/.test(title) && altTitle && !/[^\u0000-\u024F]/.test(altTitle)) {
            if (item.title !== undefined) item.title = altTitle; else item.name = altTitle;
          }
          if (!item.overview && alt.overview) item.overview = alt.overview;
        }
        items.push(item);
      }
    }
  }
  const seen = new Set();
  const metas = [];
  for (const item of items) {
    if (metas.length >= MAX_ITEMS || seen.has(item.id) || !item.poster_path) continue;
    seen.add(item.id);
    const imdb = await imdbId(cat.type, item.id);
    if (!imdb) continue; // tanpa IMDb ID, addon stream di Nuvio tidak akan mengenalinya
    metas.push(toMeta(cat.type, item, imdb));
  }
  return metas;
}

const manifest = {
  id: "id.fachri.nuvio.indonesia-trending",
  version: "1.0.0",
  name: "Indonesia Trending",
  description: "Film & series trending di Indonesia + film & series Indonesia trending. Data dari TMDB, diperbarui harian. Katalog saja, tanpa stream.",
  resources: ["catalog"],
  types: ["movie", "series"],
  idPrefixes: ["tt"],
  catalogs: CATALOGS.map(({ type, id, name }) => ({ type, id, name })),
  behaviorHints: { configurable: false },
};

await loadGenres();
await mkdir(path.join(outDir, "catalog/movie"), { recursive: true });
await mkdir(path.join(outDir, "catalog/series"), { recursive: true });
await writeFile(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
for (const cat of CATALOGS) {
  const metas = await buildCatalog(cat);
  const file = path.join(outDir, "catalog", cat.type, `${cat.id}.json`);
  await writeFile(file, JSON.stringify({ metas }, null, 2) + "\n");
  console.log(`${cat.name}: ${metas.length} judul -> ${path.relative(process.cwd(), file)}`);
}
console.log(`manifest.json -> ${path.relative(process.cwd(), path.join(outDir, "manifest.json"))}`);
