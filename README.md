# YUTA MUSIC API

Node.js serverless music discovery API for the personal YUTA MUSIC Android app. The existing legacy JioSaavn-compatible Flask routes remain available; new provider aggregation routes live under `/api/v2`.

## Vercel deployment

Deploy this repository to Vercel using the Hobby plan for personal, non-commercial use. The Node.js functions do metadata/search work and issue short redirects to provider-hosted audio. They do **not** proxy, cache, or store full audio files.

### Environment variables

- `JAMENDO_CLIENT_ID` (optional): create a free read-only app at https://developer.jamendo.com/. Jamendo results are omitted when this is not set.
- `AUDIUS_API_KEY` (optional): Audius read-only API key for higher rate limits. Basic read endpoints may work without it.

Set these in Vercel Project Settings → Environment Variables, then redeploy.

## Endpoints

### `GET /api/v2/search?q=term&limit=20&source=all`

Searches Audius and, when configured, Jamendo concurrently. `source` may be `all`, `audius`, or `jamendo`. Returns a unified list:

```json
{
  "success": true,
  "query": "ambient",
  "count": 1,
  "providers": { "audius": { "ok": true, "count": 1 } },
  "results": [{
    "id": "audius:123",
    "source": "audius",
    "sourceId": "123",
    "title": "Track title",
    "artist": "Artist",
    "album": "",
    "imageUrl": "https://...",
    "audioUrl": "/api/v2/stream?source=audius&id=123",
    "duration": 180,
    "downloadable": false,
    "downloadUrl": ""
  }]
}
```

### `GET /api/v2/stream?source=audius|jamendo&id=TRACK_ID`

Returns a temporary HTTP redirect to the provider's own stream URL. It never relays the audio bytes through Vercel.

### `GET /api/v2/download?source=audius|jamendo&id=TRACK_ID`

Checks the provider's download permission flag before redirecting. Jamendo downloads require `audiodownload_allowed=true`; Audius downloads require the provider metadata to mark the track downloadable. A denied download returns HTTP 403.

## Rights and limitations

- This API does not unlock Spotify, JioSaavn, or other subscription-only catalogues.
- Audius and Jamendo have their own catalogues; this is not every commercial song in every language.
- Jamendo's API requires a registered client ID. Follow its current app terms and each track's license.
- Only offer offline downloads when the provider explicitly permits them. A stream URL is not automatically a download license.
- The existing Flask endpoints are unofficial JioSaavn-compatible integration and are retained for backwards compatibility; they are not represented as an officially licensed catalogue.
- Vercel Hobby is for personal, non-commercial use. Audio is delivered directly by the provider, not through Vercel.

## Local smoke test

Use Node.js 20+ and run a Vercel local dev environment, or invoke the handlers through the Vercel CLI. The provider API can be tested without committing API keys; Jamendo simply returns no results until `JAMENDO_CLIENT_ID` is configured.
