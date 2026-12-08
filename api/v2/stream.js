const AUDIOUS_BASE = "https://api.audius.co/v1";
const JAMENDO_BASE = "https://api.jamendo.com/v3.0";

function json(res, status, body) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Cache-Control", "no-store");
  return res.send(JSON.stringify(body));
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") return json(res, 204, {});
  if (req.method !== "GET") return json(res, 405, { success: false, error: "Method not allowed" });
  const source = String(req.query.source || "");
  const id = String(req.query.id || "");
  if (!id || id.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    return json(res, 400, { success: false, error: "A valid track id is required" });
  }
  try {
    let target;
    if (source === "audius") {
      const url = new URL(AUDIOUS_BASE + "/tracks/" + encodeURIComponent(id) + "/stream");
      url.searchParams.set("app_name", "YUTA_MUSIC");
      const headers = {};
      if (process.env.AUDIUS_API_KEY) headers["x-api-key"] = process.env.AUDIUS_API_KEY;
      const upstream = await fetch(url, { method: "GET", headers, redirect: "manual", signal: AbortSignal.timeout(10000) });
      target = upstream.headers.get("location");
      if (!upstream.ok && upstream.status !== 302 && upstream.status !== 301 && upstream.status !== 307 && upstream.status !== 308) {
        return json(res, upstream.status, { success: false, error: "Audius stream unavailable" });
      }
    } else if (source === "jamendo") {
      const clientId = process.env.JAMENDO_CLIENT_ID;
      if (!clientId) return json(res, 503, { success: false, error: "Jamendo is not configured" });
      const url = new URL(JAMENDO_BASE + "/tracks/");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("format", "json");
      url.searchParams.set("id", id);
      url.searchParams.set("audioformat", "flac");
      const upstream = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(9000) });
      if (!upstream.ok) return json(res, upstream.status, { success: false, error: "Jamendo track unavailable" });
      const payload = await upstream.json();
      const track = (payload.results || [])[0];
      target = track && track.audio;
    } else {
      return json(res, 400, { success: false, error: "Unsupported source" });
    }
    if (!target || !/^https:\/\//i.test(target)) return json(res, 404, { success: false, error: "Stream URL unavailable" });
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");
    res.statusCode = 302;
    res.setHeader("Location", target);
    return res.end();
  } catch (error) {
    return json(res, 502, { success: false, error: error.message || "Stream provider error" });
  }
}
