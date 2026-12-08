import { beforeEach, describe, expect, it, vi } from "vitest";
import express, { type Request } from "express";
import request from "supertest";

const mockState = vi.hoisted(() => ({
  sessions: [] as Array<Record<string, any>>,
  messages: [] as Array<Record<string, any>>,
  commLogs: [] as Array<Record<string, any>>,
  adminNotifications: [] as Array<Record<string, any>>,
  nextSessionId: 1,
  nextMessageId: 1,
  settings: {
    adminName: "Ishit",
    adminEmail: "admin@bidwar.in",
    adminMobile: "9876543210",
    emailNotificationsEnabled: false,
    inAppNotificationsEnabled: true,
    liveNotificationsEnabled: true,
    notificationSoundEnabled: false,
    whatsappLeadSummaryEnabled: true,
    updatedAt: null,
  },
}));

vi.mock("@workspace/db", () => {
  const webChatSessionsTable = {
    __table: "web_chat_sessions",
    id: "id",
    sessionToken: "session_token",
    visitorName: "visitor_name",
    visitorCity: "visitor_city",
    visitorPhone: "visitor_phone",
    language: "language",
    exploredTopics: "explored_topics",
    leadTemperature: "lead_temperature",
    status: "status",
    summaryText: "summary_text",
    adminNotes: "admin_notes",
    whatsappPushedAt: "whatsapp_pushed_at",
    whatsappPushStatus: "whatsapp_push_status",
    whatsappPushError: "whatsapp_push_error",
    createdAt: "created_at",
    updatedAt: "updated_at",
    lastActivityAt: "last_activity_at",
  };
  const webChatMessagesTable = {
    __table: "web_chat_messages",
    id: "id",
    sessionId: "session_id",
    sender: "sender",
    messageType: "message_type",
    content: "content",
    metadata: "metadata",
    createdAt: "created_at",
  };
  const commLogsTable = { __table: "comm_logs" };
  const adminNotificationsTable = { __table: "admin_notifications", isRead: "is_read" };
  const adminNotificationSettingsTable = { __table: "admin_notification_settings", id: "id" };
  const brandingSettingsTable = { __table: "branding_settings", brandName: "brand_name" };

  function extractTable(tbl: any): string {
    return tbl?.__table ?? "unknown";
  }

  function makeSelectChain(tableName: string, isCount = false) {
    let rows: any[] = [];
    if (tableName === "web_chat_sessions") rows = [...mockState.sessions];
    else if (tableName === "web_chat_messages") rows = [...mockState.messages];
    else if (tableName === "admin_notification_settings") rows = [mockState.settings];
    else if (tableName === "admin_notifications") rows = [...mockState.adminNotifications];

    const chain: any = {
      where: (cond: any) => {
        if (cond && typeof cond === "object" && cond.__eqCol) {
          rows = rows.filter((r) => {
            if (cond.__eqCol === "session_token") return r.sessionToken === cond.__val;
            if (cond.__eqCol === "id") return r.id === cond.__val;
            if (cond.__eqCol === "session_id") return r.sessionId === cond.__val;
            return true;
          });
        }
        return chain;
      },
      orderBy: () => chain,
      limit: (n: number) => {
        const sliced = rows.slice(0, n);
        return Object.assign(Promise.resolve(isCount ? [{ count: sliced.length }] : sliced), chain);
      },
      offset: (n: number) => {
        const sliced = rows.slice(n);
        return Object.assign(Promise.resolve(isCount ? [{ count: sliced.length }] : sliced), chain);
      },
      then: (resolve: (v: any) => void, reject?: (e: any) => void) =>
        Promise.resolve(isCount ? [{ count: rows.length }] : rows).then(resolve, reject),
    };
    return chain;
  }

  return {
    db: {
      select: (proj?: Record<string, any>) => ({
        from: (tbl: any) => makeSelectChain(extractTable(tbl), Boolean(proj && "count" in proj)),
      }),
      insert: (tbl: any) => ({
        values: (vals: Record<string, any>) => {
          const tableName = extractTable(tbl);
          let created: Record<string, any> = { ...vals };
          if (tableName === "web_chat_sessions") {
            created = {
              id: mockState.nextSessionId++,
              visitorName: null,
              visitorCity: null,
              visitorPhone: null,
              language: "hinglish",
              exploredTopics: [],
              leadTemperature: "explorer",
              status: "active",
              summaryText: null,
              adminNotes: null,
              whatsappPushedAt: null,
              whatsappPushStatus: "pending",
              whatsappPushError: null,
              createdAt: new Date(),
              updatedAt: new Date(),
              lastActivityAt: new Date(),
              ...vals,
            };
            mockState.sessions.push(created);
          } else if (tableName === "web_chat_messages") {
            created = {
              id: mockState.nextMessageId++,
              messageType: "text",
              metadata: null,
              createdAt: new Date(),
              ...vals,
            };
            mockState.messages.push(created);
          } else if (tableName === "comm_logs") {
            mockState.commLogs.push(created);
          } else if (tableName === "admin_notifications") {
            created = { id: mockState.adminNotifications.length + 1, isRead: false, resolutionStatus: "pending", createdAt: new Date(), ...vals };
            mockState.adminNotifications.push(created);
          }
          return {
            returning: async () => [created],
            then: (resolve: (v: any) => void) => Promise.resolve([created]).then(resolve),
          };
        },
      }),
      update: (tbl: any) => ({
        set: (patch: Record<string, any>) => ({
          where: (cond: any) => {
            const tableName = extractTable(tbl);
            const updated: any[] = [];
            if (tableName === "web_chat_sessions") {
              for (const row of mockState.sessions) {
                if (!cond?.__eqCol || (cond.__eqCol === "id" && row.id === cond.__val)) {
                  Object.assign(row, patch);
                  updated.push(row);
                }
              }
            }
            return {
              returning: async () => updated,
              then: (resolve: (v: any) => void) => Promise.resolve(updated).then(resolve),
            };
          },
        }),
      }),
    },
    webChatSessionsTable,
    webChatMessagesTable,
    commLogsTable,
    adminNotificationsTable,
    adminNotificationSettingsTable,
    brandingSettingsTable,
  };
});

vi.mock("drizzle-orm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return {
    ...actual,
    eq: (col: any, val: any) => ({ __eqCol: col, __val: val }),
    and: (...args: any[]) => args.find(Boolean) ?? {},
  };
});

vi.mock("../lib/admin-notifications/settings-service.js", () => ({
  getAdminNotificationSettings: async () => mockState.settings,
  isValidAdminEmail: () => false,
}));

vi.mock("../lib/admin-notifications/triggers.js", () => ({
  notifyAdminWebChatLead: vi.fn(),
}));

import {
  buildActionReply,
  buildWelcomeGreeting,
  detectQuickActionFromText,
} from "../lib/communication/web-chat-content";
import {
  computeLeadTemperature,
  pushWebChatSummaryToAdmin,
} from "../lib/communication/web-chat-summary-service";
import { getWhatsAppProvider, MockWhatsAppProvider } from "../lib/communication/providers";
import webChatRouter from "../routes/web-chat";
import adminWebChatRouter from "../routes/admin-web-chat";

function buildApp(jwtUser?: Record<string, unknown>) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as Request & { log?: any; jwtUser?: unknown }).log = {
      warn: vi.fn(),
      info: vi.fn(),
      error: vi.fn(),
    };
    if (jwtUser) {
      (req as Request & { jwtUser?: unknown }).jwtUser = jwtUser;
    }
    next();
  });
  app.use(webChatRouter);
  app.use(adminWebChatRouter);
  return app;
}

describe("Talk to us ! Web Chat System", () => {
  let mockWa: MockWhatsAppProvider;

  beforeEach(() => {
    process.env.WHATSAPP_PROVIDER = "mock";
    delete process.env.GEMINI_API_KEY;
    mockState.sessions.length = 0;
    mockState.messages.length = 0;
    mockState.commLogs.length = 0;
    mockState.adminNotifications.length = 0;
    mockState.nextSessionId = 1;
    mockState.nextMessageId = 1;
    mockWa = getWhatsAppProvider("mock") as MockWhatsAppProvider;
    mockWa.clearSentMessages();
  });

  it("greets in English, Hinglish, Bengali, and Nepali without requiring Gemini", () => {
    expect(buildWelcomeGreeting("english", "Rahul", "Lucknow")).toContain("Rahul (Lucknow)");
    expect(buildWelcomeGreeting("hinglish", "Rahul", "Lucknow")).toContain("Namaste Rahul (Lucknow)");
    expect(buildWelcomeGreeting("bengali", "Anirban", "Kolkata")).toContain("স্বাগতম Anirban (Kolkata)");
    expect(buildWelcomeGreeting("nepali", "Suman", "Kathmandu")).toContain("स्वागत छ Suman (Kathmandu)");
  });

  it("builds authoritative pricing, section-wise how-to-use, and fan page cards", () => {
    const pricing = buildActionReply("pricing", "hinglish", { name: "Amit" });
    expect(pricing.card?.kind).toBe("pricing");
    expect(pricing.card?.pricingItems?.some((p) => p.label === "Pro" && p.sellingPrice === 4500)).toBe(true);

    const howTo = buildActionReply("how_to_use", "english");
    expect(howTo.card?.links?.some((l) => l.href === "/how-to-use/how-to-run-your-first-auction")).toBe(true);
    expect(howTo.card?.links?.some((l) => l.href === "/how-to-use")).toBe(true);

    const fan = buildActionReply("fan_pages", "english");
    expect(fan.card?.links?.some((l) => l.href === "/upcoming-auctions")).toBe(true);

    expect(detectQuickActionFromText("Pricing kitna hai?")).toBe("pricing");
    expect(detectQuickActionFromText("How to use live LED?")).toBe("how_to_use");
  });

  it("runs complete visitor chat -> profile -> pricing -> handoff -> pushes summary to Admin WhatsApp", async () => {
    const app = buildApp();

    // 1. Start session
    const initRes = await request(app).post("/web-chat/session").send({ language: "hinglish" });
    expect(initRes.status).toBe(201);
    const token = initRes.body.session.sessionToken;
    expect(initRes.body.messages).toHaveLength(1);

    // 2. Save Name & City (no module question!)
    const profRes = await request(app)
      .patch(`/web-chat/session/${token}/profile`)
      .send({ visitorName: "Rahul Sharma", visitorCity: "Lucknow", language: "hinglish" });
    expect(profRes.status).toBe(200);
    expect(profRes.body.session.visitorName).toBe("Rahul Sharma");
    expect(profRes.body.session.visitorCity).toBe("Lucknow");

    // 3. Click Pricing & Discounts
    const msgRes = await request(app)
      .post(`/web-chat/session/${token}/message`)
      .send({ action: "pricing" });
    expect(msgRes.status).toBe(200);
    expect(msgRes.body.botMessage.metadata.card.kind).toBe("pricing");
    expect(msgRes.body.session.exploredTopics).toContain("pricing");

    // 4. Send free-text without GEMINI_API_KEY (₹0 deterministic fallback)
    const freeRes = await request(app)
      .post(`/web-chat/session/${token}/message`)
      .send({ text: "Do we need any mobile app?" });
    expect(freeRes.status).toBe(200);
    expect(freeRes.body.botMessage.metadata.aiUsed).toBe(false);

    // 5. Handoff to BidWar Team with phone number -> pushes summary to Admin WhatsApp
    const handoffRes = await request(app)
      .post(`/web-chat/session/${token}/handoff`)
      .send({ visitorPhone: "9811223344", note: "8 teams cricket next Sunday" });
    expect(handoffRes.status).toBe(200);
    expect(handoffRes.body.session.status).toBe("handed_off");
    expect(handoffRes.body.session.leadTemperature).toBe("hot");
    expect(handoffRes.body.whatsappStatus).toBe("sent");

    const sent = mockWa.getSentMessages();
    expect(sent.length).toBe(1);
    expect(sent[0].to).toBe("919876543210");
    expect(sent[0].textBody).toContain("Rahul Sharma");
    expect(sent[0].textBody).toContain("Lucknow");
    expect(sent[0].textBody).toContain("9811223344");
    expect(sent[0].textBody).toContain("Pricing & Discounts");
    expect(mockState.commLogs).toHaveLength(1);
  });

  it("enforces idempotency on Admin WhatsApp push unless forced", async () => {
    mockState.sessions.push({
      id: 99,
      sessionToken: "tok_99",
      visitorName: "Vikas",
      visitorCity: "Varanasi",
      visitorPhone: "9988776655",
      language: "english",
      exploredTopics: ["setup"],
      leadTemperature: "hot",
      status: "handed_off",
      whatsappPushedAt: null,
      whatsappPushStatus: "pending",
    });

    await pushWebChatSummaryToAdmin(99, { triggerReason: "handoff" });
    await pushWebChatSummaryToAdmin(99, { triggerReason: "idle" });
    expect(mockWa.getSentMessages()).toHaveLength(1);

    await pushWebChatSummaryToAdmin(99, { force: true, triggerReason: "manual" });
    expect(mockWa.getSentMessages()).toHaveLength(2);
    expect(computeLeadTemperature({ visitorName: "A", visitorCity: "B", exploredTopics: ["pricing"] })).toBe("warm");
  });

  it("protects Admin transcript endpoints and returns full conversation for Admin", async () => {
    const unauthApp = buildApp();
    const unauthRes = await request(unauthApp).get("/auth/admin/web-chat/leads");
    expect(unauthRes.status).toBe(401);

    const publicApp = buildApp();
    const init = await request(publicApp).post("/web-chat/session").send({ language: "english" });
    const sessionId = init.body.session.id;

    const adminApp = buildApp({ isAdmin: true, adminLevel: "master" });
    const listRes = await request(adminApp).get("/auth/admin/web-chat/leads");
    expect(listRes.status).toBe(200);
    expect(listRes.body.items).toHaveLength(1);

    const detailRes = await request(adminApp).get(`/auth/admin/web-chat/leads/${sessionId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.lead.id).toBe(sessionId);
    expect(detailRes.body.messages.length).toBeGreaterThanOrEqual(1);
  });
});
