import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { getDb } from "../lib/db.ts";
import { tenants, users } from "../lib/schema.ts";
import { hashPassword } from "../lib/portal-auth.ts";

for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line.trim());
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const password = process.env.ADMIN_PASSWORD?.trim() || "190905";
const db = getDb();
if (!db) {
  console.error("DATABASE_URL is not set. Add it to .env.local first.");
  process.exit(1);
}

async function seedTenant(slug: string, name: string, email: string, role: string) {
  let [tenant] = await db!.select().from(tenants).where(eq(tenants.slug, slug)).limit(1);
  if (!tenant) {
    [tenant] = await db!.insert(tenants).values({ slug, name }).returning();
  }
  const existing = await db!.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing.length === 0) {
    await db!.insert(users).values({
      tenantId: tenant.id,
      email,
      name: role === "platform_admin" ? "Platform Owner" : "Demo Broker",
      passwordHash: hashPassword(password),
      role,
    });
    console.log(`created ${role}: ${email}`);
  } else {
    console.log(`exists: ${email}`);
  }
  return tenant;
}

await seedTenant("ipo-studio-platform", "IPO Studio Platform", "admin@ipo-studio.local", "platform_admin");
await seedTenant("demo-broker", "Demo Broking House", "broker@demo.local", "broker");
console.log("Seed complete. Password:", password);
process.exit(0);
