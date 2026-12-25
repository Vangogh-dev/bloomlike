# Vernier: version one plan

> Read between the ticks.

Vernier is a keyboard-first terminal for market data. A vernier scale is the small
sliding ruler on a caliper that lets you read finer than the main scale allows; the
product borrows its look (ruled edges, one index mark) and its job (precise reading).

## The idea in three rules

1. **Letters go to the command bar, everything else drives the screen.** Start typing
   anywhere and you are writing a command. Arrows, digits and punctuation act on what
   is in front of you. There is nothing else to memorise.
2. **Commands are words, not codes.** `AAPL chart 1y vs MSFT`, `screen pe<15 yield>3`.
   Any unambiguous prefix works (`AAPL ch 1y`), and the bar says what Enter will do
   before you press it.
3. **Postgres is the terminal; APIs only refill it.** Every screen reads the database.
   Providers are called when a stored row is too old, in batches, inside a hard budget.

## Data cost

This is the hard part, so it shapes the design.

| Technique | Effect |
|---|---|
| Read-through store: quotes, bars, metrics and news are saved with source and time | A second view costs nothing, for any user |
| Freshness follows the market clock | A closed exchange is not polled |
| Batch and single-flight | Forty watchlist rows are one request; ten viewers are one request |
| Hard budgets per provider, counted in Postgres | A free tier cannot be overrun; when spent, screens show stored data and its age |
| Screener runs on SQL | Filtering the universe makes zero API calls |
| ETFs stand in for index levels | Index feeds are licensed; SPY and QQQ are not |

The `usage` screen shows calls spent, calls saved and what is left.

### Providers

Each sits behind `MarketProvider` (`src/lib/market/types.ts`).

| Provider | Covers | Key | Free limit used |
|---|---|---|---|
| Coinbase Exchange | Crypto quotes and candles | None | 300 / min (public limit is higher) |
| Frankfurter (ECB rates) | Daily FX | None | 60 / min (self-imposed) |
| SEC EDGAR | Company filings, shown as news | None (contact string) | 120 / min |
| Alpaca Basic | US stocks and ETFs: quotes, bars, news | Free | 180 / min |
| Finnhub | Fundamentals, unknown-ticker lookup, quote and news fallback | Free | 55 / min |
| Simulator | Everything, offline | None | n/a |

The simulator is the local stub. It is deterministic and always labelled **SIM**. A live
provider that fails is never replaced by it: the screen shows older real data with its
age. The one exception is first-time setup without a network, where the seed fills the
gaps with SIM rows and the first successful fetch replaces them. The company list (names,
sectors, CIKs) is real.

## Data model

| Table | Purpose |
|---|---|
| `User` | Email, password hash, theme and keyboard preferences, active watchlist |
| `Instrument` | Symbol, name, asset class, sector, industry, exchange, CIK |
| `Quote` | One row per instrument: latest price, day stats, source, time |
| `Bar` | OHLCV by instrument, interval (`M5`, `M15`, `D1`) and time |
| `Metric` | Fundamentals and computed returns the screener filters on |
| `NewsItem`, `NewsLink` | Headlines and the instruments they mention |
| `Watchlist`, `WatchlistItem` | Ordered lists per user |
| `Screen` | Saved screens, stored as the query text itself |
| `CommandLog` | What was typed and how it resolved; feeds history |
| `SyncState` | When each thing was last fetched, and from where |
| `RateWindow` | Counters behind provider budgets and sign-in throttling |

## Screens

| Route | Command | What it does |
|---|---|---|
| `/signin`, `/signup` | | Email and password, or one click into the demo desk |
| `/market` | `market` | Benchmarks, sectors, movers, headlines |
| `/i/[symbol]` | `AAPL` | Quote, range scales, chart, statistics, peers, news |
| `/i/[symbol]/chart` | `AAPL chart 1y vs MSFT` | Full chart, keyboard crosshair, comparison |
| `/i/[symbol]/news` | `AAPL news` | Headlines and filings for one instrument |
| `/news` | `news`, `news energy` | The whole feed, filterable |
| `/screen` | `screen pe<15 yield>3` | Query, results, saved screens |
| `/watch`, `/watch/[id]` | `watch`, `watch add NVDA` | Watchlists |
| `/usage` | `usage` | API budgets |
| `/help`, `/settings` | `help`, `settings` | Reference and preferences |

## Services

- **Next.js 16** (App Router, TypeScript, Tailwind 4, Cache Components)
- **Postgres** through **Prisma 7**: Docker locally, any hosted Postgres in production
- **Auth.js 5**, credentials provider, JWT sessions, scrypt hashes
- Charts are drawn in-house as SVG, with no charting dependency

## Left out of version one

- Streaming prices (polling is enough at these budgets), order entry, portfolios
- Alerts, options, futures, bonds, estimates, transcripts
- Index levels and non-US exchanges (licensing)
- Social sign-in, email verification, password reset, teams
- Multi-pane layouts and custom indicators beyond moving averages
- Redistribution rights: free tiers are for personal use (see README)

## Build order

1. Schema, universe, simulator, provider router, auth
2. Core loop: type a command → resolve → fetch → save → show
3. Charts, watchlists, screener, news, market board, usage
4. Seed data, tests, desktop and mobile walkthrough
