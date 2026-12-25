import "dotenv/config";
import { db } from "../src/lib/db";
import { runMaintenance } from "../src/lib/services/maintenance";

/** `npm run refresh` once, or `npm run refresh -- 500` to update that many companies' fundamentals. */
const fundamentals = Number(process.argv[2]) || 50;

runMaintenance({ fundamentals })
  .then((r) => console.log("Refreshed.", r))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
