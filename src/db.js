const Database = require("better-sqlite3");
const fs = require("fs");
const path = require("path");

const DB_PATH = path.join(__dirname, "..", "db", "reviews.db");
const SCHEMA_PATH = path.join(__dirname, "..", "db", "schema.sql");

let db;

function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    const schema = fs.readFileSync(SCHEMA_PATH, "utf-8");
    db.exec(schema);
  }
  return db;
}

function upsertReview(review) {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO reviews (guardian_id, title, release_year, genre, guardian_rating, reviewer, review_url, tmdb_id, poster_url, review_date)
    VALUES (@guardian_id, @title, @release_year, @genre, @guardian_rating, @reviewer, @review_url, @tmdb_id, @poster_url, @review_date)
    ON CONFLICT(guardian_id) DO UPDATE SET
      title = excluded.title,
      release_year = excluded.release_year,
      genre = excluded.genre,
      guardian_rating = excluded.guardian_rating,
      reviewer = excluded.reviewer,
      review_url = excluded.review_url,
      tmdb_id = excluded.tmdb_id,
      poster_url = excluded.poster_url,
      review_date = excluded.review_date
  `);
  return stmt.run(review);
}

function upsertMany(reviews) {
  const db = getDb();
  const tx = db.transaction((items) => {
    for (const r of items) upsertReview(r);
  });
  tx(reviews);
}

function queryReviews({ q, genre, min_rating, max_rating, year_from, year_to, sort, order, page } = {}) {
  const db = getDb();
  const conditions = [];
  const params = {};
  const pageSize = 20;
  const pageNum = Math.max(1, parseInt(page) || 1);

  if (q) {
    conditions.push("title LIKE @q");
    params.q = `%${q}%`;
  }
  if (genre) {
    conditions.push("genre LIKE @genre");
    params.genre = `%${genre}%`;
  }
  if (min_rating) {
    conditions.push("guardian_rating >= @min_rating");
    params.min_rating = parseInt(min_rating);
  }
  if (max_rating) {
    conditions.push("guardian_rating <= @max_rating");
    params.max_rating = parseInt(max_rating);
  }
  if (year_from) {
    conditions.push("release_year >= @year_from");
    params.year_from = parseInt(year_from);
  }
  if (year_to) {
    conditions.push("release_year <= @year_to");
    params.year_to = parseInt(year_to);
  }

  const allowedSorts = ["title", "release_year", "guardian_rating", "review_date"];
  const sortCol = allowedSorts.includes(sort) ? sort : "review_date";
  const sortOrder = order === "asc" ? "ASC" : "DESC";

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const countRow = db.prepare(`SELECT COUNT(*) as total FROM reviews ${where}`).get(params);
  const total = countRow.total;
  const totalPages = Math.ceil(total / pageSize);
  const offset = (pageNum - 1) * pageSize;

  const rows = db.prepare(
    `SELECT * FROM reviews ${where} ORDER BY ${sortCol} ${sortOrder} LIMIT @limit OFFSET @offset`
  ).all({ ...params, limit: pageSize, offset });

  return { rows, total, page: pageNum, totalPages };
}

function getDistinctGenres() {
  const db = getDb();
  const rows = db.prepare("SELECT DISTINCT genre FROM reviews WHERE genre IS NOT NULL").all();
  const genres = new Set();
  for (const row of rows) {
    for (const g of row.genre.split(",")) {
      const trimmed = g.trim();
      if (trimmed) genres.add(trimmed);
    }
  }
  return [...genres].sort();
}

module.exports = { getDb, upsertReview, upsertMany, queryReviews, getDistinctGenres };
