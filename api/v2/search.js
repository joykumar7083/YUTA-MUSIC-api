const AUDIOUS_BASE = "https://api.audius.co/v1";
const JAMENDO_BASE = "https://api.jamendo.com/v3.0";

function send(res, status, body) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=300");
  return res.send(JSON.stringify(body));
}

function cleanText(value) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value);
}

function imageFromAudius(track) {
  const artwork = track.artwork || {};
  return artwork["1000x1000"] || artwork["480x480"] || artwork["150x150"] || "";
}

function mapAudius(track) {
  const id = cleanText(track.id);
  const downloadable = track.is_downloadable === true || track.downloadable === true;
  return {
    id: "audius:" + id,
    source: "audius",
    sourceId: id,
    title: cleanText(track.title),
    artist: cleanText(track.user && (track.user.name || track.user.handle)),
    album: "",
    imageUrl: imageFromAudius(track),
    audioUrl: "/api/v2/stream?source=audius&id=" + encodeURIComponent(id),
    duration: Number(track.duration || 0),
    downloadable,
    downloadUrl: downloadable ? "/api/v2/download?source=audius&id=" + encodeURIComponent(id) : "",
    permalink: cleanText(track.permalink),
    language: cleanText(track.language),
    license: cleanText(track.license),
  };
}

function mapJamendo(track) {
  const id = cleanText(track.id);
  const downloadable = track.audiodownload_allowed === true;
  return {
    id: "jamendo:" + id,
    source: "jamendo",
    sourceId: id,
    title: cleanText(track.name),
    artist: cleanText(track.artist_name),
    album: cleanText(track.album_name),
    imageUrl: cleanText(track.album_image || track.image),
    audioUrl: cleanText(track.audio),
    duration: Number(track.duration || 0),
    downloadable,
    downloadUrl: downloadable ? "/api/v2/download?source=jamendo&id=" + encodeURIComponent(id) : "",
    permalink: cleanText(track.shareurl),
    license: cleanText(track.license_ccurl),
  };
}

async function audiusSearch(query, limit) {
  const url = new URL(AUDIOUS_BASE + "/tracks/search");
  url.searchParams.set("query", query);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("app_name", "YUTA_MUSIC");
  const headers = { Accept: "application/json" };
  if (process.env.AUDIUS_API_KEY) headers["x-api-key"] = process.env.AUDIUS_API_KEY;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error("Audius returned HTTP " + response.status);
  const json = await response.json();
  return (json.data || []).map(mapAudius).filter(t => t.sourceId && t.title && t.audioUrl);
}

async function jamendoSearch(query, limit) {
  const clientId = process.env.JAMENDO_CLIENT_ID;
  if (!clientId) return [];
  const url = new URL(JAMENDO_BASE + "/tracks/");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("format", "json");
  url.searchParams.set("search", query);
  url.searchParams.set("limit", String(Math.min(limit, 50)));
  url.searchParams.set("audioformat", "flac");
  url.searchParams.set("include", "musicinfo");
  const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error("Jamendo returned HTTP " + response.status);
  const json = await response.json();
  return (json.results || []).map(mapJamendo).filter(t => t.sourceId && t.title && t.audioUrl);
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") return send(res, 204, {});
  if (req.method !== "GET") return send(res, 405, { success: false, error: "Method not allowed" });
  const query = cleanText(req.query.q || req.query.query);
  if (!query) return send(res, 400, { success: false, error: "Query parameter q is required" });
  if (query.length > 160) return send(res, 400, { success: false, error: "Query is too long" });
  const limit = Math.max(1, Math.min(30, Number.parseInt(req.query.limit || "20", 10) || 20));
  const requested = cleanText(req.query.source || "all").toLowerCase();
  const tasks = [];
  if (requested === "all" || requested === "audius") tasks.push(["audius", audiusSearch(query, limit)]);
  if (requested === "all" || requested === "jamendo") tasks.push(["jamendo", jamendoSearch(query, limit)]);
  if (!tasks.length) return send(res, 400, { success: false, error: "source must be all, audius, or jamendo" });
  const settled = await Promise.allSettled(tasks.map(([, promise]) => promise));
  const results = [];
  const providers = {};
  settled.forEach((item, index) => {
    const name = tasks[index][0];
    if (item.status === "fulfilled") {
      providers[name] = { ok: true, count: item.value.length };
      results.push(...item.value);
    } else {
      providers[name] = { ok: false, error: item.reason && item.reason.message ? item.reason.message : "Provider unavailable" };
    }
  });
  const unique = new Map();
  for (const track of results) unique.set(track.id, track);
  return send(res, 200, {
    success: true,
    query,
    count: unique.size,
    providers,
    results: Array.from(unique.values()).slice(0, limit * tasks.length),
  });
}
