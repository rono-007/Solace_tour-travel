import { hashPassword } from "../utils/crypto";

async function main() {
  const password = process.argv[2];
  if (!password || password.length < 12) {
    console.error(
      "Usage: npx tsx src/scripts/hash-password.ts '<password-at-least-12-chars>'",
    );
    process.exit(1);
  }
  const hash = await hashPassword(password);
  console.log(hash);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
