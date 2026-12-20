import { execFileSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CMS_SEED_DOCUMENTS } from "../modules/cms/defaults";
import {
  cmsSeoSchema,
  extractMediaReferencesFromJson,
  validateContentByKind,
} from "../modules/cms/schemas";

function escapeSqlString(value: string): string {
  return value.replace(/'/g, "''");
}

function buildImportSql(): string {
  const statements: string[] = [];

  for (const seed of CMS_SEED_DOCUMENTS) {
    // Validate every seeded document against current strict Zod CMS schemas before SQL emission
    const validatedContent = validateContentByKind(seed.kind, seed.content);
    const validatedSeo = cmsSeoSchema.parse(seed.seo ?? {});
    const contentJson = JSON.stringify(validatedContent);
    const seoJson = JSON.stringify(validatedSeo);

    statements.push(
      `INSERT OR IGNORE INTO cms_documents (
        id, kind, key, slug, title, status, draft_revision_id, published_revision_id, published_at, version, created_at, updated_at
      ) VALUES (
        '${escapeSqlString(seed.id)}',
        '${escapeSqlString(seed.kind)}',
        '${escapeSqlString(seed.key)}',
        '${escapeSqlString(seed.slug)}',
        '${escapeSqlString(seed.title)}',
        'published',
        NULL,
        NULL,
        unixepoch(),
        1,
        unixepoch(),
        unixepoch()
      );`,
    );

    statements.push(
      `INSERT OR IGNORE INTO cms_revisions (
        id, document_id, revision_number, schema_version, title, slug, create_redirect_on_slug_change, content_json, seo_json, summary, created_by, created_at
      ) VALUES (
        '${escapeSqlString(seed.revisionId)}',
        '${escapeSqlString(seed.id)}',
        1,
        1,
        '${escapeSqlString(seed.title)}',
        '${escapeSqlString(seed.slug)}',
        0,
        '${escapeSqlString(contentJson)}',
        '${escapeSqlString(seoJson)}',
        'Initial baseline website content import',
        NULL,
        unixepoch()
      );`,
    );

    statements.push(
      `UPDATE cms_documents
       SET draft_revision_id = COALESCE(draft_revision_id, '${escapeSqlString(seed.revisionId)}'),
           published_revision_id = COALESCE(published_revision_id, '${escapeSqlString(seed.revisionId)}'),
           published_at = COALESCE(published_at, unixepoch()),
           updated_at = COALESCE(updated_at, unixepoch())
       WHERE id = '${escapeSqlString(seed.id)}'
         AND (draft_revision_id IS NULL OR published_revision_id IS NULL);`,
    );

    const mediaRefs = [
      ...extractMediaReferencesFromJson(validatedContent, "content"),
      ...extractMediaReferencesFromJson(validatedSeo, "seo"),
    ];
    for (const ref of mediaRefs) {
      for (const sourceType of ["document_draft", "document_published"]) {
        statements.push(
          `INSERT OR IGNORE INTO cms_media_references (
            media_id, source_type, source_id, field_path, created_at
          ) VALUES (
            '${escapeSqlString(ref.mediaId)}',
            '${sourceType}',
            '${escapeSqlString(seed.id)}',
            '${escapeSqlString(ref.fieldPath)}',
            unixepoch()
          );`,
        );
      }
    }
  }

  return statements.join("\n\n") + "\n";
}

async function main() {
  const args = process.argv.slice(2);
  const isProd = args.includes("--production");
  const isStaging = args.includes("--staging");
  const dryRun = args.includes("--dry-run");

  const sql = buildImportSql();

  if (dryRun) {
    console.log(
      `Validated ${CMS_SEED_DOCUMENTS.length} CMS seed documents (${sql.length} bytes SQL). Dry run complete.`,
    );
    return;
  }

  const tmpFile = join(tmpdir(), `solace-cms-import-${Date.now()}.sql`);
  writeFileSync(tmpFile, sql, "utf8");

  try {
    const wranglerBin = resolve(
      process.cwd(),
      "node_modules/wrangler/bin/wrangler.js",
    );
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
      `CMS baseline seed imported idempotently (${CMS_SEED_DOCUMENTS.length} documents, target: ${isProd ? "production" : isStaging ? "staging" : "local"}).`,
    );
  } finally {
    rmSync(tmpFile, { force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
