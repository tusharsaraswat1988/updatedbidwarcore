import { Router } from "express";
import { and, asc, count, desc, eq, ilike, or } from "drizzle-orm";
import { z } from "zod";
import { db, webChatMessagesTable, webChatSessionsTable } from "@workspace/db";
import { requireAdmin } from "../middleware/require-admin.js";
import { pushWebChatSummaryToAdmin } from "../lib/communication/web-chat-summary-service.js";

const router = Router();

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(["all", "active", "handed_off", "contacted", "resolved"]).default("all"),
  temperature: z.enum(["all", "explorer", "warm", "hot"]).default("all"),
  search: z.string().trim().max(120).optional(),
});

const patchLeadSchema = z.object({
  status: z.enum(["active", "handed_off", "contacted", "resolved"]).optional(),
  adminNotes: z.string().trim().max(2000).nullable().optional(),
});

router.get("/auth/admin/web-chat/leads", requireAdmin, async (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid query parameters" });
    return;
  }

  const { page, limit, status, temperature, search } = parsed.data;
  const offset = (page - 1) * limit;
  const conditions = [];

  if (status !== "all") {
    conditions.push(eq(webChatSessionsTable.status, status));
  }
  if (temperature !== "all") {
    conditions.push(eq(webChatSessionsTable.leadTemperature, temperature));
  }
  if (search) {
    const pattern = `%${search}%`;
    conditions.push(
      or(
        ilike(webChatSessionsTable.visitorName, pattern),
        ilike(webChatSessionsTable.visitorCity, pattern),
        ilike(webChatSessionsTable.visitorPhone, pattern),
        ilike(webChatSessionsTable.summaryText, pattern),
      ),
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [totalRow] = await db
    .select({ count: count() })
    .from(webChatSessionsTable)
    .where(whereClause);

  const items = await db
    .select()
    .from(webChatSessionsTable)
    .where(whereClause)
    .orderBy(desc(webChatSessionsTable.lastActivityAt))
    .limit(limit)
    .offset(offset);

  res.json({
    items,
    total: totalRow?.count ?? 0,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil((totalRow?.count ?? 0) / limit)),
  });
});

router.get("/auth/admin/web-chat/leads/:id", requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid lead ID" });
    return;
  }

  const [lead] = await db
    .select()
    .from(webChatSessionsTable)
    .where(eq(webChatSessionsTable.id, id))
    .limit(1);

  if (!lead) {
    res.status(404).json({ error: "Lead conversation not found" });
    return;
  }

  const messages = await db
    .select()
    .from(webChatMessagesTable)
    .where(eq(webChatMessagesTable.sessionId, lead.id))
    .orderBy(asc(webChatMessagesTable.id));

  res.json({ lead, messages });
});

router.patch("/auth/admin/web-chat/leads/:id", requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid lead ID" });
    return;
  }

  const parsed = patchLeadSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid update payload" });
    return;
  }

  const [updated] = await db
    .update(webChatSessionsTable)
    .set({
      ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
      ...(parsed.data.adminNotes !== undefined ? { adminNotes: parsed.data.adminNotes } : {}),
      updatedAt: new Date(),
    })
    .where(eq(webChatSessionsTable.id, id))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Lead conversation not found" });
    return;
  }

  res.json({ lead: updated });
});

router.post("/auth/admin/web-chat/leads/:id/resend-whatsapp", requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid lead ID" });
    return;
  }

  const result = await pushWebChatSummaryToAdmin(id, {
    force: true,
    triggerReason: "manual",
  });

  const [lead] = await db
    .select()
    .from(webChatSessionsTable)
    .where(eq(webChatSessionsTable.id, id))
    .limit(1);

  if (!lead) {
    res.status(404).json({ error: "Lead conversation not found" });
    return;
  }

  res.json({ lead, ...result });
});

export default router;
