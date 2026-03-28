require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const { upsertMany } = require("./db");

const GUARDIAN_API_KEY = process.env.GUARDIAN_API_KEY;
const TMDB_API_KEY = process.env.TMDB_API_KEY;
const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w200";
const MAX_PAGES = parseInt(process.env.SCRAPER_MAX_PAGES) || 5;

if (!GUARDIAN_API_KEY || !TMDB_API_KEY) {
  console.error("Missing GUARDIAN_API_KEY or TMDB_API_KEY in .env");
  process.exit(1);
}

const TMDB_GENRES = {};

async function fetchTmdbGenres() {
  const res = await fetch(
    `https://api.themoviedb.org/3/genre/movie/list?api_key=${TMDB_API_KEY}&language=en-US`
  );
  if (!res.ok) throw new Error(`TMDB genre list failed: ${res.status}`);
  const data = await res.json();
  for (const g of data.genres) TMDB_GENRES[g.id] = g.name;
}

async function fetchGuardianPage(page) {
  const params = new URLSearchParams({
    tag: "film/film,tone/reviews",
    "show-fields": "starRating,headline,byline,thumbnail",
    "page-size": "50",
    page: String(page),
    "api-key": GUARDIAN_API_KEY,
  });
  const res = await fetch(`https://content.guardianapis.com/search?${params}`);
  if (!res.ok) throw new Error(`Guardian API error: ${res.status}`);
  const data = await res.json();
  return data.response;
}

function extractMovieTitle(headline) {
  let title = headline;
  title = title.replace(/\s*review\s*[–—-].*$/i, "");
  title = title.replace(/\s*[–—-]\s*review.*$/i, "");
  title = title.replace(/\s*review$/i, "");
  title = title.replace(/\s*\d+\/\d+\s*$/, "");
  title = title.replace(/\s*★+\s*$/, "");
  return title.trim();
}

async function searchTmdb(title) {
  const params = new URLSearchParams({
    api_key: TMDB_API_KEY,
    query: title,
    language: "en-US",
  });
  const res = await fetch(`https://api.themoviedb.org/3/search/movie?${params}`);
  if (!res.ok) return null;
  const data = await res.json();
  if (!data.results || data.results.length === 0) return null;
  const movie = data.results[0];
  return {
    tmdb_id: movie.id,
    release_year: movie.release_date ? parseInt(movie.release_date.substring(0, 4)) : null,
    genre: movie.genre_ids.map((id) => TMDB_GENRES[id]).filter(Boolean).join(", "),
    poster_url: movie.poster_path ? `${TMDB_IMAGE_BASE}${movie.poster_path}` : null,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function refreshTmdb() {
  const db = require("./db").getDb();
  console.log("Fetching TMDB genre list...");
  await fetchTmdbGenres();

  const rows = db.prepare("SELECT id, title FROM reviews").all();
  console.log(`Re-enriching ${rows.length} existing reviews from TMDB...`);

  const update = db.prepare(
    "UPDATE reviews SET release_year = @release_year, genre = @genre, tmdb_id = @tmdb_id, poster_url = @poster_url, title = @title WHERE id = @id"
  );

  let updated = 0;
  for (const row of rows) {
    const cleanTitle = extractMovieTitle(row.title);
    const tmdb = await searchTmdb(cleanTitle);
    if (tmdb) {
      update.run({ id: row.id, title: cleanTitle, ...tmdb });
      updated++;
      console.log(`  ✓ ${cleanTitle} → ${tmdb.genre || "no genre"} (${tmdb.release_year || "?"})`);
    } else {
      update.run({ id: row.id, title: cleanTitle, release_year: null, genre: null, tmdb_id: null, poster_url: null });
      console.log(`  ✗ ${cleanTitle} — no TMDB match`);
    }
    await sleep(250);
  }
  console.log(`Done. Updated ${updated}/${rows.length} reviews.`);
}

function parseArgs() {
  const args = { startPage: 1 };
  for (let i = 2; i < process.argv.length; i++) {
    if (process.argv[i] === "--start-page" && process.argv[i + 1]) {
      args.startPage = parseInt(process.argv[++i]);
    }
  }
  return args;
}

async function run() {
  const { startPage } = parseArgs();
  console.log("Fetching TMDB genre list...");
  await fetchTmdbGenres();

  let page = startPage;
  let totalPages = Infinity;
  let totalFetched = 0;
  const endPage = startPage + MAX_PAGES - 1;

  while (page <= Math.min(totalPages, endPage)) {
    console.log(`Fetching Guardian page ${page}/${totalPages === Infinity ? "?" : totalPages}...`);
    const response = await fetchGuardianPage(page);
    totalPages = response.pages;
    const results = response.results || [];

    if (results.length === 0) {
      console.log("  No more results.");
      break;
    }

    const reviews = [];
    for (const item of results) {
      const fields = item.fields || {};
      const headline = fields.headline || item.webTitle || "";
      const movieTitle = extractMovieTitle(headline);

      const review = {
        guardian_id: item.id,
        title: movieTitle,
        release_year: null,
        genre: null,
        guardian_rating: fields.starRating ? parseInt(fields.starRating) : null,
        reviewer: fields.byline || null,
        review_url: item.webUrl,
        tmdb_id: null,
        poster_url: null,
        review_date: item.webPublicationDate ? item.webPublicationDate.substring(0, 10) : null,
      };

      const tmdb = await searchTmdb(movieTitle);
      if (tmdb) {
        review.tmdb_id = tmdb.tmdb_id;
        review.release_year = tmdb.release_year;
        review.genre = tmdb.genre;
        review.poster_url = tmdb.poster_url;
      }

      reviews.push(review);
      await sleep(250);
    }

    upsertMany(reviews);
    totalFetched += reviews.length;
    console.log(`  Inserted ${reviews.length} reviews (total this run: ${totalFetched})`);
    page++;
  }

  const nextPage = page <= totalPages ? page : null;
  console.log(`Done. ${totalFetched} reviews saved.`);
  if (nextPage) {
    console.log(`Resume with: node src/scraper.js --start-page ${nextPage}`);
  } else {
    console.log("All pages scraped.");
  }
}

const cmd = process.argv[2];
if (cmd === "--refresh-tmdb") {
  refreshTmdb().catch((err) => {
    console.error("TMDB refresh failed:", err);
    process.exit(1);
  });
} else {
  run().catch((err) => {
    console.error("Scraper failed:", err);
    process.exit(1);
  });
}
