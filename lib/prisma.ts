import { PrismaClient } from "@prisma/client";
import { assertDatabaseAccess } from "./database-access.cjs";

assertDatabaseAccess(process.env);

const CLOUD_RUN_DEFAULT_CONNECTION_LIMIT = "5";
const CLOUD_RUN_DEFAULT_POOL_TIMEOUT = "30";

export function resolveRuntimeDatabaseUrl(
  rawUrl: string | undefined,
  env: NodeJS.ProcessEnv = process.env
): string | undefined {
  if (!rawUrl) return rawUrl;
  const isCloudRunOrProd = Boolean(env.K_SERVICE) || env.NODE_ENV === "production";
  if (!isCloudRunOrProd) return rawUrl;

  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has("connection_limit")) {
      parsed.searchParams.set("connection_limit", CLOUD_RUN_DEFAULT_CONNECTION_LIMIT);
    }
    if (!parsed.searchParams.has("pool_timeout")) {
      parsed.searchParams.set("pool_timeout", CLOUD_RUN_DEFAULT_POOL_TIMEOUT);
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const datasourceUrl = resolveRuntimeDatabaseUrl(process.env.DATABASE_URL);

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient(datasourceUrl ? { datasourceUrl } : undefined);

globalForPrisma.prisma = prisma;
