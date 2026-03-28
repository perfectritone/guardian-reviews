require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const express = require("express");
const fs = require("fs");
const path = require("path");
const { queryReviews, getDistinctGenres } = require("./db");

const app = express();
const PORT = process.env.PORT || 3000;

app.use("/public", express.static(path.join(__dirname, "..", "public")));

const indexHtml = fs.readFileSync(path.join(__dirname, "views", "index.html"), "utf-8");

app.get("/", (_req, res) => {
  const genres = getDistinctGenres();
  const genreOptions = genres.map((g) => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join("");
  const html = indexHtml.replace("{{GENRE_OPTIONS}}", genreOptions);
  res.type("html").send(html);
});

app.get("/reviews", (req, res) => {
  const { rows, total, page, totalPages } = queryReviews(req.query);
  const currentSort = req.query.sort || "review_date";
  const currentOrder = req.query.order || "desc";

  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(req.query)) {
    if (k !== "sort" && k !== "order" && k !== "page" && v) params.set(k, v);
  }

  function sortUrl(col) {
    const p = new URLSearchParams(params);
    p.set("sort", col);
    p.set("order", currentSort === col && currentOrder === "asc" ? "desc" : "asc");
    return `/reviews?${p}`;
  }

  function sortIndicator(col) {
    if (currentSort !== col) return "";
    return currentOrder === "asc" ? " &#9650;" : " &#9660;";
  }

  function pageUrl(p) {
    const ps = new URLSearchParams(params);
    ps.set("sort", currentSort);
    ps.set("order", currentOrder);
    ps.set("page", String(p));
    return `/reviews?${ps}`;
  }

  let html = `<table>
  <thead>
    <tr>
      <th class="poster-col"></th>
      <th><a hx-get="${sortUrl("title")}" hx-target="#results" hx-push-url="false">Title${sortIndicator("title")}</a></th>
      <th><a hx-get="${sortUrl("release_year")}" hx-target="#results" hx-push-url="false">Year${sortIndicator("release_year")}</a></th>
      <th>Genre</th>
      <th><a hx-get="${sortUrl("guardian_rating")}" hx-target="#results" hx-push-url="false">Rating${sortIndicator("guardian_rating")}</a></th>
      <th>Reviewer</th>
      <th><a hx-get="${sortUrl("review_date")}" hx-target="#results" hx-push-url="false">Date${sortIndicator("review_date")}</a></th>
    </tr>
  </thead>
  <tbody>`;

  if (rows.length === 0) {
    html += `<tr><td colspan="7" class="empty">No reviews found.</td></tr>`;
  }

  for (const r of rows) {
    const stars = r.guardian_rating ? "★".repeat(r.guardian_rating) + "☆".repeat(5 - r.guardian_rating) : "—";
    const poster = r.poster_url
      ? `<img src="${escapeHtml(r.poster_url)}" alt="" loading="lazy">`
      : `<span class="no-poster">🎬</span>`;
    html += `
    <tr>
      <td class="poster-col">${poster}</td>
      <td><a href="${escapeHtml(r.review_url)}" target="_blank" rel="noopener">${escapeHtml(r.title)}</a></td>
      <td>${r.release_year || "—"}</td>
      <td>${escapeHtml(r.genre || "—")}</td>
      <td class="rating">${stars}</td>
      <td>${escapeHtml(r.reviewer || "—")}</td>
      <td>${r.review_date || "—"}</td>
    </tr>`;
  }

  html += `</tbody></table>`;

  html += `<div class="pagination">`;
  html += `<span>${total} review${total !== 1 ? "s" : ""} found</span>`;
  if (totalPages > 1) {
    html += `<span class="page-links">`;
    if (page > 1) {
      html += `<a hx-get="${pageUrl(page - 1)}" hx-target="#results" hx-push-url="false">← Prev</a> `;
    }
    html += `Page ${page} of ${totalPages}`;
    if (page < totalPages) {
      html += ` <a hx-get="${pageUrl(page + 1)}" hx-target="#results" hx-push-url="false">Next →</a>`;
    }
    html += `</span>`;
  }
  html += `</div>`;

  res.type("html").send(html);
});

function escapeHtml(str) {
  if (!str) return "";
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
