// CineVault Main Application Logic

(function () {
  const WATCHLIST_STORAGE = "cinevault_watchlist_v1";

  const state = {
    catalog: (window.CINEVAULT_DATA || []).map((item) => ({ ...item })),
    liveResults: [],
    hydratedCache: new Map(),
    category: "all",
    genre: "all",
    era: "all",
    sort: "featured",
    query: "",
    isSearchingLive: false,
    heroIndex: 0,
    activeDetailItem: null,
    activeDetailTab: "overview",
    activeSeason: 1,
    watchlist: loadWatchlist(),
    compareList: []
  };

  // DOM References
  const el = {
    brandHome: document.getElementById("brandHome"),
    searchForm: document.getElementById("searchForm"),
    searchInput: document.getElementById("searchInput"),
    searchDropdown: document.getElementById("searchDropdown"),
    categoryTabs: document.getElementById("categoryTabs"),
    genreFilter: document.getElementById("genreFilter"),
    eraFilter: document.getElementById("eraFilter"),
    sortSelect: document.getElementById("sortSelect"),
    heroSpotlight: document.getElementById("heroSpotlight"),
    searchBanner: document.getElementById("searchBanner"),
    searchBannerTitle: document.getElementById("searchBannerTitle"),
    searchBannerSubtitle: document.getElementById("searchBannerSubtitle"),
    liveSourcesStatus: document.getElementById("liveSourcesStatus"),
    clearSearchBtn: document.getElementById("clearSearchBtn"),
    catalogHeading: document.getElementById("catalogHeading"),
    catalogSubheading: document.getElementById("catalogSubheading"),
    resultCount: document.getElementById("resultCount"),
    cardsGrid: document.getElementById("cardsGrid"),
    emptyState: document.getElementById("emptyState"),
    emptyTitle: document.getElementById("emptyTitle"),
    emptyDesc: document.getElementById("emptyDesc"),
    emptyResetBtn: document.getElementById("emptyResetBtn"),
    detailModal: document.getElementById("detailModal"),
    detailModalBody: document.getElementById("detailModalBody"),
    closeDetailModal: document.getElementById("closeDetailModal"),
    compareToggleBtn: document.getElementById("compareToggleBtn"),
    compareCount: document.getElementById("compareCount"),
    compareModal: document.getElementById("compareModal"),
    compareModalBody: document.getElementById("compareModalBody"),
    closeCompareModal: document.getElementById("closeCompareModal"),
    clearCompareBtn: document.getElementById("clearCompareBtn"),
    watchlistTabBtn: document.getElementById("watchlistTabBtn"),
    watchlistCount: document.getElementById("watchlistCount"),
    apiSettingsBtn: document.getElementById("apiSettingsBtn"),
    settingsModal: document.getElementById("settingsModal"),
    closeSettingsModal: document.getElementById("closeSettingsModal"),
    apiKeysForm: document.getElementById("apiKeysForm"),
    tmdbKeyInput: document.getElementById("tmdbKeyInput"),
    omdbKeyInput: document.getElementById("omdbKeyInput"),
    clearKeysBtn: document.getElementById("clearKeysBtn"),
    settingsFeedback: document.getElementById("settingsFeedback"),
    toast: document.getElementById("toast")
  };

  // Utilities
  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatMoney(num, fallbackText) {
    if (typeof num === "number" && !Number.isNaN(num) && num > 0) {
      if (num >= 1e9) return `$${(num / 1e9).toFixed(2)}B`;
      if (num >= 1e6) return `$${(num / 1e6).toFixed(1)}M`;
      if (num >= 1e3) return `$${(num / 1e3).toFixed(0)}K`;
      return `$${num.toLocaleString()}`;
    }
    if (fallbackText) return fallbackText;
    return "—";
  }

  function formatExactMoney(num) {
    if (typeof num === "number" && !Number.isNaN(num) && num > 0) {
      return `$${num.toLocaleString()}`;
    }
    return "Not Reported";
  }

  function getCountdownLabel(dateStr, status) {
    if (!dateStr || dateStr === "TBA") return status === "upcoming" ? "Upcoming (TBA)" : "Date TBA";
    const dt = new Date(dateStr);
    if (Number.isNaN(dt.getTime())) return dateStr;
    const diffDays = Math.ceil((dt.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    if (diffDays > 0) {
      if (diffDays === 1) return "Releases Tomorrow";
      if (diffDays <= 60) return `In ${diffDays} days`;
      const months = Math.round(diffDays / 30);
      return `In ~${months} mo`;
    }
    return dateStr;
  }

  function getPrimaryRating(item) {
    if (item.ratings?.imdb) return { label: `★ ${item.ratings.imdb}`, score: item.ratings.imdb };
    if (item.ratings?.rottenTomatoes) return { label: `🍅 ${item.ratings.rottenTomatoes}%`, score: item.ratings.rottenTomatoes / 10 };
    if (item.ratings?.audienceHype) return { label: `🔥 ${item.ratings.audienceHype}% Hype`, score: item.ratings.audienceHype / 10 };
    return { label: "New / TBA", score: 0 };
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      el.toast.classList.add("hidden");
    }, 2800);
  }

  function loadWatchlist() {
    try {
      const parsed = JSON.parse(localStorage.getItem(WATCHLIST_STORAGE) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveWatchlist() {
    try {
      localStorage.setItem(WATCHLIST_STORAGE, JSON.stringify(state.watchlist));
    } catch {
      // Ignore quota
    }
    el.watchlistCount.textContent = String(state.watchlist.length);
  }

  function isInWatchlist(id) {
    return state.watchlist.some((w) => w.id === id);
  }

  function toggleWatchlist(item) {
    const idx = state.watchlist.findIndex((w) => w.id === item.id);
    if (idx >= 0) {
      state.watchlist.splice(idx, 1);
      showToast(`Removed "${item.title}" from Watchlist`);
    } else {
      state.watchlist.unshift(item);
      showToast(`Saved "${item.title}" to Watchlist`);
    }
    saveWatchlist();
    renderCatalog();
    if (state.activeDetailItem?.id === item.id) {
      renderDetailModal(state.activeDetailItem);
    }
  }

  function isInCompare(id) {
    return state.compareList.some((c) => c.id === id);
  }

  function toggleCompare(item) {
    const idx = state.compareList.findIndex((c) => c.id === item.id);
    if (idx >= 0) {
      state.compareList.splice(idx, 1);
      showToast(`Removed "${item.title}" from comparison`);
    } else {
      if (state.compareList.length >= 2) {
        state.compareList.shift();
      }
      state.compareList.push(item);
      showToast(
        state.compareList.length === 2
          ? `Ready to compare "${state.compareList[0].title}" vs "${state.compareList[1].title}"`
          : `Added "${item.title}" — pick 1 more title to compare`
      );
    }
    updateCompareBadge();
    renderCatalog();
  }

  function updateCompareBadge() {
    const n = state.compareList.length;
    el.compareCount.textContent = String(n);
    el.compareCount.classList.toggle("hidden", n === 0);
  }

  // Populate Genres Dropdown
  function populateGenreFilter() {
    const genres = new Set();
    state.catalog.forEach((item) => (item.genres || []).forEach((g) => genres.add(g)));
    const sorted = Array.from(genres).sort();
    el.genreFilter.innerHTML =
      `<option value="all">All Genres</option>` +
      sorted.map((g) => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join("");
  }

  // Update Live Sources Status Indicator
  function updateSourcesStatusUI() {
    const keys = window.CineVaultAPI.getKeys();
    const parts = ["TVMaze", "Wikipedia"];
    if (keys.tmdb) parts.push("TMDB");
    if (keys.omdb) parts.push("OMDb");
    el.liveSourcesStatus.textContent = `Live: ${parts.join(" + ")}`;
  }

  // Hero Spotlight Rendering
  function getHeroCandidates() {
    const featuredIds = ["avengers-doomsday", "dune-part-three", "oppenheimer", "severance", "breaking-bad"];
    return featuredIds
      .map((id) => state.catalog.find((c) => c.id === id))
      .filter(Boolean);
  }

  function renderHero() {
    if (state.query || state.category === "watchlist") {
      el.heroSpotlight.classList.add("hidden");
      return;
    }
    el.heroSpotlight.classList.remove("hidden");

    const candidates = getHeroCandidates();
    if (!candidates.length) return;
    const item = candidates[state.heroIndex % candidates.length];
    const isUpcoming = item.status === "upcoming";
    const countdown = isUpcoming ? getCountdownLabel(item.releaseDate, item.status) : item.releaseDate;
    const ratingInfo = getPrimaryRating(item);

    const earningsStat =
      item.financials?.worldwide
        ? formatMoney(item.financials.worldwide)
        : item.financials?.budget
          ? `${formatMoney(item.financials.budget)} (Est. Budget)`
          : "TBA";

    el.heroSpotlight.innerHTML = `
      ${item.poster ? `<div class="hero-bg-art" style="background-image:url('${escapeHtml(item.poster)}')"></div>` : ""}
      <div class="hero-bg-overlay"></div>
      <div class="hero-left">
        <div class="hero-kicker">
          <span>${isUpcoming ? "● Upcoming Spotlight" : "★ Featured Dossier"}</span>
          <span>•</span>
          <span>${item.type === "series" ? "Web Series" : "Feature Film"}</span>
        </div>
        <h1 class="hero-title">${escapeHtml(item.title)}</h1>
        <div class="hero-meta-row">
          <span class="badge ${isUpcoming ? "badge-upcoming" : item.type === "series" ? "badge-series" : "badge-movie"}">
            ${isUpcoming ? `Upcoming • ${escapeHtml(countdown)}` : escapeHtml(String(item.year))}
          </span>
          <span>${escapeHtml((item.genres || []).slice(0, 3).join(" • "))}</span>
          <span>•</span>
          <span>${escapeHtml(item.director || "See Credits")}</span>
        </div>
        <p class="hero-summary">${escapeHtml(item.summary)}</p>
        <div class="hero-actions">
          <button type="button" class="primary-btn" id="heroExploreBtn">Explore Full Dossier</button>
          <button type="button" class="secondary-btn" id="heroWatchlistBtn">
            ${isInWatchlist(item.id) ? "✓ In Watchlist" : "+ Add to Watchlist"}
          </button>
        </div>
        <div class="hero-switcher" aria-label="Switch spotlight title">
          ${candidates
            .map(
              (_, i) =>
                `<button type="button" class="hero-dot ${i === state.heroIndex % candidates.length ? "active" : ""}" data-hero-idx="${i}" aria-label="Show spotlight ${i + 1}"></button>`
            )
            .join("")}
        </div>
      </div>

      <div class="hero-right">
        <div class="hero-stats-card">
          <div class="hero-stat-item">
            <span class="hero-stat-label">Rating / Hype</span>
            <span class="hero-stat-val gold">${escapeHtml(ratingInfo.label)}</span>
          </div>
          <div class="hero-stat-item">
            <span class="hero-stat-label">${item.financials?.worldwide ? "Worldwide Box Office" : "Production Budget"}</span>
            <span class="hero-stat-val emerald">${escapeHtml(earningsStat)}</span>
          </div>
          <div class="hero-stat-item">
            <span class="hero-stat-label">${item.type === "series" ? "Seasons / Episodes" : "Runtime"}</span>
            <span class="hero-stat-val">${
              item.type === "series" && item.seasonsCount
                ? `${item.seasonsCount} Seasons (${item.episodesCount || "?"} Eps)`
                : escapeHtml(item.runtime || "TBA")
            }</span>
          </div>
          <div class="hero-stat-item">
            <span class="hero-stat-label">Lead Cast</span>
            <span class="hero-stat-val">${escapeHtml((item.characters || []).slice(0, 2).map((c) => c.actor).join(", ") || "TBA")}</span>
          </div>
        </div>
      </div>
    `;

    document.getElementById("heroExploreBtn")?.addEventListener("click", () => openDossier(item));
    document.getElementById("heroWatchlistBtn")?.addEventListener("click", () => {
      toggleWatchlist(item);
      renderHero();
    });
    el.heroSpotlight.querySelectorAll(".hero-dot").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.heroIndex = parseInt(btn.dataset.heroIdx, 10) || 0;
        renderHero();
      });
    });
  }

  // Filtering & Sorting Logic
  function getFilteredItems() {
    let items = [];

    if (state.query) {
      const q = state.query.toLowerCase();
      const localMatches = state.catalog.filter((item) => {
        const hay = [
          item.title,
          item.director,
          ...(item.genres || []),
          ...(item.characters || []).map((c) => `${c.name} ${c.actor}`)
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });

      const merged = [...localMatches];
      const seen = new Set(localMatches.map((m) => `${m.title.toLowerCase().replace(/[^a-z0-9]/g, "")}-${m.type}`));
      for (const live of state.liveResults) {
        const key = `${live.title.toLowerCase().replace(/[^a-z0-9]/g, "")}-${live.type}`;
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(live);
        }
      }
      items = merged;
    } else if (state.category === "watchlist") {
      items = [...state.watchlist];
    } else {
      items = [...state.catalog];
    }

    // Category Filter
    if (state.category === "upcoming") {
      items = items.filter((i) => i.status === "upcoming");
    } else if (state.category === "movie") {
      items = items.filter((i) => i.type === "movie");
    } else if (state.category === "series") {
      items = items.filter((i) => i.type === "series");
    } else if (state.category === "boxoffice") {
      items = items.filter((i) => (i.financials?.worldwide || 0) > 0);
    }

    // Genre Filter
    if (state.genre !== "all") {
      items = items.filter((i) => (i.genres || []).some((g) => g.toLowerCase() === state.genre.toLowerCase()));
    }

    // Era Filter
    if (state.era !== "all") {
      items = items.filter((i) => {
        const y = typeof i.year === "number" ? i.year : parseInt(i.year, 10);
        if (state.era === "upcoming") return i.status === "upcoming";
        if (state.era === "2020s") return y >= 2020;
        if (state.era === "2010s") return y >= 2010 && y < 2020;
        if (state.era === "classic") return y > 0 && y < 2010;
        return true;
      });
    }

    // Sort
    if (state.sort === "rating" || state.category === "boxoffice") {
      if (state.sort === "earnings" || state.category === "boxoffice") {
        items.sort((a, b) => (b.financials?.worldwide || 0) - (a.financials?.worldwide || 0));
      } else {
        items.sort((a, b) => getPrimaryRating(b).score - getPrimaryRating(a).score);
      }
    } else if (state.sort === "earnings") {
      items.sort((a, b) => (b.financials?.worldwide || 0) - (a.financials?.worldwide || 0));
    } else if (state.sort === "newest") {
      items.sort((a, b) => {
        const ya = parseInt(a.year, 10) || 0;
        const yb = parseInt(b.year, 10) || 0;
        return yb - ya;
      });
    }

    return items;
  }

  function renderPosterOrFallback(item, className) {
    if (item.poster) {
      return `<img class="${className}" src="${escapeHtml(item.poster)}" alt="${escapeHtml(item.title)} poster" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
              <div class="poster-fallback" style="display:none">
                <span class="poster-fallback-type">${item.type === "series" ? "Web Series" : "Movie"}</span>
                <span class="poster-fallback-title">${escapeHtml(item.title)}</span>
              </div>`;
    }
    return `<div class="poster-fallback">
              <span class="poster-fallback-type">${item.type === "series" ? "Web Series" : "Movie"}</span>
              <span class="poster-fallback-title">${escapeHtml(item.title)}</span>
            </div>`;
  }

  function renderCatalog() {
    const items = getFilteredItems();

    // Update Headings
    if (state.query) {
      el.catalogHeading.textContent = `Results for "${state.query}"`;
      el.catalogSubheading.textContent = "Showing curated vault matches + live results from TVMaze, Wikipedia, and configured APIs.";
    } else if (state.category === "upcoming") {
      el.catalogHeading.textContent = "Upcoming Movies & Web Series";
      el.catalogSubheading.textContent = "Anticipated 2026–2027 releases with cast, budgets, and release countdowns.";
    } else if (state.category === "boxoffice") {
      el.catalogHeading.textContent = "Top Box Office & Earnings";
      el.catalogSubheading.textContent = "Ranked by worldwide theatrical earnings and return on budget.";
    } else if (state.category === "watchlist") {
      el.catalogHeading.textContent = "My Saved Watchlist";
      el.catalogSubheading.textContent = "Your bookmarked upcoming and past movies & web series.";
    } else {
      el.catalogHeading.textContent = "Explore Movies & Web Series";
      el.catalogSubheading.textContent = "Click any title for full plot summary, characters, ratings, box office earnings, episodes & trivia.";
    }

    el.resultCount.textContent = `${items.length} ${items.length === 1 ? "title" : "titles"}`;

    if (state.isSearchingLive && items.length === 0) {
      el.emptyState.classList.add("hidden");
      el.cardsGrid.innerHTML = Array.from({ length: 6 }, () => `<div class="skeleton-card"></div>`).join("");
      return;
    }

    if (items.length === 0) {
      el.cardsGrid.innerHTML = "";
      el.emptyState.classList.remove("hidden");
      if (state.category === "watchlist") {
        el.emptyTitle.textContent = "Your Watchlist is empty";
        el.emptyDesc.textContent = "Click the bookmark button on any movie or web series to save it here.";
      } else {
        el.emptyTitle.textContent = "No matching titles found";
        el.emptyDesc.textContent = "Try searching for another movie or web series name, or reset your active filters.";
      }
      return;
    }

    el.emptyState.classList.add("hidden");
    el.cardsGrid.innerHTML = items
      .map((item) => {
        const isUpcoming = item.status === "upcoming";
        const rating = getPrimaryRating(item);
        const typeBadge = isUpcoming
          ? `<span class="badge badge-upcoming">Upcoming</span>`
          : item.type === "series"
            ? `<span class="badge badge-series">Web Series</span>`
            : `<span class="badge badge-movie">Movie</span>`;

        const earningsLabel = item.financials?.worldwide
          ? `${formatMoney(item.financials.worldwide)} Gross`
          : item.financials?.budget
            ? `${formatMoney(item.financials.budget)} Budget`
            : item.seasonsCount
              ? `${item.seasonsCount} Season${item.seasonsCount > 1 ? "s" : ""}`
              : isUpcoming
                ? getCountdownLabel(item.releaseDate, item.status)
                : "View Dossier";

        const saved = isInWatchlist(item.id);
        const compared = isInCompare(item.id);

        return `
          <article class="media-card" data-id="${escapeHtml(item.id)}">
            <div class="card-poster-wrap">
              ${renderPosterOrFallback(item, "card-poster")}
              <div class="card-badges-top">
                ${typeBadge}
                <span class="badge badge-rating">${escapeHtml(rating.label)}</span>
              </div>
              <div class="card-quick-actions">
                <button type="button" class="icon-action-btn ${compared ? "active" : ""}" data-action="compare" title="Compare title">⇄</button>
                <button type="button" class="icon-action-btn ${saved ? "active" : ""}" data-action="watchlist" title="Save to Watchlist">${saved ? "✓" : "🔖"}</button>
              </div>
            </div>
            <div class="card-body">
              <h3 class="card-title">${escapeHtml(item.title)}</h3>
              <div class="card-meta">
                <span>${escapeHtml(String(item.year || "TBA"))}</span>
                <span>•</span>
                <span>${escapeHtml((item.genres || []).slice(0, 2).join(", "))}</span>
              </div>
              <p class="card-summary">${escapeHtml(item.summary || "")}</p>
              <div class="card-footer">
                <span class="card-earnings">${escapeHtml(earningsLabel)}</span>
                <span class="card-source">${escapeHtml(item.source || "Vault")}</span>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    // Attach card click handlers
    const itemById = new Map(items.map((i) => [i.id, i]));
    el.cardsGrid.querySelectorAll(".media-card").forEach((card) => {
      const item = itemById.get(card.dataset.id);
      if (!item) return;

      card.addEventListener("click", (e) => {
        const actionBtn = e.target.closest("[data-action]");
        if (actionBtn) {
          e.stopPropagation();
          if (actionBtn.dataset.action === "watchlist") toggleWatchlist(item);
          if (actionBtn.dataset.action === "compare") toggleCompare(item);
          return;
        }
        openDossier(item);
      });
    });
  }

  // Live Search & Dropdown Suggestions
  let dropdownTimer = null;
  function handleSearchInput() {
    const val = el.searchInput.value.trim();
    clearTimeout(dropdownTimer);
    if (!val) {
      el.searchDropdown.classList.add("hidden");
      return;
    }

    dropdownTimer = setTimeout(() => {
      const q = val.toLowerCase();
      const localMatches = state.catalog
        .filter((i) => i.title.toLowerCase().includes(q) || (i.genres || []).some((g) => g.toLowerCase().includes(q)))
        .slice(0, 5);

      el.searchDropdown.innerHTML = `
        ${localMatches
          .map(
            (m) => `
          <button type="button" class="dropdown-item" data-pick-id="${escapeHtml(m.id)}">
            ${
              m.poster
                ? `<img class="dropdown-thumb" src="${escapeHtml(m.poster)}" alt="" />`
                : `<div class="dropdown-thumb"></div>`
            }
            <div class="dropdown-meta">
              <div class="dropdown-title">${escapeHtml(m.title)}</div>
              <div class="dropdown-sub">
                <span>${m.type === "series" ? "Web Series" : "Movie"}</span>
                <span>•</span>
                <span>${escapeHtml(String(m.year || "TBA"))}</span>
                <span>•</span>
                <span>${escapeHtml(getPrimaryRating(m).label)}</span>
              </div>
            </div>
          </button>`
          )
          .join("")}
        <div class="dropdown-footer" id="dropdownLiveTrigger">
          <span>🌐 Search live databases (Wikipedia, TVMaze, TMDB) for "<strong>${escapeHtml(val)}</strong>"</span>
          <span>Enter ↵</span>
        </div>
      `;

      el.searchDropdown.classList.remove("hidden");

      el.searchDropdown.querySelectorAll("[data-pick-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const picked = state.catalog.find((c) => c.id === btn.dataset.pickId);
          el.searchDropdown.classList.add("hidden");
          if (picked) openDossier(picked);
        });
      });

      document.getElementById("dropdownLiveTrigger")?.addEventListener("click", () => {
        el.searchDropdown.classList.add("hidden");
        executeLiveSearch(val);
      });
    }, 150);
  }

  async function executeLiveSearch(query) {
    const q = query.trim();
    if (!q) {
      clearSearch();
      return;
    }
    state.query = q;
    state.isSearchingLive = true;
    state.liveResults = [];

    el.searchBanner.classList.remove("hidden");
    el.searchBannerTitle.textContent = `Universal Search: "${q}"`;
    el.searchBannerSubtitle.textContent = "Querying Curated Vault, TVMaze, Wikipedia & configured APIs...";
    renderHero();
    renderCatalog();

    try {
      const live = await window.CineVaultAPI.searchAllSources(q);
      // Only apply if user hasn't cleared or changed query
      if (state.query === q) {
        state.liveResults = live;
        state.isSearchingLive = false;
        el.searchBannerSubtitle.textContent =
          live.length > 0
            ? `Found ${live.length} live database matches + curated vault hits. Click any card for full details.`
            : "Live search finished. Showing any curated vault matches.";
        renderCatalog();
      }
    } catch (err) {
      state.isSearchingLive = false;
      el.searchBannerSubtitle.textContent = "Live network query encountered an error; showing local matches.";
      renderCatalog();
    }
  }

  function clearSearch() {
    state.query = "";
    state.liveResults = [];
    state.isSearchingLive = false;
    el.searchInput.value = "";
    el.searchDropdown.classList.add("hidden");
    el.searchBanner.classList.add("hidden");
    renderHero();
    renderCatalog();
  }

  // Full Dossier Modal
  async function openDossier(item) {
    const cached = state.hydratedCache.get(item.id) || item;
    state.activeDetailItem = cached;
    state.activeDetailTab = "overview";
    state.activeSeason = cached.seasons?.[0]?.season || 1;

    el.detailModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
    renderDetailModal(cached, Boolean(cached.needsHydration));

    if (cached.needsHydration) {
      const hydrated = await window.CineVaultAPI.hydrateItem(cached);
      state.hydratedCache.set(hydrated.id, hydrated);
      // Replace in liveResults if present
      const idx = state.liveResults.findIndex((r) => r.id === hydrated.id);
      if (idx >= 0) state.liveResults[idx] = hydrated;

      if (state.activeDetailItem?.id === hydrated.id) {
        state.activeDetailItem = hydrated;
        state.activeSeason = hydrated.seasons?.[0]?.season || 1;
        renderDetailModal(hydrated, false);
        renderCatalog();
      }
    }
  }

  function closeDetailModal() {
    el.detailModal.classList.add("hidden");
    document.body.style.overflow = "";
    state.activeDetailItem = null;
  }

  function renderDetailModal(item, isHydrating = false) {
    const isUpcoming = item.status === "upcoming";
    const saved = isInWatchlist(item.id);
    const compared = isInCompare(item.id);
    const ytTrailer =
      item.trailerUrl ||
      `https://www.youtube.com/results?search_query=${encodeURIComponent(`${item.title} ${item.year || ""} official trailer`)}`;

    const tabButtons = [
      { id: "overview", label: "Overview & Story" },
      { id: "characters", label: `Characters & Cast (${(item.characters || []).length})` },
      { id: "earnings", label: "Ratings & Earnings" },
      { id: "seasons", label: item.type === "series" ? "Seasons & Episodes" : "Specs & Production" },
      { id: "awards", label: "Awards, Trivia & Links" }
    ];

    el.detailModalBody.innerHTML = `
      <div class="dossier-hero">
        <div>
          ${renderPosterOrFallback(item, "dossier-poster")}
        </div>
        <div>
          <div class="dossier-title-row">
            <h2 class="dossier-title" id="modalTitle">${escapeHtml(item.title)}</h2>
            <span class="badge ${isUpcoming ? "badge-upcoming" : item.type === "series" ? "badge-series" : "badge-movie"}">
              ${isUpcoming ? "Upcoming" : item.type === "series" ? "Web Series" : "Movie"}
            </span>
          </div>
          ${item.tagline ? `<p class="dossier-tagline">"${escapeHtml(item.tagline)}"</p>` : ""}

          <div class="dossier-chips">
            <span class="chip">📅 ${escapeHtml(isUpcoming ? getCountdownLabel(item.releaseDate, item.status) + ` (${item.releaseDate})` : String(item.releaseDate || item.year || "TBA"))}</span>
            <span class="chip">⏱ ${escapeHtml(item.runtime || "TBA")}</span>
            ${item.certificate ? `<span class="chip">🔞 ${escapeHtml(item.certificate)}</span>` : ""}
            ${(item.genres || []).map((g) => `<span class="chip">${escapeHtml(g)}</span>`).join("")}
          </div>

          <div class="dossier-metrics-strip">
            <div class="metric-box">
              <div class="metric-label">IMDb / Score</div>
              <div class="metric-value gold">${item.ratings?.imdb ? `${item.ratings.imdb} / 10` : item.ratings?.audienceHype ? `${item.ratings.audienceHype}% Hype` : "TBA"}</div>
            </div>
            <div class="metric-box">
              <div class="metric-label">Rotten Tomatoes</div>
              <div class="metric-value">${item.ratings?.rottenTomatoes ? `${item.ratings.rottenTomatoes}%` : "TBA"}</div>
            </div>
            <div class="metric-box">
              <div class="metric-label">${item.financials?.worldwide ? "Worldwide Earnings" : "Production Budget"}</div>
              <div class="metric-value emerald">${escapeHtml(
                item.financials?.worldwide
                  ? formatMoney(item.financials.worldwide, item.financials.worldwideText)
                  : item.financials?.budget
                    ? formatMoney(item.financials.budget, item.financials.budgetText)
                    : item.financials?.worldwideText || item.financials?.budgetText || "TBA"
              )}</div>
            </div>
            <div class="metric-box">
              <div class="metric-label">${item.type === "series" ? "Seasons / Eps" : "Status"}</div>
              <div class="metric-value cyan">${
                item.type === "series"
                  ? `${item.seasonsCount || "?"} S • ${item.episodesCount || "?"} Ep`
                  : escapeHtml(isUpcoming ? "Upcoming" : "Released")
              }</div>
            </div>
          </div>

          <div class="dossier-action-bar">
            <button type="button" class="primary-btn" id="detailWatchlistBtn">
              ${saved ? "✓ Saved in Watchlist" : "+ Add to Watchlist"}
            </button>
            <button type="button" class="secondary-btn" id="detailCompareBtn">
              ${compared ? "✓ In Compare" : "⇄ Compare"}
            </button>
            <a class="secondary-btn" href="${escapeHtml(ytTrailer)}" target="_blank" rel="noopener noreferrer">
              ▶ Watch Trailer
            </a>
            <button type="button" class="ghost-btn" id="copyDossierBtn">Copy Summary</button>
          </div>
          ${isHydrating ? `<p style="margin:12px 0 0;font-size:0.83rem;color:var(--cyan);">⏳ Fetching full live cast, box office &amp; episode data...</p>` : ""}
        </div>
      </div>

      <div class="dossier-tabs" role="tablist">
        ${tabButtons
          .map(
            (t) =>
              `<button type="button" class="dossier-tab ${state.activeDetailTab === t.id ? "active" : ""}" data-dtab="${t.id}">${escapeHtml(t.label)}</button>`
          )
          .join("")}
      </div>

      <div class="dossier-panel" id="dossierTabPanel">
        ${renderDossierTabContent(item)}
      </div>
    `;

    document.getElementById("detailWatchlistBtn")?.addEventListener("click", () => toggleWatchlist(item));
    document.getElementById("detailCompareBtn")?.addEventListener("click", () => {
      toggleCompare(item);
      renderDetailModal(item, isHydrating);
    });
    document.getElementById("copyDossierBtn")?.addEventListener("click", () => {
      const text = `${item.title} (${item.year || "TBA"}) — ${item.summary}\nRating: ${getPrimaryRating(item).label}\nEarnings: ${formatMoney(item.financials?.worldwide, item.financials?.worldwideText)}`;
      navigator.clipboard?.writeText(text).then(
        () => showToast("Copied movie/series summary to clipboard!"),
        () => showToast("Copy ready")
      );
    });

    el.detailModalBody.querySelectorAll("[data-dtab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeDetailTab = btn.dataset.dtab;
        renderDetailModal(item, isHydrating);
      });
    });

    attachDossierInnerHandlers(item);
  }

  function renderDossierTabContent(item) {
    const tab = state.activeDetailTab;

    if (tab === "overview") {
      return `
        <div class="dossier-grid-2">
          <div>
            <div class="info-card">
              <h3>Plot Summary &amp; Story</h3>
              <p class="plot-text">${escapeHtml(item.summary || "No plot summary available.")}</p>
            </div>
            <div class="info-card">
              <h3>Where to Watch &amp; Release</h3>
              <div class="tag-list">
                ${(item.whereToWatch && item.whereToWatch.length ? item.whereToWatch : ["Check Theatrical / Local Streaming"])
                  .map((w) => `<span class="chip">📺 ${escapeHtml(w)}</span>`)
                  .join("")}
              </div>
            </div>
          </div>
          <div>
            <div class="info-card">
              <h3>Creative Team &amp; Details</h3>
              <div class="kv-list">
                <div class="kv-row"><span class="kv-key">${item.type === "series" ? "Creator / Director" : "Director"}</span><span class="kv-val">${escapeHtml(item.director || "N/A")}</span></div>
                <div class="kv-row"><span class="kv-key">Writers</span><span class="kv-val">${escapeHtml((item.writers || []).join(", ") || "N/A")}</span></div>
                <div class="kv-row"><span class="kv-key">Music / Score</span><span class="kv-val">${escapeHtml(item.composer || "N/A")}</span></div>
                <div class="kv-row"><span class="kv-key">Studios</span><span class="kv-val">${escapeHtml((item.studios || []).join(", ") || "N/A")}</span></div>
                <div class="kv-row"><span class="kv-key">Distributor / Network</span><span class="kv-val">${escapeHtml(item.distributor || "N/A")}</span></div>
                <div class="kv-row"><span class="kv-key">Language</span><span class="kv-val">${escapeHtml(item.language || "N/A")}</span></div>
                <div class="kv-row"><span class="kv-key">Country</span><span class="kv-val">${escapeHtml(item.country || "N/A")}</span></div>
                <div class="kv-row"><span class="kv-key">Data Source</span><span class="kv-val">${escapeHtml(item.source || "CineVault")}</span></div>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    if (tab === "characters") {
      const chars = item.characters || [];
      if (!chars.length) {
        return `<div class="info-card"><h3>Characters &amp; Cast</h3><p class="plot-text">No detailed character list was returned for this entry yet. Try adding a free TMDB key in Data Sources for complete cast &amp; character profiles.</p></div>`;
      }
      return `
        <div class="characters-grid">
          ${chars
            .map((c) => {
              const initials = (c.name || c.actor || "?")
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0] || "")
                .join("")
                .toUpperCase();
              return `
                <div class="character-card">
                  ${
                    c.image
                      ? `<img class="char-avatar" src="${escapeHtml(c.image)}" alt="${escapeHtml(c.actor)}" />`
                      : `<div class="char-avatar">${escapeHtml(initials)}</div>`
                  }
                  <div>
                    <div class="char-name">${escapeHtml(c.name)}</div>
                    <div class="char-actor">Played by ${escapeHtml(c.actor)}</div>
                    ${c.role ? `<span class="char-role-tag">${escapeHtml(c.role)}</span>` : ""}
                    ${c.bio ? `<p class="char-bio">${escapeHtml(c.bio)}</p>` : ""}
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      `;
    }

    if (tab === "earnings") {
      const fin = item.financials || {};
      const r = item.ratings || {};
      const maxFin = Math.max(fin.worldwide || 0, fin.budget || 0, 1);
      const roi = fin.budget && fin.worldwide ? (fin.worldwide / fin.budget).toFixed(2) : null;
      const netProfit = fin.budget && fin.worldwide ? fin.worldwide - fin.budget : null;

      return `
        <div class="dossier-grid-2">
          <div class="info-card">
            <h3>Box Office &amp; Financial Performance</h3>
            <div class="kv-list" style="margin-bottom:18px;">
              <div class="kv-row"><span class="kv-key">Production Budget</span><span class="kv-val">${escapeHtml(fin.budget ? formatExactMoney(fin.budget) : fin.budgetText || "Not Disclosed")}</span></div>
              <div class="kv-row"><span class="kv-key">Opening Weekend</span><span class="kv-val">${escapeHtml(fin.openingWeekend ? formatExactMoney(fin.openingWeekend) : "N/A")}</span></div>
              <div class="kv-row"><span class="kv-key">Domestic Gross</span><span class="kv-val">${escapeHtml(fin.domestic ? formatExactMoney(fin.domestic) : "N/A")}</span></div>
              <div class="kv-row"><span class="kv-key">International Gross</span><span class="kv-val">${escapeHtml(fin.international ? formatExactMoney(fin.international) : "N/A")}</span></div>
              <div class="kv-row"><span class="kv-key">Worldwide Earnings</span><span class="kv-val" style="color:var(--emerald);font-weight:700;">${escapeHtml(fin.worldwide ? formatExactMoney(fin.worldwide) : fin.worldwideText || "N/A")}</span></div>
              ${roi ? `<div class="kv-row"><span class="kv-key">Gross-to-Budget Multiple</span><span class="kv-val" style="color:var(--gold);">${roi}x (${netProfit >= 0 ? "+" : ""}${formatMoney(Math.abs(netProfit))} raw margin)</span></div>` : ""}
            </div>

            ${
              fin.budget || fin.worldwide
                ? `
              <div class="bar-row">
                <div class="bar-label-row"><span>Production Budget</span><span>${escapeHtml(formatMoney(fin.budget, fin.budgetText))}</span></div>
                <div class="bar-track"><div class="bar-fill cyan" style="width:${Math.min(100, Math.round(((fin.budget || 0) / maxFin) * 100))}%"></div></div>
              </div>
              <div class="bar-row">
                <div class="bar-label-row"><span>Worldwide Box Office</span><span>${escapeHtml(formatMoney(fin.worldwide, fin.worldwideText))}</span></div>
                <div class="bar-track"><div class="bar-fill emerald" style="width:${Math.min(100, Math.round(((fin.worldwide || 0) / maxFin) * 100))}%"></div></div>
              </div>`
                : ""
            }
            ${fin.note ? `<p class="char-bio" style="margin-top:14px;">ℹ️ ${escapeHtml(fin.note)}</p>` : ""}
          </div>

          <div class="info-card">
            <h3>Multi-Source Ratings Breakdown</h3>
            <div class="bar-row">
              <div class="bar-label-row"><span>IMDb / User Score</span><span>${r.imdb ? `${r.imdb} / 10` : "TBA"}</span></div>
              <div class="bar-track"><div class="bar-fill" style="width:${r.imdb ? Math.min(100, r.imdb * 10) : 0}%"></div></div>
            </div>
            <div class="bar-row">
              <div class="bar-label-row"><span>Rotten Tomatoes</span><span>${r.rottenTomatoes ? `${r.rottenTomatoes}%` : "TBA"}</span></div>
              <div class="bar-track"><div class="bar-fill emerald" style="width:${r.rottenTomatoes || 0}%"></div></div>
            </div>
            <div class="bar-row">
              <div class="bar-label-row"><span>Metacritic Metascore</span><span>${r.metacritic ? `${r.metacritic} / 100` : "TBA"}</span></div>
              <div class="bar-track"><div class="bar-fill cyan" style="width:${r.metacritic || 0}%"></div></div>
            </div>
            <div class="bar-row">
              <div class="bar-label-row"><span>Audience Score / Hype</span><span>${r.audienceHype ? `${r.audienceHype}%` : "TBA"}</span></div>
              <div class="bar-track"><div class="bar-fill" style="width:${r.audienceHype || 0}%"></div></div>
            </div>
          </div>
        </div>
      `;
    }

    if (tab === "seasons") {
      if (item.type === "series" && item.seasons && item.seasons.length > 0) {
        const activeSeasonObj = item.seasons.find((s) => s.season === state.activeSeason) || item.seasons[0];
        return `
          <div class="season-pills">
            ${item.seasons
              .map(
                (s) =>
                  `<button type="button" class="season-pill ${s.season === activeSeasonObj.season ? "active" : ""}" data-season="${s.season}">Season ${s.season} (${s.episodes.length})</button>`
              )
              .join("")}
          </div>
          <div>
            ${activeSeasonObj.episodes
              .map(
                (ep) => `
              <div class="episode-item">
                <div class="episode-head">
                  <span class="episode-title">E${ep.number}: ${escapeHtml(ep.title)}</span>
                  <span class="episode-meta">${escapeHtml(ep.airDate || "TBA")}${ep.rating ? ` • ★ ${ep.rating}` : ""}</span>
                </div>
                <p class="episode-summary">${escapeHtml(ep.summary || "")}</p>
              </div>`
              )
              .join("")}
          </div>
        `;
      }

      const specEntries = Object.entries(item.specs || {});
      return `
        <div class="info-card">
          <h3>${item.type === "series" ? "Series Breakdown & Specs" : "Technical & Production Specifications"}</h3>
          ${
            specEntries.length
              ? `<div class="kv-list">${specEntries
                  .map(([k, v]) => `<div class="kv-row"><span class="kv-key">${escapeHtml(k)}</span><span class="kv-val">${escapeHtml(String(v))}</span></div>`)
                  .join("")}</div>`
              : `<p class="plot-text">No additional episode list or technical specifications reported for this entry.</p>`
          }
        </div>
      `;
    }

    // Awards, Trivia & Links
    const awards = item.awards || [];
    const trivia = item.trivia || [];
    return `
      <div class="dossier-grid-2">
        <div class="info-card">
          <h3>Awards &amp; Recognition</h3>
          ${
            awards.length
              ? awards.map((a) => `<div class="award-item">🏆 ${escapeHtml(a)}</div>`).join("")
              : `<p class="plot-text">No awards recorded yet (or pending upcoming release).</p>`
          }
        </div>
        <div class="info-card">
          <h3>Trivia &amp; External Links</h3>
          ${
            trivia.length
              ? trivia.map((t) => `<div class="trivia-item">💡 ${escapeHtml(t)}</div>`).join("")
              : `<p class="plot-text">Explore external databases below for deeper reviews, interviews, and box office tracking.</p>`
          }
          <div class="tag-list" style="margin-top:14px;">
            <a class="secondary-btn" href="https://www.imdb.com/find/?q=${encodeURIComponent(item.title)}" target="_blank" rel="noopener noreferrer">IMDb Search ↗</a>
            <a class="secondary-btn" href="${escapeHtml(item.officialSite || `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(item.title)}`)}" target="_blank" rel="noopener noreferrer">Wikipedia / Official ↗</a>
          </div>
        </div>
      </div>
    `;
  }

  function attachDossierInnerHandlers(item) {
    el.detailModalBody.querySelectorAll("[data-season]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeSeason = parseInt(btn.dataset.season, 10);
        const panel = document.getElementById("dossierTabPanel");
        if (panel) {
          panel.innerHTML = renderDossierTabContent(item);
          attachDossierInnerHandlers(item);
        }
      });
    });
  }

  // Compare Modal
  function openCompareModal() {
    el.compareModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";

    if (state.compareList.length < 2) {
      el.compareModalBody.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">⇄</div>
          <h3>Select 2 Titles to Compare</h3>
          <p>Hover over any movie or web series card and click the <strong>⇄</strong> button (currently selected: ${state.compareList.length}/2).</p>
          ${state.compareList.length === 1 ? `<p style="color:var(--gold);">Selected: <strong>${escapeHtml(state.compareList[0].title)}</strong></p>` : ""}
        </div>
      `;
      return;
    }

    const [a, b] = state.compareList;
    const rows = [
      ["Type", a.type === "series" ? "Web Series" : "Movie", b.type === "series" ? "Web Series" : "Movie"],
      ["Status / Year", `${a.status} (${a.year || "TBA"})`, `${b.status} (${b.year || "TBA"})`],
      ["Rating", getPrimaryRating(a).label, getPrimaryRating(b).label],
      ["Rotten Tomatoes", a.ratings?.rottenTomatoes ? `${a.ratings.rottenTomatoes}%` : "TBA", b.ratings?.rottenTomatoes ? `${b.ratings.rottenTomatoes}%` : "TBA"],
      ["Budget", formatMoney(a.financials?.budget, a.financials?.budgetText), formatMoney(b.financials?.budget, b.financials?.budgetText)],
      ["Worldwide Earnings", formatMoney(a.financials?.worldwide, a.financials?.worldwideText), formatMoney(b.financials?.worldwide, b.financials?.worldwideText)],
      ["Runtime / Seasons", a.seasonsCount ? `${a.seasonsCount} Seasons` : a.runtime || "TBA", b.seasonsCount ? `${b.seasonsCount} Seasons` : b.runtime || "TBA"],
      ["Director / Creator", a.director || "N/A", b.director || "N/A"],
      ["Top Cast", (a.characters || []).slice(0, 3).map((c) => c.actor).join(", ") || "N/A", (b.characters || []).slice(0, 3).map((c) => c.actor).join(", ") || "N/A"],
      ["Where to Watch", (a.whereToWatch || []).join(", ") || "N/A", (b.whereToWatch || []).join(", ") || "N/A"]
    ];

    el.compareModalBody.innerHTML = `
      <table class="compare-table">
        <thead>
          <tr>
            <th>Metric</th>
            <th style="color:var(--gold);font-size:1.05rem;">${escapeHtml(a.title)}</th>
            <th style="color:var(--cyan);font-size:1.05rem;">${escapeHtml(b.title)}</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              ([label, valA, valB]) => `
            <tr>
              <th>${escapeHtml(label)}</th>
              <td>${escapeHtml(String(valA))}</td>
              <td>${escapeHtml(String(valB))}</td>
            </tr>`
            )
            .join("")}
        </tbody>
      </table>
    `;
  }

  function closeCompareModal() {
    el.compareModal.classList.add("hidden");
    document.body.style.overflow = "";
  }

  // Settings Modal
  function openSettingsModal() {
    const keys = window.CineVaultAPI.getKeys();
    el.tmdbKeyInput.value = keys.tmdb;
    el.omdbKeyInput.value = keys.omdb;
    el.settingsFeedback.classList.add("hidden");
    el.settingsModal.classList.remove("hidden");
    document.body.style.overflow = "hidden";
  }

  function closeSettingsModal() {
    el.settingsModal.classList.add("hidden");
    document.body.style.overflow = "";
  }

  // Event Bindings
  function bindEvents() {
    el.brandHome.addEventListener("click", (e) => {
      e.preventDefault();
      state.category = "all";
      state.genre = "all";
      state.era = "all";
      state.sort = "featured";
      el.genreFilter.value = "all";
      el.eraFilter.value = "all";
      el.sortSelect.value = "featured";
      setActiveTab("all");
      clearSearch();
    });

    el.searchInput.addEventListener("input", handleSearchInput);
    el.searchForm.addEventListener("submit", (e) => {
      e.preventDefault();
      el.searchDropdown.classList.add("hidden");
      executeLiveSearch(el.searchInput.value);
    });

    el.clearSearchBtn.addEventListener("click", clearSearch);

    document.addEventListener("click", (e) => {
      if (!el.searchForm.contains(e.target)) {
        el.searchDropdown.classList.add("hidden");
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement !== el.searchInput && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
        e.preventDefault();
        el.searchInput.focus();
      }
      if (e.key === "Escape") {
        el.searchDropdown.classList.add("hidden");
        closeDetailModal();
        closeCompareModal();
        closeSettingsModal();
      }
    });

    el.categoryTabs.querySelectorAll(".cat-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        setActiveTab(tab.dataset.category);
        renderHero();
        renderCatalog();
      });
    });

    el.watchlistTabBtn.addEventListener("click", () => {
      clearSearch();
      setActiveTab("watchlist");
      renderHero();
      renderCatalog();
    });

    el.genreFilter.addEventListener("change", () => {
      state.genre = el.genreFilter.value;
      renderCatalog();
    });

    el.eraFilter.addEventListener("change", () => {
      state.era = el.eraFilter.value;
      renderCatalog();
    });

    el.sortSelect.addEventListener("change", () => {
      state.sort = el.sortSelect.value;
      renderCatalog();
    });

    el.emptyResetBtn.addEventListener("click", () => {
      state.category = "all";
      state.genre = "all";
      state.era = "all";
      state.sort = "featured";
      el.genreFilter.value = "all";
      el.eraFilter.value = "all";
      el.sortSelect.value = "featured";
      setActiveTab("all");
      clearSearch();
    });

    // Modals
    el.closeDetailModal.addEventListener("click", closeDetailModal);
    el.detailModal.addEventListener("click", (e) => {
      if (e.target === el.detailModal) closeDetailModal();
    });

    el.compareToggleBtn.addEventListener("click", openCompareModal);
    el.closeCompareModal.addEventListener("click", closeCompareModal);
    el.compareModal.addEventListener("click", (e) => {
      if (e.target === el.compareModal) closeCompareModal();
    });
    el.clearCompareBtn.addEventListener("click", () => {
      state.compareList = [];
      updateCompareBadge();
      renderCatalog();
      openCompareModal();
    });

    el.apiSettingsBtn.addEventListener("click", openSettingsModal);
    el.closeSettingsModal.addEventListener("click", closeSettingsModal);
    el.settingsModal.addEventListener("click", (e) => {
      if (e.target === el.settingsModal) closeSettingsModal();
    });

    el.apiKeysForm.addEventListener("submit", (e) => {
      e.preventDefault();
      window.CineVaultAPI.saveKeys(el.tmdbKeyInput.value, el.omdbKeyInput.value);
      updateSourcesStatusUI();
      el.settingsFeedback.classList.remove("hidden");
      showToast("Data source settings saved!");
    });

    el.clearKeysBtn.addEventListener("click", () => {
      el.tmdbKeyInput.value = "";
      el.omdbKeyInput.value = "";
      window.CineVaultAPI.saveKeys("", "");
      updateSourcesStatusUI();
      el.settingsFeedback.classList.remove("hidden");
    });
  }

  function setActiveTab(category) {
    state.category = category;
    el.categoryTabs.querySelectorAll(".cat-tab").forEach((t) => {
      const active = t.dataset.category === category;
      t.classList.toggle("active", active);
      t.setAttribute("aria-selected", active ? "true" : "false");
    });
  }

  // Boot
  function init() {
    populateGenreFilter();
    updateSourcesStatusUI();
    el.watchlistCount.textContent = String(state.watchlist.length);
    updateCompareBadge();
    bindEvents();
    renderHero();
    renderCatalog();

    // Hydrate real posters for curated catalog from Wikipedia REST API in background
    window.CineVaultAPI.hydrateCatalogPosters(state.catalog, () => {
      renderHero();
      renderCatalog();
    });
  }

  init();
})();
