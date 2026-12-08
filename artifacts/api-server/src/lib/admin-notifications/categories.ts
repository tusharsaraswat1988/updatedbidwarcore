import type { AdminNotificationEventType } from "./types.js";

export const ADMIN_NOTIFICATION_CATEGORIES = [
  "License",
  "Registration",
  "Tournament",
  "Contact",
  "Auction",
  "Payment",
  "Support",
  "Printer",
  "System",
] as const;

export type AdminNotificationCategory = (typeof ADMIN_NOTIFICATION_CATEGORIES)[number];

const EVENT_CATEGORY_MAP: Record<AdminNotificationEventType, AdminNotificationCategory> = {
  LICENSE_REQUESTED: "License",
  NEW_ORGANISER_REGISTERED: "Registration",
  NEW_TOURNAMENT_CREATED: "Tournament",
  CONTACT_FORM_SUBMISSION: "Contact",
  WEB_CHAT_LEAD: "Contact",
  EMAIL_SEND_FAILED: "System",
  MISSING_CONFIGURATION: "System",
  DATABASE_FAILURE: "System",
  NOTIFICATION_SERVICE_FAILURE: "System",
  BACKGROUND_JOB_FAILURE: "System",
};

export function resolveNotificationCategory(
  eventType: AdminNotificationEventType,
): AdminNotificationCategory {
  return EVENT_CATEGORY_MAP[eventType] ?? "System";
}
