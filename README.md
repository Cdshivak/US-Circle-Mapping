# US Circle Mapping Extension

Offline browser extension. Enter a US location and a radius in miles; get 5–10 nearby cities with ZIP codes.

## Install in Chrome (from GitHub)
1. Click the green **Code** button → **Download ZIP** (or download the zip from **Releases**), then unzip it.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and select the unzipped folder that contains `manifest.json` (not a parent folder).
5. Click the puzzle-piece icon in the toolbar and pin **US Circle Mapping**.

Updating: download the new zip, replace the folder, then click the refresh icon on the extension's card in `chrome://extensions`. Works the same in Edge (`edge://extensions`) and Brave.

## Behavior
- **Input:** `City, ST` (`Austin, TX`, `New york, NY`, `St. Louis MO`), a bare city name (resolved only if unambiguous or a major city), or a 5-digit ZIP (ZIP+4 accepted).
- **Radius:** miles, greater than 0, **maximum 100**.
- **Output:** up to 10 cities, nearest first, one line per city using its nearest ZIP. The origin city is excluded. If fewer than 5 exist in the radius, the output says so instead of padding or failing silently.
- Enter key submits. "Copy results" copies the plain text.
- **Suggestions:** as you type, a dropdown lists matching cities (largest first) or ZIPs. Arrow keys + Enter, Escape, or click.
- **Auto-correct:** a unique one-letter misspelling (`Austn, TX`) is corrected automatically and the output says so. Anything less certain (transpositions, 2+ errors, a city that exists only in another state, e.g. `Austin, CA`) shows clickable "Did you mean" options instead of guessing. A typed state is never changed silently.

```text
Location: Austin, TX — Radius: 20 miles

* Pflugerville, TX — 78660
* Del Valle, TX — 78617
* Manchaca, TX — 78652
...
```

## Constraints (all met)
- USA only (50 states + DC), miles only.
- No login, no API keys, free.
- No saved data: nothing in `chrome.storage`/`localStorage`; closing the popup clears everything.
- **No network access.** Lookup runs against the bundled `data/zips.json` (31,752 active ZIPs). This replaces the earlier live API calls (the old design's ~300+ requests per search, sampling gaps, and rate-limit failures are gone). The manifest requests no permissions.

## How it works
- A city's center is the average of its ZIP centroids; a ZIP's center is its own centroid.
- Every ZIP within the radius (haversine, bounding-box prefiltered) is grouped by city; each city keeps its nearest ZIP.
- Organization-unique ZIPs and non-city names (military annexes, parcel services) are searchable by exact ZIP but never listed as nearby cities.
- Distances are to ZIP centroids, not city boundaries. USPS "city" names include neighborhoods (e.g., Astoria, Brooklyn).

## Files
`manifest.json` · `popup.html/css/js` (UI) · `core.js` (logic, unit-testable) · `data/zips.json` · `icons/` · `tests.js` (logic tests, `node tests.js`) · `ui.test.js` (popup tests, needs `npm i jsdom`)

## Updating the dataset
`data/zips.json` rows are `[zip, city, state, lat, lon, lookupOnly]`. Regenerate it from any ZIP source that has coordinates.

## Known limitation
Results use USPS postal city names. In metros where one big city's name covers many suburbs (Austin, Houston, Jacksonville), a small radius can legitimately return few or no *other* cities. Increase the radius.
