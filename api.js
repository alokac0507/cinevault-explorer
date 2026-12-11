// CineVault Live API Engine
// Combines zero-key universal APIs (TVMaze + Wikipedia Infobox/REST) with optional TMDB & OMDb enrichment.

(function () {
  const STORAGE_KEYS = {
    TMDB: "cinevault_tmdb_key",
    OMDB: "cinevault_omdb_key",
    POSTER_CACHE: "cinevault_poster_cache_v1"
  };

  let posterCache = {};
  try {
    posterCache = JSON.parse(localStorage.getItem(STORAGE_KEYS.POSTER_CACHE) || "{}");
  } catch {
    posterCache = {};
  }

  function savePosterCache() {
    try {
      localStorage.setItem(STORAGE_KEYS.POSTER_CACHE, JSON.stringify(posterCache));
    } catch {
      // Ignore storage quota issues
    }
  }

  function getKeys() {
    return {
      tmdb: (localStorage.getItem(STORAGE_KEYS.TMDB) || "").trim(),
      omdb: (localStorage.getItem(STORAGE_KEYS.OMDB) || "").trim()
    };
  }

  function saveKeys(tmdb, omdb) {
    if (tmdb) localStorage.setItem(STORAGE_KEYS.TMDB, tmdb.trim());
    else localStorage.removeItem(STORAGE_KEYS.TMDB);
    if (omdb) localStorage.setItem(STORAGE_KEYS.OMDB, omdb.trim());
    else localStorage.removeItem(STORAGE_KEYS.OMDB);
  }

  function stripHtml(html) {
    if (!html) return "";
    const doc = new DOMParser().parseFromString(html, "text/html");
    return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
  }

  function parseCurrencyString(str) {
    if (!str) return null;
    const cleaned = str.replace(/\[[^\]]*\]/g, " ").trim();
    const match = cleaned.match(/\$\s*([\d,.]+)\s*(billion|million|thousand|b|m|k)?/i);
    if (!match) return null;
    const num = parseFloat(match[1].replace(/,/g, ""));
    if (Number.isNaN(num)) return null;
    const unit = (match[2] || "").toLowerCase();
    if (unit === "billion" || unit === "b") return Math.round(num * 1e9);
    if (unit === "million" || unit === "m") return Math.round(num * 1e6);
    if (unit === "thousand" || unit === "k") return Math.round(num * 1e3);
    return Math.round(num);
  }

  function inferStatusFromDate(dateStr, rawStatus) {
    if (rawStatus) {
      const s = rawStatus.toLowerCase();
      if (s.includes("development") || s.includes("announced") || s.includes("tbd")) return "upcoming";
      if (s.includes("running") || s.includes("returning")) return "ongoing";
      if (s.includes("ended") || s.includes("canceled")) return "ended";
    }
    if (!dateStr) return "released";
    const parsed = new Date(dateStr);
    if (!Number.isNaN(parsed.getTime()) && parsed.getTime() > Date.now()) {
      return "upcoming";
    }
    return "released";
  }

  async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 8000) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...options, signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(id);
    }
  }

  // Hydrate poster thumbnails for curated titles via Wikipedia REST Summary API
  async function fetchWikiPoster(wikiTitle) {
    if (!wikiTitle) return null;
    if (posterCache[wikiTitle] !== undefined) return posterCache[wikiTitle];
    try {
      const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle.replace(/ /g, "_"))}`;
      const data = await fetchJsonWithTimeout(url, {}, 5000);
      const img = data?.thumbnail?.source || data?.originalimage?.source || null;
      posterCache[wikiTitle] = img;
      savePosterCache();
      return img;
    } catch {
      posterCache[wikiTitle] = null;
      return null;
    }
  }

  async function fetchSeriesPosterFallback(title) {
    const cacheKey = `tvmaze:${title}`;
    if (posterCache[cacheKey] !== undefined) return posterCache[cacheKey];
    try {
      const url = `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(title)}`;
      const data = await fetchJsonWithTimeout(url, {}, 5000);
      const img = data?.image?.original || data?.image?.medium || null;
      posterCache[cacheKey] = img;
      savePosterCache();
      return img;
    } catch {
      posterCache[cacheKey] = null;
      return null;
    }
  }

  async function hydrateCatalogPosters(items, onUpdate) {
    const missing = items.filter((item) => !item.poster && item.wikiTitle);
    await Promise.allSettled(
      missing.map(async (item) => {
        let url = await fetchWikiPoster(item.wikiTitle);
        if (!url && item.type === "series") {
          url = await fetchSeriesPosterFallback(item.title);
        }
        if (url) {
          item.poster = url;
          if (onUpdate) onUpdate(item);
        }
      })
    );
  }

  // 1. TVMaze Live Search (Free, zero API key, rich TV/Web Series data)
  async function searchTVMaze(query) {
    const url = `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(query)}`;
    const data = await fetchJsonWithTimeout(url);
    return (data || []).slice(0, 8).map((entry) => {
      const s = entry.show;
      const year = s.premiered ? parseInt(s.premiered.slice(0, 4), 10) : null;
      const status = inferStatusFromDate(s.premiered, s.status);
      const platform = s.webChannel?.name || s.network?.name || "Television / Streaming";
      return {
        id: `tvmaze-${s.id}`,
        externalId: s.id,
        provider: "tvmaze",
        title: s.name,
        type: "series",
        status,
        releaseDate: s.premiered || "TBA",
        endDate: s.ended || null,
        year: year || "TBA",
        runtime: s.runtime ? `${s.runtime} min / ep` : s.averageRuntime ? `${s.averageRuntime} min / ep` : "Series",
        genres: s.genres && s.genres.length ? s.genres : ["Web Series"],
        language: s.language || "English",
        country: s.network?.country?.name || s.webChannel?.country?.name || "International",
        poster: s.image?.original || s.image?.medium || null,
        summary: stripHtml(s.summary) || "Live web series entry from TVMaze.",
        ratings: {
          imdb: s.rating?.average || null,
          rottenTomatoes: null,
          metacritic: null,
          audienceHype: s.rating?.average ? Math.round(s.rating.average * 10) : null
        },
        whereToWatch: [platform],
        financials: {
          budget: null,
          worldwide: null,
          note: `Aired/Streamed on ${platform}.`
        },
        characters: [],
        awards: [],
        trivia: [],
        specs: {
          "Network / Platform": platform,
          "TVMaze Status": s.status || "Unknown"
        },
        officialSite: s.officialSite || s.url,
        source: "TVMaze Live",
        needsHydration: true
      };
    });
  }

  async function hydrateTVMazeShow(item) {
    const showId = item.externalId;
    const url = `https://api.tvmaze.com/shows/${showId}?embed[]=cast&embed[]=episodes&embed[]=seasons`;
    const s = await fetchJsonWithTimeout(url);

    const cast = (s._embedded?.cast || []).slice(0, 16).map((c) => ({
      name: c.character?.name || "Character",
      actor: c.person?.name || "Cast Member",
      role: "Cast",
      image: c.character?.image?.medium || c.person?.image?.medium || null,
      bio: ""
    }));

    const rawEpisodes = s._embedded?.episodes || [];
    const seasonMap = new Map();
    for (const ep of rawEpisodes) {
      const sn = ep.season || 1;
      if (!seasonMap.has(sn)) seasonMap.set(sn, []);
      seasonMap.get(sn).push({
        number: ep.number || 0,
        title: ep.name || `Episode ${ep.number}`,
        airDate: ep.airdate || "TBA",
        rating: ep.rating?.average || null,
        summary: stripHtml(ep.summary) || "Episode summary unavailable."
      });
    }

    const seasons = Array.from(seasonMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([season, episodes]) => ({ season, episodes }));

    const totalSeasons = s._embedded?.seasons?.length || seasons.length || null;

    return {
      ...item,
      summary: stripHtml(s.summary) || item.summary,
      poster: s.image?.original || s.image?.medium || item.poster,
      seasonsCount: totalSeasons,
      episodesCount: rawEpisodes.length || null,
      seasons,
      characters: cast,
      specs: {
        ...item.specs,
        "Total Seasons": totalSeasons ? String(totalSeasons) : "TBA",
        "Total Episodes": rawEpisodes.length ? String(rawEpisodes.length) : "TBA",
        "Schedule": s.schedule?.days?.length ? `${s.schedule.days.join(", ")} ${s.schedule.time || ""}` : "On-Demand / Complete"
      },
      needsHydration: false
    };
  }

  // 2. Wikipedia Live Search + Infobox Parser (Free, zero API key, covers ANY upcoming or past movie/series)
  async function searchWikipediaMedia(query) {
    const mediaSearchUrl =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query + " film OR series OR television")}` +
      `&gsrlimit=8&prop=pageimages|description|extracts&exintro=true&explaintext=true&exsentences=3&piprop=thumbnail&pithumbsize=420&format=json&origin=*`;

    const exactSearchUrl =
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}` +
      `&gsrlimit=6&prop=pageimages|description|extracts&exintro=true&explaintext=true&exsentences=3&piprop=thumbnail&pithumbsize=420&format=json&origin=*`;

    const [mediaRes, exactRes] = await Promise.allSettled([
      fetchJsonWithTimeout(mediaSearchUrl),
      fetchJsonWithTimeout(exactSearchUrl)
    ]);

    const pagesMap = new Map();
    for (const res of [exactRes, mediaRes]) {
      if (res.status !== "fulfilled") continue;
      const pages = res.value?.query?.pages || {};
      for (const page of Object.values(pages)) {
        if (!pagesMap.has(page.pageid)) pagesMap.set(page.pageid, page);
      }
    }

    const workRegex = /\b(film|movie|motion picture|television series|tv series|web series|miniseries|animated series|sitcom|television program|television show|streaming series|anime series)\b/i;
    const personOrNonWorkRegex = /\b(actor|actress|filmmaker|film director|screenwriter|born \d{4}|fictional character|soundtrack album|video game|disambiguation)\b/i;
    const excludeTitleRegex = /\b(disambiguation|awards|list of .+ episodes)\b/i;

    const candidates = Array.from(pagesMap.values()).filter((p) => {
      if (excludeTitleRegex.test(p.title || "")) return false;
      const titleAndDesc = `${p.title || ""} ${p.description || ""}`;
      const extract = p.extract || "";
      if (personOrNonWorkRegex.test(p.description || "") && !workRegex.test(p.description || "")) {
        return false;
      }
      return workRegex.test(titleAndDesc) || /\b(?:is|was) an?(?:\s+\w+){0,5}\s+(?:film|movie|television series|web series|miniseries|sitcom)\b/i.test(extract);
    });

    return candidates.slice(0, 8).map((p) => {
      const desc = `${p.description || ""} ${p.extract || ""}`;
      const isSeries = /(television series|tv series|web series|miniseries|animated series|sitcom|television show|television program|streaming series)/i.test(desc);
      const yearMatch = desc.match(/\b(19\d{2}|20\d{2})\b/);
      const year = yearMatch ? parseInt(yearMatch[1], 10) : null;
      const isUpcoming = /(upcoming|scheduled to be released|will be released|in development|post-production)/i.test(desc) || (year && year > new Date().getFullYear());

      const rawDescTag = (p.description || "").split(",")[0].trim();
      const genreTag = rawDescTag && rawDescTag.length <= 26 ? rawDescTag : isSeries ? "Web Series" : "Feature Film";

      return {
        id: `wiki-${p.pageid}`,
        wikiTitle: p.title,
        provider: "wikipedia",
        title: p.title.replace(/\s*\((?:\d{4}\s+)?(?:film|TV series|web series|miniseries)\)\s*$/i, ""),
        rawWikiTitle: p.title,
        type: isSeries ? "series" : "movie",
        status: isUpcoming ? "upcoming" : "released",
        releaseDate: year ? `${year}` : "TBA",
        year: year || "TBA",
        runtime: "See Dossier",
        genres: [genreTag],
        language: "Check Dossier",
        country: "Check Dossier",
        poster: p.thumbnail?.source || null,
        summary: p.extract || p.description || "Click to load full Wikipedia infobox, cast, and box office details.",
        ratings: {
          imdb: null,
          rottenTomatoes: null,
          metacritic: null,
          audienceHype: null
        },
        financials: {
          budget: null,
          worldwide: null,
          note: "Open full dossier to parse live Budget & Box Office earnings from Wikipedia."
        },
        characters: [],
        awards: [],
        trivia: [],
        specs: {
          "Wikipedia Page": p.title
        },
        officialSite: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, "_"))}`,
        source: "Wikipedia Live",
        needsHydration: true
      };
    });
  }

  function extractInfoboxFields(htmlString) {
    const doc = new DOMParser().parseFromString(htmlString, "text/html");
    const infobox = doc.querySelector("table.infobox");
    const fields = {};
    let poster = null;

    if (infobox) {
      const img = infobox.querySelector("td.infobox-image img, img");
      if (img) {
        const src = img.getAttribute("src") || "";
        poster = src.startsWith("//") ? `https:${src}` : src;
      }

      const rows = infobox.querySelectorAll("tr");
      rows.forEach((tr) => {
        const th = tr.querySelector("th");
        const td = tr.querySelector("td");
        if (!th || !td) return;
        const key = th.textContent.replace(/\s+/g, " ").trim().toLowerCase();
        // Extract list items cleanly if present
        const lis = td.querySelectorAll("li");
        let val = "";
        if (lis.length > 0) {
          val = Array.from(lis)
            .map((li) => li.textContent.replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim())
            .filter(Boolean)
            .join(", ");
        } else {
          val = td.textContent.replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim();
        }
        if (key && val) fields[key] = val;
      });
    }

    return { fields, poster };
  }

  async function hydrateWikipediaItem(item) {
    const title = item.rawWikiTitle || item.wikiTitle;
    const parseUrl = `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(title)}&prop=text|sections&section=0&format=json&origin=*`;
    const extractUrl = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=extracts|pageimages&explaintext=true&exsectionformat=plain&pithumbsize=500&format=json&origin=*`;

    const [parseRes, extractRes] = await Promise.allSettled([
      fetchJsonWithTimeout(parseUrl),
      fetchJsonWithTimeout(extractUrl)
    ]);

    let fields = {};
    let infoboxPoster = null;
    let sections = [];
    if (parseRes.status === "fulfilled" && parseRes.value?.parse) {
      const html = parseRes.value.parse.text?.["*"] || "";
      const parsed = extractInfoboxFields(html);
      fields = parsed.fields;
      infoboxPoster = parsed.poster;
      sections = parseRes.value.parse.sections || [];
    }

    let fullExtract = "";
    let pageThumb = null;
    if (extractRes.status === "fulfilled") {
      const pages = extractRes.value?.query?.pages || {};
      const page = Object.values(pages)[0];
      fullExtract = page?.extract || "";
      pageThumb = page?.thumbnail?.source || null;
    }

    // Try to extract Plot section from extract text if present
    let plotText = item.summary;
    if (fullExtract) {
      const intro = fullExtract.split("\n\n")[0];
      const plotMatch = fullExtract.match(/(?:Plot|Premise|Synopsis)\n([\s\S]{80,1400}?)(?:\n\n[A-Z][a-z]+|\n==|$)/);
      plotText = plotMatch ? `${intro}\n\n${plotMatch[1].trim()}` : fullExtract.slice(0, 1200);
    }

    const starringRaw = fields["starring"] || "";
    const starringList = starringRaw
      ? starringRaw.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 12)
      : [];

    const characters = starringList.map((actor) => ({
      name: "Featured Cast",
      actor,
      role: "Starring",
      bio: "Cast member listed in Wikipedia infobox."
    }));

    const rawBudget = fields["budget"] || null;
    const rawBoxOffice = fields["box office"] || null;
    const parsedBudget = parseCurrencyString(rawBudget);
    const parsedBoxOffice = parseCurrencyString(rawBoxOffice);

    const releaseDate = fields["release date"] || fields["release dates"] || fields["original release"] || item.releaseDate;
    const network = fields["original network"] || fields["network"] || fields["distributed by"] || "";
    const status = inferStatusFromDate(releaseDate, item.status === "upcoming" ? "announced" : null);

    // Try enriching ratings via OMDb if user provided OMDb key
    let enriched = {
      ...item,
      poster: item.poster || pageThumb || infoboxPoster,
      summary: plotText,
      status,
      releaseDate,
      runtime: fields["running time"] || item.runtime,
      director: fields["directed by"] || fields["created by"] || fields["developed by"] || "See Credits",
      writers: (fields["written by"] || fields["screenplay by"] || "").split(",").map((s) => s.trim()).filter(Boolean),
      composer: fields["music by"] || "N/A",
      studios: (fields["production companies"] || fields["production company"] || "").split(",").map((s) => s.trim()).filter(Boolean),
      distributor: fields["distributed by"] || network || "N/A",
      country: fields["country"] || fields["countries"] || fields["country of origin"] || item.country,
      language: fields["language"] || fields["original language"] || item.language,
      whereToWatch: network ? network.split(",").map((s) => s.trim()).slice(0, 4) : item.whereToWatch,
      seasonsCount: fields["no. of seasons"] ? parseInt(fields["no. of seasons"], 10) : item.seasonsCount,
      episodesCount: fields["no. of episodes"] ? parseInt(fields["no. of episodes"], 10) : item.episodesCount,
      characters: characters.length ? characters : item.characters,
      financials: {
        budget: parsedBudget,
        budgetText: rawBudget,
        worldwide: parsedBoxOffice,
        worldwideText: rawBoxOffice,
        openingWeekend: null,
        domestic: null,
        international: null,
        note: rawBoxOffice
          ? `Box Office reported on Wikipedia: ${rawBoxOffice}`
          : rawBudget
            ? `Budget reported: ${rawBudget}. Box office figures unavailable or unreleased.`
            : "Box office earnings data not listed in Wikipedia infobox."
      },
      specs: {
        ...item.specs,
        ...(fields["cinematography"] ? { "Cinematography": fields["cinematography"] } : {}),
        ...(fields["edited by"] ? { "Edited By": fields["edited by"] } : {}),
        ...(sections.length ? { "Article Sections": sections.slice(0, 6).map((s) => s.line).join(", ") } : {})
      },
      needsHydration: false
    };

    const keys = getKeys();
    if (keys.omdb) {
      enriched = await enrichWithOMDb(enriched, keys.omdb);
    }
    return enriched;
  }

  // 3. Optional TMDB Search & Hydration
  async function searchTMDB(query, tmdbKey) {
    const isBearer = tmdbKey.length > 40;
    const headers = isBearer ? { Authorization: `Bearer ${tmdbKey}` } : {};
    const authParam = isBearer ? "" : `&api_key=${encodeURIComponent(tmdbKey)}`;
    const url = `https://api.themoviedb.org/3/search/multi?query=${encodeURIComponent(query)}&include_adult=false${authParam}`;
    const data = await fetchJsonWithTimeout(url, { headers });

    return (data.results || [])
      .filter((r) => r.media_type === "movie" || r.media_type === "tv")
      .slice(0, 8)
      .map((r) => {
        const isSeries = r.media_type === "tv";
        const date = r.release_date || r.first_air_date || "TBA";
        const year = date && date !== "TBA" ? parseInt(date.slice(0, 4), 10) : "TBA";
        return {
          id: `tmdb-${r.media_type}-${r.id}`,
          externalId: r.id,
          tmdbMediaType: r.media_type,
          provider: "tmdb",
          title: r.title || r.name,
          type: isSeries ? "series" : "movie",
          status: inferStatusFromDate(date),
          releaseDate: date,
          year,
          runtime: "Loading...",
          genres: [isSeries ? "Web Series" : "Movie"],
          language: (r.original_language || "en").toUpperCase(),
          country: "Global",
          poster: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : null,
          backdrop: r.backdrop_path ? `https://image.tmdb.org/t/p/w1280${r.backdrop_path}` : null,
          summary: r.overview || "No overview provided yet.",
          ratings: {
            imdb: r.vote_average ? Number(r.vote_average.toFixed(1)) : null,
            rottenTomatoes: null,
            metacritic: null,
            audienceHype: r.vote_average ? Math.round(r.vote_average * 10) : null,
            voteCount: r.vote_count
          },
          financials: { budget: null, worldwide: null, note: "Click to load TMDB budget & box office earnings." },
          characters: [],
          awards: [],
          trivia: [],
          specs: {},
          source: "TMDB Live",
          needsHydration: true
        };
      });
  }

  async function hydrateTMDBItem(item, tmdbKey) {
    const isBearer = tmdbKey.length > 40;
    const headers = isBearer ? { Authorization: `Bearer ${tmdbKey}` } : {};
    const authParam = isBearer ? "" : `&api_key=${encodeURIComponent(tmdbKey)}`;
    const type = item.tmdbMediaType || (item.type === "series" ? "tv" : "movie");
    const url = `https://api.themoviedb.org/3/${type}/${item.externalId}?append_to_response=credits,videos,watch/providers,external_ids${authParam}`;
    const d = await fetchJsonWithTimeout(url, { headers });

    const cast = (d.credits?.cast || []).slice(0, 18).map((c) => ({
      name: c.character || "Role",
      actor: c.name,
      role: c.order < 4 ? "Lead" : "Supporting",
      image: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : null,
      bio: ""
    }));

    const directors = (d.credits?.crew || [])
      .filter((c) => c.job === "Director")
      .map((c) => c.name);
    const writers = (d.credits?.crew || [])
      .filter((c) => ["Writer", "Screenplay", "Story"].includes(c.job))
      .map((c) => c.name);
    const composers = (d.credits?.crew || [])
      .filter((c) => c.job === "Original Music Composer")
      .map((c) => c.name);

    const providersUS = d["watch/providers"]?.results?.US || d["watch/providers"]?.results?.IN || {};
    const watchList = [
      ...(providersUS.flatrate || []).map((p) => p.provider_name),
      ...(providersUS.rent || []).slice(0, 2).map((p) => `${p.provider_name} (Rent)`)
    ];

    const trailer = (d.videos?.results || []).find((v) => v.site === "YouTube" && v.type === "Trailer") ||
                    (d.videos?.results || []).find((v) => v.site === "YouTube");

    let enriched = {
      ...item,
      tagline: d.tagline || "",
      genres: (d.genres || []).map((g) => g.name),
      runtime: d.runtime ? `${d.runtime} min` : d.episode_run_time?.[0] ? `${d.episode_run_time[0]} min / ep` : "TBA",
      seasonsCount: d.number_of_seasons || null,
      episodesCount: d.number_of_episodes || null,
      director: directors.join(", ") || (d.created_by || []).map((c) => c.name).join(", ") || "N/A",
      writers: [...new Set(writers)],
      composer: composers[0] || "N/A",
      studios: (d.production_companies || []).map((p) => p.name),
      country: (d.production_countries || []).map((c) => c.name).join(", ") || item.country,
      whereToWatch: watchList.length ? [...new Set(watchList)] : ["Theaters / Check Local Listings"],
      characters: cast,
      trailerUrl: trailer ? `https://www.youtube.com/watch?v=${trailer.key}` : null,
      imdbId: d.external_ids?.imdb_id || d.imdb_id || null,
      financials: {
        budget: d.budget > 0 ? d.budget : null,
        worldwide: d.revenue > 0 ? d.revenue : null,
        openingWeekend: null,
        domestic: null,
        international: null,
        note: d.revenue > 0
          ? "Official worldwide box office revenue reported by TMDB."
          : "Revenue not yet reported (upcoming release or streaming exclusive)."
      },
      specs: {
        "TMDB Status": d.status || "Unknown",
        "Popularity Score": d.popularity ? d.popularity.toFixed(1) : "N/A",
        "Votes": d.vote_count ? d.vote_count.toLocaleString() : "0"
      },
      needsHydration: false
    };

    const keys = getKeys();
    if (keys.omdb) {
      enriched = await enrichWithOMDb(enriched, keys.omdb);
    }
    return enriched;
  }

  async function enrichWithOMDb(item, omdbKey) {
    try {
      const param = item.imdbId
        ? `i=${encodeURIComponent(item.imdbId)}`
        : `t=${encodeURIComponent(item.title)}${item.year && item.year !== "TBA" ? `&y=${item.year}` : ""}`;
      const url = `https://www.omdbapi.com/?${param}&plot=full&apikey=${encodeURIComponent(omdbKey)}`;
      const d = await fetchJsonWithTimeout(url, {}, 5000);
      if (d.Response !== "True") return item;

      const rt = (d.Ratings || []).find((r) => r.Source === "Rotten Tomatoes");
      const rtScore = rt ? parseInt(rt.Value, 10) : item.ratings.rottenTomatoes;
      const meta = d.Metascore && d.Metascore !== "N/A" ? parseInt(d.Metascore, 10) : item.ratings.metacritic;
      const imdb = d.imdbRating && d.imdbRating !== "N/A" ? parseFloat(d.imdbRating) : item.ratings.imdb;
      const boxOfficeParsed = d.BoxOffice && d.BoxOffice !== "N/A" ? parseCurrencyString(d.BoxOffice) : null;

      return {
        ...item,
        poster: item.poster || (d.Poster && d.Poster !== "N/A" ? d.Poster : null),
        certificate: d.Rated && d.Rated !== "N/A" ? d.Rated : item.certificate,
        summary: d.Plot && d.Plot !== "N/A" && d.Plot.length > (item.summary || "").length ? d.Plot : item.summary,
        awards: d.Awards && d.Awards !== "N/A" ? [d.Awards, ...(item.awards || [])] : item.awards,
        ratings: {
          ...item.ratings,
          imdb,
          rottenTomatoes: rtScore,
          metacritic: meta
        },
        financials: {
          ...item.financials,
          domestic: item.financials?.domestic || boxOfficeParsed,
          worldwide: item.financials?.worldwide || boxOfficeParsed,
          note: d.BoxOffice && d.BoxOffice !== "N/A"
            ? `${item.financials?.note || ""} OMDb Domestic Box Office: ${d.BoxOffice}`.trim()
            : item.financials?.note
        }
      };
    } catch {
      return item;
    }
  }

  // Unified Live Search across all available providers
  async function searchAllSources(query) {
    const q = query.trim();
    if (!q) return [];
    const keys = getKeys();

    const tasks = [
      searchTVMaze(q),
      searchWikipediaMedia(q)
    ];

    if (keys.tmdb) {
      tasks.unshift(searchTMDB(q, keys.tmdb));
    }

    const results = await Promise.allSettled(tasks);
    const merged = [];
    const seenKeys = new Set();

    for (const res of results) {
      if (res.status !== "fulfilled") continue;
      for (const item of res.value) {
        const dedupKey = `${item.title.toLowerCase().replace(/[^a-z0-9]/g, "")}-${item.type}`;
        if (!seenKeys.has(dedupKey)) {
          seenKeys.add(dedupKey);
          merged.push(item);
        }
      }
    }

    return merged;
  }

  async function hydrateItem(item) {
    if (!item || !item.needsHydration) return item;
    const keys = getKeys();
    try {
      if (item.provider === "tmdb" && keys.tmdb) {
        return await hydrateTMDBItem(item, keys.tmdb);
      }
      if (item.provider === "tvmaze") {
        return await hydrateTVMazeShow(item);
      }
      if (item.provider === "wikipedia") {
        return await hydrateWikipediaItem(item);
      }
    } catch (err) {
      console.warn("Hydration fallback:", err);
    }
    return { ...item, needsHydration: false };
  }

  window.CineVaultAPI = {
    getKeys,
    saveKeys,
    hydrateCatalogPosters,
    searchAllSources,
    hydrateItem,
    fetchWikiPoster
  };
})();
