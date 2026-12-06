import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";

/** Resolve repository root cleanly regardless of whether cwd is repo root or `services/`. */
export function resolveRepoRoot(cwd = process.cwd()): string {
  if (existsSync(resolve(cwd, ".env.example")) || existsSync(resolve(cwd, "contracts/src/CommonPool.sol"))) {
    return cwd;
  }
  const parent = resolve(cwd, "..");
  if (existsSync(resolve(parent, ".env.example")) || existsSync(resolve(parent, "contracts/src/CommonPool.sol"))) {
    return parent;
  }
  return cwd;
}

export function resolveEnvPath(customRoot?: string): string {
  return resolve(customRoot ?? resolveRepoRoot(), ".env");
}

export function resolveExampleEnvPath(customRoot?: string): string {
  return resolve(customRoot ?? resolveRepoRoot(), ".env.example");
}

export function isConfiguredEnvValue(v?: string): v is string {
  if (!v) return false;
  const trimmed = v.trim();
  return Boolean(trimmed && !trimmed.includes("xxxxx") && trimmed !== "0x..." && trimmed !== "changeme");
}

/** Parse KEY=VALUE lines without throwing on comments or blank lines. */
export function parseEnvContent(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

export function readEnvMap(envPath = resolveEnvPath()): Record<string, string> {
  if (!existsSync(envPath)) return {};
  return parseEnvContent(readFileSync(envPath, "utf8"));
}

/**
 * Create `.env` from `.env.example` if absent, preserving all existing entries if present.
 * Applies `0600` permissions when supported.
 */
export function ensureEnvFile(opts: { envPath?: string; templatePath?: string; dryRun?: boolean } = {}): {
  envPath: string;
  created: boolean;
  permissionsRestricted: boolean;
} {
  const envPath = opts.envPath ?? resolveEnvPath();
  const templatePath = opts.templatePath ?? resolveExampleEnvPath();
  const existed = existsSync(envPath);

  if (!existed && !opts.dryRun) {
    mkdirSync(dirname(envPath), { recursive: true });
    const initial = existsSync(templatePath) ? readFileSync(templatePath, "utf8") : "";
    const tmp = `${envPath}.${process.pid}.tmp`;
    writeFileSync(tmp, initial, { encoding: "utf8", mode: 0o600 });
    renameSync(tmp, envPath);
    try {
      chmodSync(envPath, 0o600);
    } catch {
      // ignore on platforms without POSIX chmod
    }
  }

  let permissionsRestricted = false;
  if (existsSync(envPath)) {
    try {
      if (!opts.dryRun) chmodSync(envPath, 0o600);
      const mode = statSync(envPath).mode & 0o777;
      permissionsRestricted = (mode & 0o077) === 0;
    } catch {
      permissionsRestricted = false;
    }
  }

  return { envPath, created: !existed && !opts.dryRun, permissionsRestricted };
}

function formatEnvValue(val: string): string {
  if (/[\s#'"`]/.test(val)) {
    return `"${val.replace(/"/g, '\\"')}"`;
  }
  return val;
}

/**
 * Atomically update or append key=value pairs in `.env`, preserving comments and untouched keys.
 * Restricts file mode to `0600`.
 */
export function upsertEnvVars(
  updates: Record<string, string>,
  opts: { envPath?: string; templatePath?: string; overwriteExisting?: boolean } = {},
): string {
  const envPath = opts.envPath ?? resolveEnvPath();
  ensureEnvFile({ envPath, templatePath: opts.templatePath, dryRun: false });

  const raw = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
  const lines = raw ? raw.split(/\r?\n/) : [];
  const remaining = new Map(Object.entries(updates));
  const overwrite = opts.overwriteExisting !== false;

  const updatedLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return line;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) return line;
    const key = line.slice(0, eqIdx).trim();
    if (!remaining.has(key)) return line;
    const nextVal = remaining.get(key)!;
    remaining.delete(key);
    const currentVal = line.slice(eqIdx + 1).trim();
    if (!overwrite && isConfiguredEnvValue(currentVal)) {
      return line;
    }
    return `${key}=${formatEnvValue(nextVal)}`;
  });

  if (remaining.size > 0) {
    if (updatedLines.length > 0 && updatedLines[updatedLines.length - 1] !== "") {
      updatedLines.push("");
    }
    updatedLines.push("# Added by Common 2.0 setup/provisioning");
    for (const [k, v] of remaining.entries()) {
      updatedLines.push(`${k}=${formatEnvValue(v)}`);
    }
  }

  const nextContent = `${updatedLines.join("\n").replace(/\n*$/, "")}\n`;
  const tmp = `${envPath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, nextContent, { encoding: "utf8", mode: 0o600 });
  renameSync(tmp, envPath);
  try {
    chmodSync(envPath, 0o600);
  } catch {
    // ignore
  }

  // Also reflect in current process.env
  for (const [k, v] of Object.entries(updates)) {
    if (overwrite || !isConfiguredEnvValue(process.env[k])) {
      process.env[k] = v;
    }
  }
  return envPath;
}

export function checkGitignoreCoverage(rootDir = resolveRepoRoot()): {
  ok: boolean;
  missingRules: string[];
} {
  const gitignorePath = resolve(rootDir, ".gitignore");
  if (!existsSync(gitignorePath)) {
    return { ok: false, missingRules: [".env", "services/data/"] };
  }
  const lines = readFileSync(gitignorePath, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  const missingRules: string[] = [];
  if (!lines.some((l) => l === ".env" || l === ".env*" || l === "*.env")) {
    missingRules.push(".env");
  }
  if (!lines.some((l) => l === "services/data/" || l === "services/data" || l === "data/")) {
    missingRules.push("services/data/");
  }
  return { ok: missingRules.length === 0, missingRules };
}
