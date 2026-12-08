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
    if (source === "jamendo") {
      const clientId = process.env.JAMENDO_CLIENT_ID;
      if (!clientId) return json(res, 503, { success: false, error: "Jamendo is not configured" });
      const metaUrl = new URL(JAMENDO_BASE + "/tracks/");
      metaUrl.searchParams.set("client_id", clientId);
      metaUrl.searchParams.set("format", "json");
      metaUrl.searchParams.set("id", id);
      metaUrl.searchParams.set("limit", "1");
      const metaResponse = await fetch(metaUrl, { signal: AbortSignal.timeout(9000) });
      if (!metaResponse.ok) return json(res, 502, { success: false, error: "Jamendo metadata unavailable" });
      const track = ((await metaResponse.json()).results || [])[0];
      if (!track || track.audiodownload_allowed !== true) {
        return json(res, 403, { success: false, error: "The artist has not enabled downloads for this track" });
      }
      const fileUrl = new URL(JAMENDO_BASE + "/tracks/file/");
      fileUrl.searchParams.set("client_id", clientId);
      fileUrl.searchParams.set("id", id);
      fileUrl.searchParams.set("audioformat", "flac");
      fileUrl.searchParams.set("action", "download");
      const fileResponse = await fetch(fileUrl, { redirect: "manual", signal: AbortSignal.timeout(10000) });
      target = fileResponse.headers.get("location");
      if (!fileResponse.ok && fileResponse.status !== 302 && fileResponse.status !== 301 && fileResponse.status !== 307 && fileResponse.status !== 308) {
        return json(res, fileResponse.status, { success: false, error: "Jamendo download unavailable" });
      }
    } else if (source === "audius") {
      const headers = {};
      if (process.env.AUDIUS_API_KEY) headers["x-api-key"] = process.env.AUDIUS_API_KEY;
      const metaUrl = new URL(AUDIOUS_BASE + "/tracks/" + encodeURIComponent(id));
      metaUrl.searchParams.set("app_name", "YUTA_MUSIC");
      const metaResponse = await fetch(metaUrl, { headers, signal: AbortSignal.timeout(9000) });
      if (!metaResponse.ok) return json(res, 502, { success: false, error: "Audius metadata unavailable" });
      const payload = await metaResponse.json();
      const track = payload.data;
      if (!track || !(track.is_downloadable === true || track.downloadable === true)) {
        return json(res, 403, { success: false, error: "This Audius track is not marked downloadable" });
      }
      const fileUrl = new URL(AUDIOUS_BASE + "/tracks/" + encodeURIComponent(id) + "/download");
      fileUrl.searchParams.set("app_name", "YUTA_MUSIC");
      const fileResponse = await fetch(fileUrl, { headers, redirect: "manual", signal: AbortSignal.timeout(10000) });
      target = fileResponse.headers.get("location");
      if (!fileResponse.ok && fileResponse.status !== 302 && fileResponse.status !== 301 && fileResponse.status !== 307 && fileResponse.status !== 308) {
        return json(res, fileResponse.status, { success: false, error: "Audius download unavailable" });
      }
    } else {
      return json(res, 400, { success: false, error: "Unsupported source" });
    }
    if (!target || !/^https:\/\//i.test(target)) return json(res, 502, { success: false, error: "Provider did not return a download URL" });
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");
    res.statusCode = 302;
    res.setHeader("Location", target);
    return res.end();
  } catch (error) {
    return json(res, 502, { success: false, error: error.message || "Download provider error" });
  }
}
