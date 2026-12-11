# CineVault — Movie & Web Series Encyclopedia

A modern, zero-build web application to explore **upcoming and past movies & web series** with plot summaries, characters & cast, multi-source ratings, box office earnings, seasons & episodes, awards, trivia, and side-by-side comparisons.

## Features
- **Universal Search:** Combines a curated catalog with live zero-key search via **TVMaze API** and **Wikipedia Infobox / REST API** (plus optional **TMDB** & **OMDb** API keys in *Data Sources*).
- **Upcoming & Past Releases:** Dedicated filtering for upcoming 2026–2027 titles with release countdowns, alongside classic and recent blockbusters & series.
- **Full Title Dossier:** Multi-tab modal with Overview & Story, Characters & Cast, Ratings & Box Office Earnings (Budget, Opening Weekend, Domestic, International, Worldwide, Gross-to-Budget multiple), Seasons & Episodes, and Awards & Trivia.
- **Watchlist & Side-by-Side Compare:** Bookmark titles locally (`localStorage`) and compare any two movies or web series side-by-side.

## Running Locally
Double-click `index.html` or start the included zero-dependency PowerShell server:

```powershell
powershell -ExecutionPolicy Bypass -File .\server.ps1 -Port 8765
```
Then open `http://localhost:8765/index.html`.
