import type { AssetClass } from "./types";

/**
 * Instruments beyond the company list in prisma/data/companies.csv.
 * `rank` orders suggestions; lower comes first.
 */
export interface UniverseEntry {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  sector?: string;
  industry?: string;
  exchange?: string;
  headquarters?: string;
}

/** Sector name → the fund that tracks it. */
export const SECTOR_FUNDS: Record<string, string> = {
  "Information Technology": "XLK",
  "Communication Services": "XLC",
  "Consumer Discretionary": "XLY",
  "Consumer Staples": "XLP",
  Energy: "XLE",
  Financials: "XLF",
  "Health Care": "XLV",
  Industrials: "XLI",
  Materials: "XLB",
  "Real Estate": "XLRE",
  Utilities: "XLU",
};

export const SECTORS = Object.keys(SECTOR_FUNDS);

const etf = (symbol: string, name: string, industry: string, sector?: string): UniverseEntry => ({
  symbol, name, assetClass: "ETF", industry, sector, exchange: "NYSE Arca",
});
const adr = (symbol: string, name: string, sector: string, industry: string, headquarters: string): UniverseEntry => ({
  symbol, name, assetClass: "STOCK", sector, industry, headquarters, exchange: "NYSE",
});
const coin = (base: string, name: string): UniverseEntry => ({
  symbol: `${base}-USD`, name, assetClass: "CRYPTO", industry: "Digital asset", exchange: "Coinbase",
});
const pair = (base: string, quote: string, name: string): UniverseEntry => ({
  symbol: `${base}${quote}`, name, assetClass: "FX", industry: "Currency pair", exchange: "ECB reference",
});

export const EXTRA_INSTRUMENTS: UniverseEntry[] = [
  etf("SPY", "SPDR S&P 500 ETF", "US large caps"),
  etf("QQQ", "Invesco QQQ Trust", "Nasdaq-100"),
  etf("DIA", "SPDR Dow Jones Industrial Average ETF", "US blue chips"),
  etf("IWM", "iShares Russell 2000 ETF", "US small caps"),
  etf("VTI", "Vanguard Total Stock Market ETF", "US all caps"),
  etf("EFA", "iShares MSCI EAFE ETF", "Developed ex-US"),
  etf("EEM", "iShares MSCI Emerging Markets ETF", "Emerging markets"),
  etf("VGK", "Vanguard FTSE Europe ETF", "Europe"),
  etf("EWJ", "iShares MSCI Japan ETF", "Japan"),
  etf("TLT", "iShares 20+ Year Treasury Bond ETF", "Long Treasuries"),
  etf("IEF", "iShares 7-10 Year Treasury Bond ETF", "Intermediate Treasuries"),
  etf("SHY", "iShares 1-3 Year Treasury Bond ETF", "Short Treasuries"),
  etf("LQD", "iShares Investment Grade Corporate Bond ETF", "Corporate bonds"),
  etf("HYG", "iShares High Yield Corporate Bond ETF", "High-yield bonds"),
  etf("GLD", "SPDR Gold Shares", "Gold"),
  etf("SLV", "iShares Silver Trust", "Silver"),
  etf("USO", "United States Oil Fund", "Crude oil"),
  etf("UNG", "United States Natural Gas Fund", "Natural gas"),
  etf("SMH", "VanEck Semiconductor ETF", "Semiconductors", "Information Technology"),
  ...Object.entries(SECTOR_FUNDS).map(([sector, symbol]) =>
    etf(symbol, `${sector} Select Sector SPDR Fund`, "US sector", sector),
  ),
  adr("TSM", "Taiwan Semiconductor (ADR)", "Information Technology", "Semiconductors", "Hsinchu, Taiwan"),
  adr("ASML", "ASML Holding (NY shares)", "Information Technology", "Semiconductor Equipment", "Veldhoven, Netherlands"),
  adr("NVO", "Novo Nordisk (ADR)", "Health Care", "Pharmaceuticals", "Bagsværd, Denmark"),
  adr("AZN", "AstraZeneca (ADR)", "Health Care", "Pharmaceuticals", "Cambridge, United Kingdom"),
  adr("SHEL", "Shell (ADR)", "Energy", "Integrated Oil & Gas", "London, United Kingdom"),
  adr("TTE", "TotalEnergies (ADR)", "Energy", "Integrated Oil & Gas", "Courbevoie, France"),
  adr("SNY", "Sanofi (ADR)", "Health Care", "Pharmaceuticals", "Paris, France"),
  adr("SAP", "SAP (ADR)", "Information Technology", "Application Software", "Walldorf, Germany"),
  adr("TM", "Toyota Motor (ADR)", "Consumer Discretionary", "Automobile Manufacturers", "Toyota City, Japan"),
  adr("BABA", "Alibaba Group (ADR)", "Consumer Discretionary", "Broadline Retail", "Hangzhou, China"),
  adr("SHOP", "Shopify", "Information Technology", "Application Software", "Ottawa, Canada"),
  adr("SPOT", "Spotify Technology", "Communication Services", "Movies & Entertainment", "Stockholm, Sweden"),
  coin("BTC", "Bitcoin"),
  coin("ETH", "Ether"),
  coin("SOL", "Solana"),
  coin("XRP", "XRP"),
  coin("ADA", "Cardano"),
  coin("DOGE", "Dogecoin"),
  coin("AVAX", "Avalanche"),
  coin("LINK", "Chainlink"),
  coin("DOT", "Polkadot"),
  coin("LTC", "Litecoin"),
  coin("BCH", "Bitcoin Cash"),
  coin("UNI", "Uniswap"),
  pair("EUR", "USD", "Euro / US dollar"),
  pair("GBP", "USD", "Pound sterling / US dollar"),
  pair("AUD", "USD", "Australian dollar / US dollar"),
  pair("USD", "JPY", "US dollar / Japanese yen"),
  pair("USD", "CHF", "US dollar / Swiss franc"),
  pair("USD", "CAD", "US dollar / Canadian dollar"),
  pair("USD", "SEK", "US dollar / Swedish krona"),
  pair("USD", "CNY", "US dollar / Chinese yuan"),
  pair("USD", "INR", "US dollar / Indian rupee"),
  pair("EUR", "GBP", "Euro / Pound sterling"),
  pair("EUR", "CHF", "Euro / Swiss franc"),
  pair("EUR", "JPY", "Euro / Japanese yen"),
];

/** Names people look for first. Everything else ranks after these. */
export const FEATURED = [
  "AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "AVGO", "TSLA", "JPM", "LLY",
  "V", "XOM", "UNH", "MA", "COST", "WMT", "PG", "HD", "NFLX", "JNJ",
  "ORCL", "BAC", "CRM", "KO", "CVX", "AMD", "PEP", "DIS", "MCD", "CAT",
  "GE", "INTC", "BA", "NKE", "PFE", "GS", "QCOM", "ADBE", "NEE", "PLTR",
  "SPY", "QQQ", "DIA", "IWM", "TLT", "GLD", "USO", "TSM", "ASML", "TTE", "SNY", "SAP",
  "BTC-USD", "ETH-USD", "SOL-USD", "XRP-USD", "EURUSD", "GBPUSD", "USDJPY", "EURGBP",
];

/** The strip along the top of the market board. */
export const BENCHMARKS = ["SPY", "QQQ", "IWM", "TLT", "GLD", "USO", "BTC-USD", "EURUSD"];

export function rankOf(symbol: string, assetClass: AssetClass): number {
  const i = FEATURED.indexOf(symbol);
  if (i >= 0) return i;
  return assetClass === "STOCK" ? 500 : 300;
}
