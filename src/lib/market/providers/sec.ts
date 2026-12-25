import "server-only";
import { z } from "zod";
import { callProvider } from "../http";
import type { MarketProvider, NewsData } from "../types";

const Submissions = z.object({
  filings: z.object({
    recent: z.object({
      accessionNumber: z.array(z.string()),
      filingDate: z.array(z.string()),
      acceptanceDateTime: z.array(z.string()),
      form: z.array(z.string()),
      primaryDocument: z.array(z.string()),
      items: z.array(z.string()).optional(),
    }),
  }),
});

const FORMS: Record<string, string> = {
  "8-K": "Current report", "10-K": "Annual report", "10-Q": "Quarterly report",
  "20-F": "Annual report", "6-K": "Foreign issuer report", "DEF 14A": "Proxy statement",
  "S-1": "Registration statement", "S-4": "Merger registration", "SC 13D": "Activist stake",
  "SCHEDULE 13D": "Activist stake", "SCHEDULE 13G": "Passive stake", "SC 13G": "Passive stake",
};

/** Listed under a company but normally filed about it, by a shareholder. */
const ABOUT = /^(SC|SCHEDULE) 13[DG]$/;

const ITEMS: Record<string, string> = {
  "1.01": "material agreement", "1.02": "agreement ended", "1.05": "cybersecurity incident",
  "2.01": "acquisition or disposal", "2.02": "results of operations", "2.03": "new financial obligation",
  "2.05": "restructuring costs", "2.06": "impairment", "3.02": "unregistered share sale",
  "4.01": "change of auditor", "5.02": "director or officer change", "5.03": "bylaw change",
  "5.07": "shareholder vote", "7.01": "Regulation FD disclosure", "8.01": "other events",
};

export const sec: MarketProvider = {
  id: "sec",
  label: "SEC EDGAR",
  purpose: "Company filings",
  signupUrl: null,
  envVars: ["SEC_CONTACT"],
  // The SEC allows 10 requests a second; this stays well under it.
  limits: { perMinute: 120, perDay: 10_000 },
  enabled: () => Boolean(process.env.SEC_CONTACT),
  covers: (cap, cls) => cap === "filings" && cls === "STOCK",

  async filings(ref) {
    if (!ref.cik) return [];
    const cik = String(ref.cik).padStart(10, "0");
    const body = Submissions.parse(
      await callProvider(this, `https://data.sec.gov/submissions/CIK${cik}.json`, {
        "user-agent": `VernierTerminal ${process.env.SEC_CONTACT}`,
      }),
    );
    const r = body.filings.recent;
    const out: NewsData[] = [];
    for (let i = 0; i < r.form.length && out.length < 25; i++) {
      const form = r.form[i].replace(/\/A$/, "");
      const kind = FORMS[form];
      if (!kind) continue;
      const topics = (r.items?.[i] ?? "").split(",").map((x) => ITEMS[x.trim()]).filter(Boolean);
      const amended = r.form[i].endsWith("/A") ? " (amended)" : "";
      const about = ABOUT.test(form);
      const folder = r.accessionNumber[i].replaceAll("-", "");
      out.push({
        externalId: `sec:${r.accessionNumber[i]}`,
        headline: `${about ? `${form}${amended} about ${ref.name}` : `${ref.name} files ${form}${amended}`}: ${topics.length ? topics.join(", ") : kind.toLowerCase()}`,
        summary: `${kind} filed with the SEC on ${r.filingDate[i]}${about ? ", normally by the shareholder" : ""}. The link opens the original document.`,
        publisher: "SEC EDGAR",
        url: `https://www.sec.gov/Archives/edgar/data/${ref.cik}/${folder}/${r.primaryDocument[i]}`,
        topic: "filings",
        publishedAt: new Date(r.acceptanceDateTime[i]),
        symbols: [ref.symbol],
      });
    }
    return out;
  },
};
