import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildOpenApiDocument } from "../openapi/spec";

const here = dirname(fileURLToPath(import.meta.url));
const outPath = join(here, "../../docs/openapi.json");
mkdirSync(dirname(outPath), { recursive: true });
const doc = buildOpenApiDocument();
writeFileSync(outPath, JSON.stringify(doc, null, 2) + "\n", "utf8");
console.log(`Generated OpenAPI 3.1 specification at ${outPath}`);
