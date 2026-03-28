CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guardian_id TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  release_year INTEGER,
  genre TEXT,
  guardian_rating INTEGER,
  reviewer TEXT,
  review_url TEXT,
  tmdb_id INTEGER,
  poster_url TEXT,
  review_date TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_title ON reviews(title);
CREATE INDEX IF NOT EXISTS idx_release_year ON reviews(release_year);
CREATE INDEX IF NOT EXISTS idx_guardian_rating ON reviews(guardian_rating);
