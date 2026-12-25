# Vernier

**Read between the ticks.** A keyboard-first terminal for market data: quotes, charts, news,
screens and watchlists from one command bar.

```
NVDA                          a quote
AAPL chart 1y vs MSFT         a comparison
screen pe<15 yield>3          a shortlist
watch add TTE SAP to Europe   a list
```

Start typing on any screen and you are in the command bar. The first line under it says what
Enter will do. Press `?` for every command and key.

## Run it

You need Node 20.9 or newer, and Docker (or any Postgres 14+).

```bash
npm install
npm run setup
npm run dev
```

Open http://localhost:3000 and choose **Open the demo desk**.

`setup` writes `.env`, starts Postgres in Docker, creates the tables and loads 569 instruments
with six years of prices for the well-known ones. No accounts or keys are needed. To use your
own database, put its URL in `.env` as `DATABASE_URL` first; `setup` can be run again safely.

## Where the data comes from

| Market | Source | What you need |
|---|---|---|
| Crypto | Coinbase Exchange | Nothing |
| FX | ECB reference rates, via Frankfurter | Nothing |
| US stocks and funds | Alpaca, 15 minutes delayed | A free key |
| Company figures, unknown tickers | Finnhub | A free key |
| Filings | SEC EDGAR | `SEC_CONTACT`, your name and email |
| Anything without a source | Local simulator, labelled **SIM** | Nothing |

Add keys to `.env` and restart. Simulated rows are replaced as real ones arrive. Set
`DATA_MODE=demo` to stay offline.

**Keeping it cheap.** Every screen reads Postgres. A source is called only when a stored row is
too old for the time of day, in batches, and never past a hard daily and per-minute budget kept
in the database. A closed exchange is not polled, and the screener makes no calls at all. The
`usage` screen shows what was spent and what was avoided.

**Adding a paid vendor.** Implement `MarketProvider` (`src/lib/market/types.ts`) in one file under
`src/lib/market/providers`, then list it in `src/lib/market/router.ts`.

## Deploy

### Vercel and a hosted Postgres

1. Create a Postgres database (Neon, Supabase and others have free plans).
2. Import the repository into Vercel and set these variables:
   - `DATABASE_URL`. If it goes through a pooler, also `DIRECT_DATABASE_URL` for migrations.
   - `AUTH_SECRET`, from `openssl rand -base64 32`.
   - `DEMO_LOGIN`: `false`, unless you want a public demo.
   - `CRON_SECRET`: any long random string. It switches on the daily refresh in `vercel.json`.
   - The data keys you have.
3. Deploy. The build applies migrations.
4. Load the instruments once from your computer, with the same variables in your shell:

```bash
DATABASE_URL="<production url>" DEMO_LOGIN=false npm run db:seed
```

### Any Node host

```bash
npm ci
npm run build
npm run db:deploy
npm run db:seed
npm start
```

Set `AUTH_TRUST_HOST=true` and serve it over HTTPS. Run `npm run refresh` once a day after the US
close. `/api/health` answers 200 when the database is reachable.

## Before you open it to other people

- Free data plans are generally for personal use. Showing prices to the public usually needs a
  display licence, so check each source's terms.
- There is no email verification or password reset yet.
- The demo desk is one shared account: everyone who opens it can edit its lists.

## Working on it

| Command | |
|---|---|
| `npm test` | Unit tests. Set `TEST_DATABASE_URL` to include the budget race test |
| `npm run typecheck`, `npm run lint` | |
| `npm run refresh` | Update every price, headline and a slice of company figures |

```
src/lib/command     the command language
src/lib/screen      the screener language
src/lib/market      providers, router, market clock, simulator
src/lib/services    reads and writes behind each screen
src/app/(desk)      signed-in screens
src/components      the interface
```

`PLAN.md` has the design, the data model and what version one leaves out.

## Credits

Company reference data is from [datasets/s-and-p-500-companies](https://github.com/datasets/s-and-p-500-companies)
under CC BY-SA 4.0 (`prisma/data/README.md`). Type is Archivo and Spline Sans Mono, both under the
SIL Open Font License. Vernier is independent and not affiliated with any data vendor or terminal
maker. Nothing it shows is investment advice.
