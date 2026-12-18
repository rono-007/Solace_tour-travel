import Database from "better-sqlite3";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { deflateSync } from "node:zlib";
import type { AppBindings } from "../../src/types/env";
import { signHs256Jwt } from "../../src/utils/crypto";

export const TEST_JWT_SECRET =
  "test-only-hs256-admin-signing-secret-with-more-than-32-chars";

export const TEST_USERS = {
  superAdmin: {
    id: "99999999-9999-4999-8999-999999999900",
    email: "owner@solace.test",
    name: "Test Super Admin",
    roleId: "11111111-1111-4111-8111-111111111100",
  },
  admin: {
    id: "99999999-9999-4999-8999-999999999901",
    email: "admin@solace.test",
    name: "Test Admin",
    roleId: "11111111-1111-4111-8111-111111111101",
  },
  editor: {
    id: "99999999-9999-4999-8999-999999999902",
    email: "editor@solace.test",
    name: "Test Editor",
    roleId: "11111111-1111-4111-8111-111111111102",
  },
  agent: {
    id: "99999999-9999-4999-8999-999999999903",
    email: "agent@solace.test",
    name: "Test Enquiry Agent",
    roleId: "11111111-1111-4111-8111-111111111103",
  },
  contentEditor: {
    id: "99999999-9999-4999-8999-999999999904",
    email: "content@solace.test",
    name: "Test Content Editor",
    roleId: "11111111-1111-4111-8111-111111111104",
  },
  enquiryManager: {
    id: "99999999-9999-4999-8999-999999999905",
    email: "manager@solace.test",
    name: "Test Enquiry Manager",
    roleId: "11111111-1111-4111-8111-111111111105",
  },
  viewer: {
    id: "99999999-9999-4999-8999-999999999906",
    email: "viewer@solace.test",
    name: "Test Viewer",
    roleId: "11111111-1111-4111-8111-111111111106",
  },
} as const;

function sanitizeParams(values: unknown[]): unknown[] {
  return values.map((val) => {
    if (val === undefined) return null;
    if (typeof val === "boolean") return val ? 1 : 0;
    return val;
  });
}

function makeMeta(changes = 0, lastRowId = 0) {
  return {
    duration: 0,
    size_after: 0,
    rows_read: 0,
    rows_written: changes,
    last_row_id: lastRowId,
    changed_db: changes > 0,
    changes,
  };
}

class SqliteD1PreparedStatement {
  private boundParams: unknown[] = [];

  constructor(
    private readonly sqlite: Database.Database,
    private readonly sql: string,
  ) {}

  bind(...values: unknown[]): SqliteD1PreparedStatement {
    const next = new SqliteD1PreparedStatement(this.sqlite, this.sql);
    next.boundParams = sanitizeParams(values);
    return next;
  }

  private execInternal() {
    const stmt = this.sqlite.prepare(this.sql);
    if (stmt.reader) {
      const results = stmt.all(...this.boundParams) as Record<string, unknown>[];
      return {
        results,
        success: true,
        meta: makeMeta(0, 0),
      };
    }
    const info = stmt.run(...this.boundParams);
    return {
      results: [] as Record<string, unknown>[],
      success: true,
      meta: makeMeta(info.changes, Number(info.lastInsertRowid)),
    };
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const stmt = this.sqlite.prepare(this.sql);
    if (!stmt.reader) {
      stmt.run(...this.boundParams);
      return null;
    }
    const row = stmt.get(...this.boundParams) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    if (colName !== undefined) {
      return (row[colName] as T) ?? null;
    }
    return row as T;
  }

  async all<T = Record<string, unknown>>() {
    const res = this.execInternal();
    return res as unknown as D1Result<T>;
  }

  async run<T = Record<string, unknown>>() {
    const res = this.execInternal();
    return res as unknown as D1Result<T>;
  }

  async raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[]> {
    const stmt = this.sqlite.prepare(this.sql);
    if (!stmt.reader) {
      stmt.run(...this.boundParams);
      return [];
    }
    const rows = stmt.raw(true).all(...this.boundParams) as unknown[][];
    if (options?.columnNames) {
      const cols = stmt.columns().map((col) => col.name);
      return [cols, ...rows] as T[];
    }
    return rows as T[];
  }

  executeSync() {
    return this.execInternal();
  }
}

export function createSqliteD1Database(): {
  db: D1Database;
  sqlite: Database.Database;
} {
  const sqlite = new Database(":memory:");
  sqlite.pragma("foreign_keys = ON");

  const migrationsDir = resolve(process.cwd(), "migrations");
  const migrationFiles = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of migrationFiles) {
    const sqlText = readFileSync(resolve(migrationsDir, file), "utf8").replace(
      /--> statement-breakpoint/g,
      "",
    );
    sqlite.exec(sqlText);
  }

  const seedSql = readFileSync(
    resolve(process.cwd(), "seeds/0001_seed.sql"),
    "utf8",
  );
  sqlite.exec(seedSql);

  const insertUser = sqlite.prepare(
    `INSERT INTO users (id, email, name, role_id, is_active) VALUES (?, ?, ?, ?, 1)`,
  );
  for (const user of Object.values(TEST_USERS)) {
    insertUser.run(user.id, user.email, user.name, user.roleId);
  }

  const d1 = {
    prepare(query: string) {
      return new SqliteD1PreparedStatement(sqlite, query);
    },
    async batch(statements: SqliteD1PreparedStatement[]) {
      const tx = sqlite.transaction((stmts: SqliteD1PreparedStatement[]) => {
        return stmts.map((s) => s.executeSync());
      });
      return tx(statements);
    },
    async exec(query: string) {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    },
    async dump() {
      return new ArrayBuffer(0);
    },
    withSession() {
      return this;
    },
  };

  return { db: d1 as unknown as D1Database, sqlite };
}

export function createTestBindings(
  overrides: Partial<AppBindings> = {},
): { bindings: AppBindings; sqlite: Database.Database } {
  const { db, sqlite } = createSqliteD1Database();
  const bindings: AppBindings = {
    DB: db,
    ENVIRONMENT: "development",
    ALLOWED_ORIGINS: "http://localhost:3000,http://127.0.0.1:3000",
    WHATSAPP_NUMBER: "919876543210",
    RESEND_API_KEY: "re_test_dummy_key_only",
    EMAIL_FROM: "Solace <noreply@solacetours.example>",
    EMAIL_TO: "planner@solacetours.example",
    ADMIN_JWT_SECRET: TEST_JWT_SECRET,
    AWS_ENDPOINT_URL_S3: "https://storage.example.invalid",
    AWS_ACCESS_KEY_ID: "test_access_key",
    AWS_SECRET_ACCESS_KEY: "test_secret_key",
    AWS_REGION: "ap-southeast-1",
    S3_BUCKET: "uploads",
    SITE_URL: "https://solacetours.example",
    MEDIA_ORIGIN: "https://solacetours.example",
    ...overrides,
  };
  return { bindings, sqlite };
}

export async function issueStaffToken(
  role: keyof typeof TEST_USERS,
): Promise<string> {
  const user = TEST_USERS[role];
  return signHs256Jwt({ sub: user.id, email: user.email }, TEST_JWT_SECRET, 900);
}

export async function createAccessKeySigner(kid = "cf-access-key-1") {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const publicJwk = await exportJWK(publicKey);
  const jwk = {
    ...publicJwk,
    kid,
    alg: "RS256",
    use: "sig",
  };

  async function signAccessJwt(options: {
    email: string;
    sub: string;
    issuer: string;
    audience: string;
    expiresInSeconds?: number;
    issuedAtSeconds?: number;
    kidOverride?: string;
  }): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    const iat = options.issuedAtSeconds ?? now;
    const exp = now + (options.expiresInSeconds ?? 600);
    return new SignJWT({ email: options.email })
      .setProtectedHeader({
        alg: "RS256",
        kid: options.kidOverride ?? kid,
      })
      .setIssuer(options.issuer)
      .setAudience(options.audience)
      .setSubject(options.sub)
      .setIssuedAt(iat)
      .setExpirationTime(exp)
      .sign(privateKey);
  }

  return { jwk, signAccessJwt };
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c ^= bytes[i]!;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function makeSyntheticPng(width = 16, height = 16): Uint8Array {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const rowSize = 1 + width * 4;
  const raw = Buffer.alloc(rowSize * height, 128);
  for (let y = 0; y < height; y += 1) raw[y * rowSize] = 0;
  const idat = deflateSync(raw);
  return new Uint8Array(
    Buffer.concat([
      sig,
      pngChunk("IHDR", ihdr),
      pngChunk("IDAT", idat),
      pngChunk("IEND", Buffer.alloc(0)),
    ]),
  );
}
