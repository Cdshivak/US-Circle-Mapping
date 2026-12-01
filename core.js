(function (root) {
  "use strict";

  const MAX_RESULTS = 10;
  const MIN_RESULTS = 5;
  const MAX_RADIUS_MILES = 100;
  const EARTH_RADIUS_MILES = 3958.7613;
  const MILES_PER_DEG_LAT = 69.0;

  const US_STATES = new Set((
    "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT " +
    "NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC"
  ).split(" "));

  // Used only to resolve a bare city name that exists in several states.
  const PREFERRED_STATE = {
    "new york": "NY", "los angeles": "CA", "chicago": "IL", "houston": "TX",
    "phoenix": "AZ", "philadelphia": "PA", "san antonio": "TX", "san diego": "CA",
    "dallas": "TX", "san jose": "CA", "austin": "TX", "jacksonville": "FL",
    "columbus": "OH", "charlotte": "NC", "indianapolis": "IN", "san francisco": "CA",
    "seattle": "WA", "denver": "CO", "washington": "DC", "boston": "MA",
    "nashville": "TN", "detroit": "MI", "portland": "OR", "las vegas": "NV",
    "memphis": "TN", "louisville": "KY", "baltimore": "MD", "milwaukee": "WI",
    "albuquerque": "NM", "tucson": "AZ", "fresno": "CA", "sacramento": "CA",
    "kansas city": "MO", "atlanta": "GA", "omaha": "NE", "miami": "FL",
    "oakland": "CA", "minneapolis": "MN", "tulsa": "OK", "tampa": "FL",
    "new orleans": "LA", "cleveland": "OH", "honolulu": "HI", "orlando": "FL",
    "jersey city": "NJ", "buffalo": "NY", "richmond": "VA", "boise": "ID"
  };

  // "St. Louis" == "Saint Louis" == "st louis"; "NewYork" == "New York".
  function normalizeCity(name) {
    return String(name)
      .toLowerCase()
      .replace(/\./g, "")
      .replace(/\bsaint\b/g, "st")
      .replace(/\bmount\b/g, "mt")
      .replace(/\bfort\b/g, "ft")
      .replace(/[^a-z0-9]/g, "");
  }

  function parseLocationQuery(raw) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return null;

    if (/^\d{5}(?:-\d{4})?$/.test(trimmed)) {
      return { type: "zip", zip: trimmed.slice(0, 5) };
    }

    const cs = trimmed.match(/^([a-zA-Z\s.'-]+?)(?:\s*,\s*|\s+)([a-zA-Z]{2})$/);
    if (cs) {
      const state = cs[2].toUpperCase();
      if (US_STATES.has(state)) {
        return { type: "city_state", city: cs[1].trim(), state };
      }
      // fall through: "Salt Lake" is not "City, ST" with a bad state
    }

    if (/^[a-zA-Z\s.'-]+$/.test(trimmed)) {
      return { type: "city", city: trimmed };
    }
    return null;
  }

  function haversineMiles(lat1, lon1, lat2, lon2) {
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * EARTH_RADIUS_MILES * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // rows: [zip, city, state, lat, lon, lookupOnly]
  function buildIndex(rows) {
    const byZip = new Map();
    const byCityKey = new Map(); // normalizedCity -> Map(state -> rows[])
    for (const r of rows) {
      byZip.set(r[0], r);
      if (r[5]) continue; // lookup-only (organization-unique / non-city names)
      const k = normalizeCity(r[1]);
      let states = byCityKey.get(k);
      if (!states) byCityKey.set(k, (states = new Map()));
      let list = states.get(r[2]);
      if (!list) states.set(r[2], (list = []));
      list.push(r);
    }
    const cityList = [];
    for (const [key, states] of byCityKey) {
      for (const [state, list] of states) {
        cityList.push({ key, name: list[0][1], state, count: list.length });
      }
    }
    cityList.sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
    return { rows, byZip, byCityKey, cityList };
  }

  // Levenshtein with early exit once the distance must exceed max.
  function editDistance(a, b, max) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      let rowMin = i;
      for (let j = 1; j <= b.length; j++) {
        const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        cur[j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }

  // Type-ahead: [{label, value}], biggest cities (most ZIPs) first.
  function suggest(index, raw, limit) {
    limit = limit || 8;
    const q = String(raw || "").trim();
    if (!q) return [];

    if (/^\d{1,5}$/.test(q)) {
      const out = [];
      for (const r of index.rows) {
        if (r[0].startsWith(q)) {
          out.push({ label: `${r[0]} — ${r[1]}, ${r[2]}`, value: r[0] });
          if (out.length >= limit) break;
        }
      }
      return out;
    }

    function scan(cityPart, statePart) {
      const key = normalizeCity(cityPart);
      const out = [];
      if (!key) return out;
      for (const e of index.cityList) {
        if (!e.key.startsWith(key)) continue;
        if (statePart && !e.state.startsWith(statePart)) continue;
        const v = `${e.name}, ${e.state}`;
        out.push({ label: v, value: v });
        if (out.length >= limit) break;
      }
      return out;
    }

    let m = q.match(/^(.*?)\s*,\s*([a-zA-Z]*)$/);
    if (m) return scan(m[1], m[2].toUpperCase());

    let out = scan(q, "");
    if (out.length === 0) {
      m = q.match(/^(.*\S)\s+([a-zA-Z]{1,2})$/); // "austin t" / "austin tx"
      if (m) out = scan(m[1], m[2].toUpperCase());
    }
    return out;
  }

  // Misspelling candidates: [{name,state,distance}] best first.
  function closestCities(index, city, state, limit) {
    limit = limit || 3;
    const key = normalizeCity(city);
    if (key.length < 3) return [];
    const maxD = key.length <= 5 ? 1 : 2;

    function search(stateFilter) {
      const res = [];
      for (const e of index.cityList) {
        if (stateFilter && e.state !== stateFilter) continue;
        const d = editDistance(key, e.key, maxD);
        if (d <= maxD) res.push({ name: e.name, state: e.state, distance: d, count: e.count });
      }
      res.sort((a, b) => a.distance - b.distance || b.count - a.count);
      return res;
    }

    // Exact city name that exists, but in another state ("Austin, CA" -> Austin, TX).
    const exactElsewhere = [];
    const exactStates = index.byCityKey.get(key);
    if (exactStates) {
      for (const [st, list] of exactStates) {
        if (st !== state) exactElsewhere.push({ name: list[0][1], state: st, distance: 0, count: list.length });
      }
      exactElsewhere.sort((a, b) => b.count - a.count);
    }

    let res = state ? search(state) : [];
    if (res.length === 0 && exactElsewhere.length === 0) res = search(null);
    res = exactElsewhere.concat(res);
    return res.slice(0, limit).map(({ name, state, distance }) => ({ name, state, distance }));
  }

  // Returns { ok:true, center } or { ok:false, error }
  function resolveCenter(index, parsed) {
    if (parsed.type === "zip") {
      const r = index.byZip.get(parsed.zip);
      if (!r) return { ok: false, error: `ZIP ${parsed.zip} not found.` };
      return {
        ok: true,
        center: { lat: r[3], lon: r[4], city: r[1], state: r[2], label: `${r[1]}, ${r[2]}` }
      };
    }

    const states = index.byCityKey.get(normalizeCity(parsed.city));
    if (!states) return { ok: false, error: `City "${parsed.city}" not found.` };

    let state = parsed.state;
    if (!state) {
      if (states.size === 1) {
        state = [...states.keys()][0];
      } else {
        const pref = PREFERRED_STATE[parsed.city.toLowerCase().replace(/\s+/g, " ").trim()];
        if (pref && states.has(pref)) {
          state = pref;
        } else {
          return {
            ok: false,
            error: `"${parsed.city}" exists in multiple states (${[...states.keys()].sort().join(", ")}). Add a state, e.g. "${parsed.city}, ${[...states.keys()].sort()[0]}".`
          };
        }
      }
    }

    const list = states.get(state);
    if (!list) return { ok: false, error: `City "${parsed.city}, ${state}" not found.` };

    let latSum = 0, lonSum = 0;
    for (const r of list) { latSum += r[3]; lonSum += r[4]; }
    const city = list[0][1];
    return {
      ok: true,
      center: {
        lat: latSum / list.length,
        lon: lonSum / list.length,
        city, state,
        label: `${city}, ${state}`
      }
    };
  }

  // One entry per city (its nearest ZIP), nearest-first, origin city excluded.
  function findNearby(index, center, radiusMiles) {
    const dLat = radiusMiles / MILES_PER_DEG_LAT;
    const cosLat = Math.max(0.05, Math.cos((center.lat * Math.PI) / 180));
    const dLon = radiusMiles / (MILES_PER_DEG_LAT * cosLat);
    const originKey = normalizeCity(center.city) + "|" + center.state;

    const best = new Map();
    for (const r of index.rows) {
      if (r[5]) continue;
      if (Math.abs(r[3] - center.lat) > dLat || Math.abs(r[4] - center.lon) > dLon) continue;
      const key = normalizeCity(r[1]) + "|" + r[2];
      if (key === originKey) continue;
      const distance = haversineMiles(center.lat, center.lon, r[3], r[4]);
      if (distance > radiusMiles) continue;
      const prev = best.get(key);
      if (!prev || distance < prev.distance) {
        best.set(key, { name: r[1], state: r[2], zip: r[0], distance });
      }
    }
    const all = [...best.values()].sort((a, b) => a.distance - b.distance || a.zip.localeCompare(b.zip));
    return { results: all.slice(0, MAX_RESULTS), totalFound: all.length };
  }

  function formatOutput(center, radiusMiles, results, totalFound) {
    const lines = results.map((c) => `* ${c.name}, ${c.state} — ${c.zip}`);
    let text = `Location: ${center.label} — Radius: ${radiusMiles} miles\n\n${lines.join("\n")}`;
    if (totalFound < MIN_RESULTS) {
      text += `\n\nOnly ${totalFound} found in this radius. Increase the radius for more.`;
    }
    return text;
  }

  // "Austin, TX" OR "Pflugerville, TX" OR ... (searched city first, then nearby cities)
  function formatOrString(center, results) {
    const names = [center.label].concat(results.map((c) => `${c.name}, ${c.state}`));
    return names.map((n) => `"${n}"`).join(" OR ");
  }

  const api = {
    MAX_RESULTS, MIN_RESULTS, MAX_RADIUS_MILES,
    normalizeCity, parseLocationQuery, haversineMiles,
    buildIndex, resolveCenter, findNearby, formatOutput,
    suggest, closestCities, editDistance, formatOrString
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CircleCore = api;
})(typeof self !== "undefined" ? self : this);
