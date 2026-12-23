import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export type OfferDocument = {
  exchange: "NSE" | "BSE";
  type: "DRHP" | "RHP" | "Prospectus" | "Advertisement" | "Abridged Prospectus" | "Allotment";
  label: string;
  url: string;
};

/** Shared IPO catalogue (existing table, kept compatible with the previous Drizzle history). */
export const ipos = pgTable(
  "ipos",
  {
    id: serial("id").primaryKey(),
    source: text("source").notNull().default("manual"),
    externalId: text("external_id"),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    board: text("board").notNull().default("MAINBOARD"),
    status: text("status").notNull().default("upcoming"),
    minPrice: integer("min_price"),
    maxPrice: integer("max_price"),
    lotSize: integer("lot_size"),
    gmp: integer("gmp"),
    issueSizeCr: numeric("issue_size_cr"),
    openDate: date("open_date"),
    closeDate: date("close_date"),
    allotmentDate: date("allotment_date"),
    listingDate: date("listing_date"),
    logoUrl: text("logo_url"),
    sourceUrl: text("source_url"),
    published: boolean("published").notNull().default(true),
    locked: boolean("locked").notNull().default(false),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    allotmentUrl: text("allotment_url"),
    offerDocuments: jsonb("offer_documents").$type<OfferDocument[]>().notNull().default([]),
  },
  (t) => [
    uniqueIndex("ipos_source_external_idx").on(t.source, t.externalId),
    uniqueIndex("ipos_slug_idx").on(t.slug),
    index("ipos_published_idx").on(t.published),
  ],
);

/** One broker organisation (tenant). All client/bid data is scoped by tenantId. */
export const tenants = pgTable(
  "tenants",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    plan: text("plan").notNull().default("starter"),
    status: text("status").notNull().default("active"),
    showGmp: boolean("show_gmp").notNull().default(true),
    brandColor: text("brand_color"),
    logoUrl: text("logo_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("tenants_slug_idx").on(t.slug)],
);

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role").notNull().default("broker"), // platform_admin | broker | sub_broker
    active: boolean("active").notNull().default(true),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("users_email_idx").on(t.email),
    index("users_tenant_idx").on(t.tenantId),
  ],
);

/** Tenant-owned client master imported from broker CSV/Excel. */
export const clients = pgTable(
  "clients",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    clientCode: text("client_code").notNull(),
    name: text("name").notNull(),
    pan: text("pan").notNull(),
    dpId: text("dp_id"),
    bankName: text("bank_name"),
    upiId: text("upi_id"),
    phone: text("phone"),
    email: text("email"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("clients_tenant_code_idx").on(t.tenantId, t.clientCode),
    uniqueIndex("clients_tenant_pan_idx").on(t.tenantId, t.pan),
    index("clients_tenant_idx").on(t.tenantId),
  ],
);

export const sourceHealthLogs = pgTable(
  "source_health_logs",
  {
    id: serial("id").primaryKey(),
    source: text("source").notNull(),
    ok: boolean("ok").notNull(),
    count: integer("count").notNull().default(0),
    active: integer("active").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    error: text("error"),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("source_health_checked_idx").on(t.checkedAt)],
);

export const adminSettings = pgTable("admin_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One client's bid in one IPO, always owned by a tenant. */
export const bids = pgTable(
  "bids",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    ipoId: integer("ipo_id")
      .notNull()
      .references(() => ipos.id, { onDelete: "cascade" }),
    category: text("category").notNull().default("Individual"),
    quantity: integer("quantity").notNull(),
    pricePerShare: integer("price_per_share").notNull(),
    cutOff: boolean("cut_off").notNull().default(false),
    amount: integer("amount").notNull(),
    status: text("status").notNull().default("draft"), // draft | submitted | allotted | rejected | cancelled
    upiStatus: text("upi_status").notNull().default("none"), // none | pending | blocked | approved | failed | rejected
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("bids_tenant_client_ipo_idx").on(t.tenantId, t.clientId, t.ipoId),
    index("bids_tenant_ipo_idx").on(t.tenantId, t.ipoId),
  ],
);

/** UPI intent / mandate record for a bid (never stores UPI PIN or client credentials). */
export const upiMandates = pgTable(
  "upi_mandates",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    bidId: integer("bid_id")
      .notNull()
      .references(() => bids.id, { onDelete: "cascade" }),
    upiId: text("upi_id").notNull(),
    amount: integer("amount").notNull(),
    status: text("status").notNull().default("pending"), // pending | blocked | approved | failed | rejected
    upiIntentUrl: text("upi_intent_url").notNull(),
    providerRef: text("provider_ref"),
    reinitCount: integer("reinit_count").notNull().default(0),
    lastReinitAt: timestamp("last_reinit_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("upi_mandates_tenant_bid_idx").on(t.tenantId, t.bidId)],
);

/** Generated ASBA / application form PDFs, stored in DB for MVP (move to R2/S3 at scale). */
export const asbaDocuments = pgTable(
  "asba_documents",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    ipoId: integer("ipo_id")
      .notNull()
      .references(() => ipos.id, { onDelete: "cascade" }),
    bidId: integer("bid_id").references(() => bids.id, { onDelete: "set null" }),
    fileName: text("file_name").notNull(),
    pdfBase64: text("pdf_base64").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("asba_docs_tenant_idx").on(t.tenantId, t.createdAt)],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: serial("id").primaryKey(),
    tenantId: integer("tenant_id").references(() => tenants.id, { onDelete: "set null" }),
    actorEmail: text("actor_email"),
    action: text("action").notNull(),
    detail: jsonb("detail"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_logs_created_idx").on(t.createdAt)],
);
