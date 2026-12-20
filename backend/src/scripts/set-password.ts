import { execFileSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { hashPassword } from "../utils/crypto";

function escapeSqlString(value: string): string {
  return value.replace(/'/g, "''");
}

async function main() {
  const args = process.argv.slice(2);
  const isProd = args.includes("--production");
  const isStaging = args.includes("--staging");
  const positional = args.filter((a) => !a.startsWith("--"));

  const email = positional[0]?.trim().toLowerCase();
  const password = positional[1];

  if (!email || !email.includes("@") || !password || password.length < 12) {
    console.error(
      "Usage: npm run auth:set-password -- <email> <password-min-12-chars> [--staging | --production]",
    );
    process.exit(1);
  }

  const hash = await hashPassword(password);
  const sql = `UPDATE users SET password_hash = '${escapeSqlString(hash)}', password_updated_at = unixepoch(), updated_at = unixepoch() WHERE email = '${escapeSqlString(email)}' AND deleted_at IS NULL;\n`;

  const tmpFile = join(tmpdir(), `solace-set-pw-${Date.now()}.sql`);
  writeFileSync(tmpFile, sql, "utf8");

  try {
    const wranglerBin = resolve(process.cwd(), "node_modules/wrangler/bin/wrangler.js");
    const wranglerArgs = [wranglerBin, "d1", "execute"];
    if (isProd) {
      wranglerArgs.push("solace-db", "--remote", "--env", "production");
    } else if (isStaging) {
      wranglerArgs.push("solace-db-staging", "--remote", "--env", "staging");
    } else {
      wranglerArgs.push("solace-db-dev", "--local");
    }
    wranglerArgs.push(`--file=${tmpFile}`);

    execFileSync(process.execPath, wranglerArgs, {
      stdio: "inherit",
    });

    console.log(
      `Password updated successfully for ${email} (${isProd ? "production" : isStaging ? "staging" : "local"}).`,
    );
  } finally {
    rmSync(tmpFile, { force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
