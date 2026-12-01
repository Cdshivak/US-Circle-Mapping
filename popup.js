const locationInput = document.getElementById("location-input");
const radiusInput = document.getElementById("radius-input");
const searchBtn = document.getElementById("search-btn");
const copyBtn = document.getElementById("copy-btn");
const outputEl = document.getElementById("output");
const suggestionsEl = document.getElementById("suggestions");
const dymEl = document.getElementById("did-you-mean");
const orBlock = document.getElementById("or-block");
const orOutput = document.getElementById("or-output");
const copyOrBtn = document.getElementById("copy-or-btn");

let indexPromise = null;
let activeIdx = -1;
let currentSuggestions = [];

// Loaded once per popup open; nothing is persisted anywhere.
function getIndex() {
  if (!indexPromise) {
    indexPromise = fetch(chrome.runtime.getURL("data/zips.json"))
      .then((r) => {
        if (!r.ok) throw new Error("dataset load failed");
        return r.json();
      })
      .then((rows) => CircleCore.buildIndex(rows));
  }
  return indexPromise;
}

function show(text, copyable) {
  outputEl.textContent = text;
  copyBtn.hidden = !copyable;
  copyBtn.textContent = "Copy results";
  dymEl.hidden = true;
  dymEl.textContent = "";
  orBlock.hidden = true;
  orOutput.value = "";
  copyOrBtn.textContent = "Copy OR string";
}

// ---------- suggestions dropdown ----------
function closeSuggestions() {
  suggestionsEl.hidden = true;
  suggestionsEl.textContent = "";
  locationInput.setAttribute("aria-expanded", "false");
  currentSuggestions = [];
  activeIdx = -1;
}

function setActive(i) {
  const items = suggestionsEl.children;
  if (activeIdx >= 0 && items[activeIdx]) items[activeIdx].classList.remove("active");
  activeIdx = i;
  if (i >= 0 && items[i]) {
    items[i].classList.add("active");
    items[i].scrollIntoView({ block: "nearest" });
  }
}

function pickSuggestion(i) {
  const s = currentSuggestions[i];
  if (!s) return;
  locationInput.value = s.value;
  closeSuggestions();
  radiusInput.focus();
}

async function renderSuggestions() {
  const q = locationInput.value;
  if (!q.trim()) { closeSuggestions(); return; }
  try {
    const index = await getIndex();
    if (locationInput.value !== q) return; // stale
    const list = CircleCore.suggest(index, q, 8);
    if (list.length === 0 || (list.length === 1 && list[0].value.toLowerCase() === q.trim().toLowerCase())) {
      closeSuggestions();
      return;
    }
    currentSuggestions = list;
    suggestionsEl.textContent = "";
    list.forEach((s, i) => {
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      li.textContent = s.label;
      li.addEventListener("mousedown", (e) => { e.preventDefault(); pickSuggestion(i); });
      suggestionsEl.appendChild(li);
    });
    activeIdx = -1;
    suggestionsEl.hidden = false;
    locationInput.setAttribute("aria-expanded", "true");
  } catch {
    closeSuggestions();
  }
}

locationInput.addEventListener("input", renderSuggestions);
locationInput.addEventListener("blur", closeSuggestions);
locationInput.addEventListener("keydown", (e) => {
  const open = !suggestionsEl.hidden;
  if (e.key === "ArrowDown" && open) {
    e.preventDefault();
    setActive((activeIdx + 1) % currentSuggestions.length);
  } else if (e.key === "ArrowUp" && open) {
    e.preventDefault();
    setActive(activeIdx <= 0 ? currentSuggestions.length - 1 : activeIdx - 1);
  } else if (e.key === "Escape" && open) {
    e.preventDefault();
    closeSuggestions();
  } else if (e.key === "Enter") {
    if (open && activeIdx >= 0) { e.preventDefault(); pickSuggestion(activeIdx); }
    else { closeSuggestions(); handleSearch(); }
  }
});

// ---------- search ----------
function showDidYouMean(candidates, originalError) {
  show(originalError, false);
  dymEl.hidden = false;
  const label = document.createElement("div");
  label.className = "dym-label";
  label.textContent = "Did you mean:";
  dymEl.appendChild(label);
  for (const c of candidates) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `${c.name}, ${c.state}`;
    b.addEventListener("click", () => {
      locationInput.value = `${c.name}, ${c.state}`;
      handleSearch();
    });
    dymEl.appendChild(b);
  }
}

async function handleSearch() {
  closeSuggestions();
  const parsed = CircleCore.parseLocationQuery(locationInput.value);
  const radius = Number(radiusInput.value);

  if (!parsed) {
    show("Invalid location. Use 'City, ST' (e.g., Austin, TX), a city name, or a 5-digit ZIP.", false);
    return;
  }
  if (!radiusInput.value.trim() || !Number.isFinite(radius) || radius <= 0) {
    show("Enter a radius greater than 0 (miles).", false);
    return;
  }
  if (radius > CircleCore.MAX_RADIUS_MILES) {
    show(`Maximum radius is ${CircleCore.MAX_RADIUS_MILES} miles.`, false);
    return;
  }

  searchBtn.disabled = true;
  show("Searching...", false);
  try {
    const index = await getIndex();
    let res = CircleCore.resolveCenter(index, parsed);
    let correctedNote = "";

    if (!res.ok && parsed.type !== "zip" && /not found/.test(res.error)) {
      const cands = CircleCore.closestCities(index, parsed.city, parsed.state, 4);
      if (cands.length === 0) {
        show(res.error, false);
        return;
      }
      // Auto-correct only a unique 1-letter misspelling, and never change a state the user typed.
      const confident =
        cands[0].distance === 1 &&
        (cands.length === 1 || cands[1].distance > 1) &&
        (!parsed.state || cands[0].state === parsed.state);
      if (!confident) {
        showDidYouMean(cands, res.error);
        return;
      }
      const typed = locationInput.value.trim();
      const fixed = `${cands[0].name}, ${cands[0].state}`;
      res = CircleCore.resolveCenter(index, { type: "city_state", city: cands[0].name, state: cands[0].state });
      locationInput.value = fixed;
      correctedNote = `Auto-corrected "${typed}" to "${fixed}".\n\n`;
    }

    if (!res.ok) { show(res.error, false); return; }

    const { results, totalFound } = CircleCore.findNearby(index, res.center, radius);
    if (results.length === 0) {
      show(`${correctedNote}No other cities found within ${radius} miles of ${res.center.label}. Increase the radius.`, false);
      return;
    }
    show(correctedNote + CircleCore.formatOutput(res.center, radius, results, totalFound), true);
    orOutput.value = CircleCore.formatOrString(res.center, results);
    orBlock.hidden = false;
  } catch {
    indexPromise = null; // allow retry
    show("Could not load the built-in ZIP dataset. Reload the extension.", false);
  } finally {
    searchBtn.disabled = false;
  }
}

copyBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(outputEl.textContent);
    copyBtn.textContent = "Copied";
  } catch {
    copyBtn.textContent = "Copy failed";
  }
});

copyOrBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(orOutput.value);
    copyOrBtn.textContent = "Copied";
  } catch {
    orOutput.select();
    copyOrBtn.textContent = "Press Ctrl+C";
  }
});

searchBtn.addEventListener("click", handleSearch);
radiusInput.addEventListener("keydown", (e) => { if (e.key === "Enter") handleSearch(); });
