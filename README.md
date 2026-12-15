# Indonesia Trending — katalog Nuvio

Addon katalog (format Stremio, jalan di Nuvio) berisi 4 baris:

1. 🔥 Film Trending di Indonesia — trending TMDB minggu ini + tersedia streaming di region ID
2. 🔥 Series Trending di Indonesia — sama, untuk series
3. 🇮🇩 Film Indonesia Trending — origin country ID, urut popularitas TMDB
4. 🇮🇩 Series Indonesia Trending — sama, untuk series

Data hanya dari database film/series TMDB (bahasa `id-ID`). Ini katalog saja:
tidak menyediakan stream/subtitle. ID judul memakai IMDb (`tt...`) supaya addon
stream & metadata yang sudah terpasang di Nuvio langsung mengenalinya.

Catatan jujur: TMDB tidak punya data "trending per negara". Baris 1–2 adalah
proksi terdekat dari database: daftar trending TMDB minggu ini yang disaring
hanya judul yang benar-benar tersedia streaming di Indonesia.

## Cara kerja

Addon ini statis: `generate.mjs` menarik data TMDB lalu menulis
`docs/manifest.json` + `docs/catalog/{movie,series}/*.json`.
GitHub Actions menjalankannya tiap hari dan GitHub Pages menyajikannya,
jadi tidak perlu server yang menyala terus.

## Deploy (sekali saja)

1. Buat repo GitHub publik, push folder ini.
2. Settings → Secrets and variables → Actions → tambah secret `TMDB_API_KEY`
   (gratis dari https://www.themoviedb.org/settings/api).
3. Settings → Pages → Source: branch `main`, folder `/docs`.
4. Jalankan workflow "Update katalog" sekali dari tab Actions.
5. Di Nuvio: Settings → Content & Discovery → Addons → paste
   `https://<username>.github.io/<repo>/manifest.json` → Install.

## Tes lokal

```bash
node generate.mjs --mock --out /tmp/nuvio-test   # struktur saja, tanpa API key
TMDB_API_KEY=xxx node generate.mjs              # data asli ke docs/
```

This product uses the TMDB API but is not endorsed or certified by TMDB.
