import type { Ref } from "../types";
import { hash, uniform } from "./random";

/**
 * Rough starting points for the simulator, so invented prices land in a believable
 * range. These are round numbers, not quotes.
 *
 * [price, market cap in billions, P/E (0 = none), dividend yield %, beta]
 */
type Row = [price: number, cap: number, pe: number, dividend: number, beta: number];

const KNOWN: Record<string, Row> = {
  AAPL: [255, 3800, 33, 0.4, 1.15], MSFT: [495, 3680, 34, 0.7, 0.95], NVDA: [182, 4430, 44, 0.02, 1.8],
  AMZN: [228, 2430, 33, 0, 1.25], GOOGL: [265, 3200, 26, 0.3, 1.05], GOOG: [266, 3200, 26, 0.3, 1.05],
  META: [690, 1740, 26, 0.3, 1.25], AVGO: [345, 1620, 68, 0.7, 1.45], TSLA: [390, 1260, 190, 0, 2.1],
  JPM: [298, 815, 15, 2.0, 1.1], LLY: [820, 735, 52, 0.7, 0.55], V: [340, 660, 33, 0.7, 0.9],
  XOM: [116, 495, 16, 3.4, 0.6], UNH: [335, 303, 17, 2.6, 0.6], MA: [565, 512, 37, 0.5, 0.95],
  COST: [925, 410, 51, 0.6, 0.95], WMT: [103, 822, 39, 0.9, 0.65], PG: [148, 346, 23, 2.8, 0.4],
  HD: [385, 383, 26, 2.4, 1.0], NFLX: [112, 475, 47, 0, 1.5], JNJ: [190, 457, 20, 2.7, 0.35],
  ORCL: [235, 670, 54, 0.8, 1.35], BAC: [52, 385, 14, 2.1, 1.25], CRM: [245, 233, 35, 0.7, 1.3],
  KO: [69, 297, 24, 2.9, 0.4], CVX: [155, 312, 20, 4.4, 0.75], AMD: [205, 334, 95, 0, 1.9],
  PEP: [146, 200, 26, 3.9, 0.45], DIS: [113, 203, 18, 1.3, 1.4], MCD: [305, 217, 26, 2.4, 0.55],
  CAT: [510, 239, 27, 1.1, 1.4], GE: [298, 315, 41, 0.5, 1.45], INTC: [36, 171, 0, 0, 1.3],
  BA: [208, 158, 0, 0, 1.45], NKE: [70, 103, 35, 2.3, 1.25], PFE: [25, 142, 14, 6.8, 0.45],
  GS: [780, 236, 16, 2.0, 1.4], QCOM: [165, 177, 16, 2.1, 1.25], ADBE: [350, 146, 22, 0, 1.5],
  NEE: [80, 165, 28, 2.9, 0.7], PLTR: [175, 415, 390, 0, 2.4], T: [27, 193, 15, 4.1, 0.4],
  VZ: [42, 177, 9, 6.5, 0.4], CSCO: [70, 277, 27, 2.3, 0.9], IBM: [285, 265, 45, 2.4, 0.7],
  ABBV: [220, 389, 90, 3.0, 0.5], MRK: [88, 220, 13, 3.7, 0.4], TMO: [545, 206, 31, 0.3, 0.8],
  ABT: [130, 226, 16, 1.8, 0.7], LIN: [450, 211, 32, 1.3, 0.9], WFC: [84, 269, 14, 2.1, 1.25],
  AXP: [345, 238, 23, 0.9, 1.25], MS: [165, 263, 17, 2.4, 1.3], C: [100, 184, 14, 2.4, 1.35],
  "BRK.B": [495, 1068, 17, 0, 0.75], PM: [158, 246, 30, 3.7, 0.5], TXN: [180, 164, 33, 3.1, 1.0],
  INTU: [665, 185, 48, 0.7, 1.25], NOW: [900, 187, 110, 0, 1.0], ISRG: [520, 185, 70, 0, 1.6],
  UBER: [92, 192, 16, 0, 1.4], BKNG: [5050, 164, 33, 0.8, 1.35], GILD: [122, 151, 19, 2.6, 0.35],
  AMGN: [310, 167, 25, 3.1, 0.5], PGR: [225, 132, 12, 2.2, 0.35], LMT: [480, 112, 27, 2.8, 0.3],
  HON: [208, 132, 23, 2.2, 1.0], UPS: [88, 75, 13, 7.4, 1.1], SBUX: [85, 97, 37, 2.9, 1.0],
  GM: [62, 59, 9, 1.0, 1.3], F: [12.5, 50, 13, 4.8, 1.5], DAL: [60, 39, 9, 1.2, 1.5],
  MU: [215, 241, 28, 0.2, 1.6], AMAT: [225, 180, 27, 0.8, 1.6], LRCX: [150, 189, 34, 0.7, 1.7],
  PANW: [205, 143, 125, 0, 1.0], CRWD: [510, 127, 0, 0, 1.2], COP: [89, 111, 12, 3.6, 0.7],
  SLB: [36, 54, 13, 3.2, 1.1], DUK: [122, 95, 20, 3.5, 0.45], SO: [92, 101, 24, 3.2, 0.45],
  LOW: [238, 133, 20, 2.0, 1.0], TGT: [92, 42, 11, 5.0, 1.1], BLK: [1080, 167, 27, 2.0, 1.4],
  SPY: [672, 640, 0, 1.1, 1.0], QQQ: [608, 380, 0, 0.5, 1.2], DIA: [468, 41, 0, 1.5, 0.9],
  IWM: [243, 70, 0, 1.0, 1.2], VTI: [331, 520, 0, 1.2, 1.02], EFA: [94, 68, 0, 2.7, 0.85],
  EEM: [54, 20, 0, 2.2, 0.85], VGK: [81, 27, 0, 2.8, 0.9], EWJ: [82, 15, 0, 2.1, 0.7],
  TLT: [89, 49, 0, 4.3, -0.1], IEF: [96.5, 37, 0, 3.7, -0.05], SHY: [82.7, 23, 0, 3.8, 0],
  LQD: [111, 31, 0, 4.4, 0.15], HYG: [80.5, 18, 0, 5.7, 0.4], GLD: [378, 130, 0, 0, 0.1],
  SLV: [46, 26, 0, 0, 0.3], USO: [71, 1.1, 0, 0, 0.3], UNG: [13.4, 0.5, 0, 0, 0.1],
  SMH: [345, 35, 0, 0.4, 1.6], XLK: [283, 92, 0, 0.6, 1.25], XLC: [115, 26, 0, 1.0, 1.0],
  XLY: [234, 24, 0, 0.8, 1.2], XLP: [77, 16, 0, 2.7, 0.5], XLE: [89, 27, 0, 3.2, 0.8],
  XLF: [52.5, 52, 0, 1.4, 1.0], XLV: [152, 38, 0, 1.6, 0.6], XLI: [153, 23, 0, 1.3, 1.05],
  XLB: [87, 5.4, 0, 1.9, 1.0], XLRE: [41, 7.6, 0, 3.3, 0.9], XLU: [87, 22, 0, 2.7, 0.5],
  TSM: [285, 1478, 30, 1.0, 1.35], ASML: [1010, 392, 37, 0.8, 1.6], NVO: [49, 217, 13, 3.5, 0.6],
  AZN: [90, 279, 30, 1.8, 0.4], SHEL: [73, 212, 15, 3.9, 0.55], TTE: [63, 137, 10, 5.8, 0.6],
  SNY: [50, 122, 12, 4.4, 0.4], SAP: [240, 280, 36, 1.1, 1.15], TM: [205, 267, 9, 2.8, 0.6],
  BABA: [155, 370, 18, 1.3, 0.8], SHOP: [160, 208, 110, 0, 2.2], SPOT: [580, 119, 72, 0, 1.6],
  "BTC-USD": [92000, 1840, 0, 0, 0], "ETH-USD": [3050, 368, 0, 0, 0], "SOL-USD": [138, 77, 0, 0, 0],
  "XRP-USD": [2.1, 127, 0, 0, 0], "ADA-USD": [0.43, 15.8, 0, 0, 0], "DOGE-USD": [0.145, 22, 0, 0, 0],
  "AVAX-USD": [13.8, 5.9, 0, 0, 0], "LINK-USD": [13.6, 9.5, 0, 0, 0], "DOT-USD": [2.15, 3.5, 0, 0, 0],
  "LTC-USD": [83, 6.4, 0, 0, 0], "BCH-USD": [570, 11.4, 0, 0, 0], "UNI-USD": [5.9, 3.7, 0, 0, 0],
  EURUSD: [1.165, 0, 0, 0, 0], GBPUSD: [1.334, 0, 0, 0, 0], AUDUSD: [0.662, 0, 0, 0, 0],
  USDJPY: [155.6, 0, 0, 0, 0], USDCHF: [0.801, 0, 0, 0, 0], USDCAD: [1.392, 0, 0, 0, 0],
  USDSEK: [9.38, 0, 0, 0, 0], USDCNY: [7.06, 0, 0, 0, 0], USDINR: [89.9, 0, 0, 0, 0],
  EURGBP: [0.873, 0, 0, 0, 0], EURCHF: [0.933, 0, 0, 0, 0], EURJPY: [181.3, 0, 0, 0, 0],
};

/** Typical [P/E, dividend yield %, beta, net margin %] by sector, for names not listed above. */
const SECTOR_SHAPE: Record<string, [number, number, number, number]> = {
  "Information Technology": [32, 0.7, 1.3, 20], "Communication Services": [20, 1.4, 1.0, 14],
  "Consumer Discretionary": [21, 1.4, 1.25, 9], "Consumer Staples": [20, 3.0, 0.5, 9],
  Energy: [13, 3.4, 0.85, 12], Financials: [15, 2.2, 1.1, 22], "Health Care": [23, 1.4, 0.7, 12],
  Industrials: [24, 1.3, 1.1, 12], Materials: [20, 2.2, 1.0, 10], "Real Estate": [33, 3.9, 0.95, 24],
  Utilities: [19, 3.3, 0.5, 14],
};

export interface Anchor {
  price: number;
  marketCap: number | null;
  eps: number | null;
  dividend: number;
  beta: number;
  netMargin: number | null;
  revenueGrowth: number | null;
}

export function anchorFor(ref: Pick<Ref, "symbol" | "assetClass" | "sector">): Anchor {
  const seed = hash(`anchor:${ref.symbol}`);
  const u = (i: number) => uniform(seed, i);
  const [secPe, secYield, secBeta, secMargin] = SECTOR_SHAPE[ref.sector ?? ""] ?? [20, 1.5, 1, 12];
  const known = KNOWN[ref.symbol];

  const price = known ? known[0] : Math.round(30 * Math.exp(u(1) * 2.6) * 100) / 100;
  const capBn = known ? known[1] : 9 * Math.exp(u(2) * u(2) * 2.6);
  // About one company in fourteen is loss-making.
  const losing = known ? known[2] === 0 : u(3) < 0.07;
  const pe = known ? known[2] : secPe * (0.55 + u(4) * 1.1);
  const dividend = known ? known[3] : u(5) < 0.22 ? 0 : secYield * (0.4 + u(6) * 1.3);
  const beta = known ? known[4] : secBeta * (0.7 + u(7) * 0.6);
  const company = ref.assetClass === "STOCK";

  return {
    price,
    marketCap: capBn > 0 ? capBn * 1e9 : null,
    eps: company ? (losing ? -price * (0.01 + u(8) * 0.05) : price / pe) : null,
    dividend,
    beta,
    netMargin: company ? (losing ? -(2 + u(9) * 14) : secMargin * (0.5 + u(9) * 1.2)) : null,
    revenueGrowth: company ? -6 + u(10) * 26 + (pe > 60 ? 14 : 0) : null,
  };
}
