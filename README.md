# Guardian Film Reviews

Searchable/sortable film review browser. Pulls reviews from The Guardian, enriches with TMDB data (year, genre, poster), serves an interactive htmx-powered table.

## Setup

```bash
npm install
```

Add API keys to `.env`:

```
GUARDIAN_API_KEY=your-key    # https://open-platform.theguardian.com/access/
TMDB_API_KEY=your-key        # https://www.themoviedb.org/settings/api
SCRAPER_MAX_PAGES=5          # pages per run (50 reviews/page)
PORT=3000
```

## Scraping

```bash
# Fetch reviews (pages 1 through SCRAPER_MAX_PAGES)
node src/scraper.js

# Resume from a specific page
node src/scraper.js --start-page 6

# Re-enrich existing rows from TMDB (no Guardian API calls)
node src/scraper.js --refresh-tmdb
```

Each page costs 1 Guardian API request. Free tier allows 500/day.
Duplicates are handled via upsert, so overlapping runs are safe.

## Running

```bash
npm start
# http://localhost:3000
```

## Features

- Text search, genre/rating/year filters
- Sortable columns (title, year, rating, date)
- Pagination (20 per page)
- Dark mode (auto-detects OS preference, manual toggle in header)
