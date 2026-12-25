#!/usr/bin/env node
/**
 * One command from a fresh clone to a running desk: writes .env, finds or starts
 * Postgres, creates the tables and fills them. Safe to run again.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { connect } from "node:net";

const say = (s) => console.log(`\n${s}`);
const stop = (s) => {
  console.error(`\n${s}\n`);
  process.exit(1);
};
const run = (cmd, args) => {
  const { status } = spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
  if (status !== 0) stop(`"${cmd} ${args.join(" ")}" failed. Fix the message above, then run npm run setup again.`);
};

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 20 || (major === 20 && minor < 9)) stop(`Vernier needs Node 20.9 or newer. This is ${process.version}.`);
if (!existsSync("node_modules")) run("npm", ["install"]);

if (existsSync(".env")) {
  say("Using the .env that is already here.");
} else {
  const secret = randomBytes(32).toString("base64url");
  writeFileSync(".env", readFileSync(".env.example", "utf8").replace(/^AUTH_SECRET=.*$/m, `AUTH_SECRET="${secret}"`), { mode: 0o600 });
  say("Wrote .env with a fresh AUTH_SECRET.");
}

const url = process.env.DATABASE_URL ?? /^DATABASE_URL="?([^"\n#]+)"?/m.exec(readFileSync(".env", "utf8"))?.[1]?.trim();
if (!url) stop("DATABASE_URL is missing from .env.");
const { hostname, port } = new URL(url);

const reachable = () =>
  new Promise((done) => {
    const socket = connect({ host: hostname, port: Number(port) || 5432, timeout: 3000 });
    const end = (ok) => {
      socket.destroy();
      done(ok);
    };
    socket.once("connect", () => end(true)).once("error", () => end(false)).once("timeout", () => end(false));
  });

if (!(await reachable())) {
  const ours = ["localhost", "127.0.0.1"].includes(hostname) && port === "5433";
  if (!ours) stop(`Nothing answers at ${hostname}:${port || 5432}. Check DATABASE_URL in .env.`);
  try {
    execFileSync("docker", ["compose", "version"], { stdio: "ignore" });
  } catch {
    stop("Vernier needs a Postgres database. Start Docker, or point DATABASE_URL in .env at any Postgres 14 or newer.");
  }
  say("Starting Postgres in Docker.");
  run("docker", ["compose", "up", "-d", "--wait"]);
}

say("Creating tables.");
run("npx", ["prisma", "migrate", "deploy"]);
run("npx", ["prisma", "generate"]);
say("Loading companies, prices and the demo desk. This takes about half a minute.");
run("npx", ["prisma", "db", "seed"]);
say("Ready. Start it with:  npm run dev\nThen open http://localhost:3000 and choose \"Open the demo desk\".\n");
