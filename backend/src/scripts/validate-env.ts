import { readFileSync } from "node:fs";
import { resolve } from "node:path";

interface WranglerD1Entry {
  binding: string;
  database_name: string;
  database_id: string;
}

interface WranglerEnvBlock {
  name?: string;
  vars?: Record<string, string>;
  d1_databases?: WranglerD1Entry[];
}

interface WranglerConfig extends WranglerEnvBlock {
  env?: Record<string, WranglerEnvBlock>;
}

function stripJsoncComments(input: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    const next = input[i + 1];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < input.length && input[i] !== "\n") i += 1;
      out += "\n";
      continue;
    }
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < input.length && !(input[i] === "*" && input[i + 1] === "/")) {
        i += 1;
      }
      i += 1;
      continue;
    }
    out += ch;
  }
  return out;
}

function assertNoPlaceholderDomains(label: string, vars: Record<string, string> | undefined) {
  if (!vars) return;
  for (const [k, v] of Object.entries(vars)) {
    if (typeof v === "string" && /\.example\b/i.test(v)) {
      throw new Error(`${label} vars.${k} contains placeholder domain (.example).`);
    }
    if (k === "ALLOWED_ORIGINS" && v.includes("*")) {
      throw new Error(`${label} vars.ALLOWED_ORIGINS must never contain wildcard '*'.`);
    }
  }
}

function main() {
  const targetArg = process.argv[2];
  const raw = readFileSync(resolve(process.cwd(), "wrangler.jsonc"), "utf8");
  const config = JSON.parse(stripJsoncComments(raw)) as WranglerConfig;

  const devName = config.name;
  const staging = config.env?.staging;
  const production = config.env?.production;

  if (!devName || !staging?.name || !production?.name) {
    throw new Error("All three environments (development, staging, production) must define distinct Worker names.");
  }

  const names = new Set([devName, staging.name, production.name]);
  if (names.size !== 3) {
    throw new Error("Worker names across development, staging, and production must be unique.");
  }

  const devDb = config.d1_databases?.[0];
  const stagingDb = staging.d1_databases?.[0];
  const prodDb = production.d1_databases?.[0];

  if (!devDb || !stagingDb || !prodDb) {
    throw new Error("All environments must declare a D1 binding.");
  }

  const dbNames = new Set([devDb.database_name, stagingDb.database_name, prodDb.database_name]);
  if (dbNames.size !== 3) {
    throw new Error("D1 database names across environments must be unique.");
  }

  if (
    prodDb.database_id !== "00000000-0000-0000-0000-000000000000" &&
    (devDb.database_id === prodDb.database_id || stagingDb.database_id === prodDb.database_id)
  ) {
    throw new Error("Development or staging D1 binding must never reuse the production database_id.");
  }

  const prefixes = new Set([
    config.vars?.MEDIA_KEY_PREFIX,
    staging.vars?.MEDIA_KEY_PREFIX,
    production.vars?.MEDIA_KEY_PREFIX,
  ]);
  if (prefixes.has(undefined) || prefixes.size !== 3) {
    throw new Error("Each environment must define a unique MEDIA_KEY_PREFIX (dev, staging, prod).");
  }

  assertNoPlaceholderDomains("development", config.vars);
  assertNoPlaceholderDomains("staging", staging.vars);
  assertNoPlaceholderDomains("production", production.vars);

  if (targetArg === "staging" && stagingDb.database_id === "00000000-0000-0000-0000-000000000000") {
    throw new Error("Staging deployment requires replacing placeholder staging D1 database_id.");
  }
  if (targetArg === "production" && prodDb.database_id === "00000000-0000-0000-0000-000000000000") {
    throw new Error("Production deployment requires a provisioned D1 database_id.");
  }

  console.log(
    JSON.stringify({
      ok: true,
      workers: { development: devName, staging: staging.name, production: production.name },
      storagePrefixes: {
        development: config.vars?.MEDIA_KEY_PREFIX,
        staging: staging.vars?.MEDIA_KEY_PREFIX,
        production: production.vars?.MEDIA_KEY_PREFIX,
      },
    }),
  );
}

main();
