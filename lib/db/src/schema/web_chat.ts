import {
  pgTable,
  serial,
  text,
  integer,
  timestamp,
  jsonb,
  index,
} from "drizzle-orm/pg-core";

/** Public "Talk to us !" live chat sessions (persisted for Admin transcript viewer & WhatsApp push). */
export const webChatSessionsTable = pgTable(
  "web_chat_sessions",
  {
    id: serial("id").primaryKey(),
    sessionToken: text("session_token").notNull().unique(),
    visitorName: text("visitor_name"),
    visitorCity: text("visitor_city"),
    visitorPhone: text("visitor_phone"),
    language: text("language").notNull().default("hinglish"), // "english" | "hinglish" | "hindi" | "bengali" | "nepali"
    exploredTopics: jsonb("explored_topics").$type<string[]>().notNull().default([]),
    leadTemperature: text("lead_temperature").notNull().default("explorer"), // "explorer" | "warm" | "hot"
    status: text("status").notNull().default("active"), // "active" | "handed_off" | "contacted" | "resolved"
    summaryText: text("summary_text"),
    adminNotes: text("admin_notes"),
    whatsappPushedAt: timestamp("whatsapp_pushed_at", { withTimezone: true }),
    whatsappPushStatus: text("whatsapp_push_status").notNull().default("pending"), // "pending" | "sent" | "failed" | "skipped"
    whatsappPushError: text("whatsapp_push_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ix_web_chat_sessions_status").on(t.status),
    index("ix_web_chat_sessions_temperature").on(t.leadTemperature),
    index("ix_web_chat_sessions_last_activity").on(t.lastActivityAt),
    index("ix_web_chat_sessions_created_at").on(t.createdAt),
  ],
);

/** Individual messages within a web chat session. */
export const webChatMessagesTable = pgTable(
  "web_chat_messages",
  {
    id: serial("id").primaryKey(),
    sessionId: integer("session_id")
      .notNull()
      .references(() => webChatSessionsTable.id, { onDelete: "cascade" }),
    sender: text("sender").notNull(), // "user" | "bot" | "system"
    messageType: text("message_type").notNull().default("text"), // "text" | "chip_selection" | "card"
    content: text("content").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ix_web_chat_messages_session_id").on(t.sessionId, t.id),
  ],
);

export type WebChatSession = typeof webChatSessionsTable.$inferSelect;
export type InsertWebChatSession = typeof webChatSessionsTable.$inferInsert;
export type WebChatMessage = typeof webChatMessagesTable.$inferSelect;
export type InsertWebChatMessage = typeof webChatMessagesTable.$inferInsert;
