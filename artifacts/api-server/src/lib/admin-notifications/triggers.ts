import type { Organizer, Tournament } from "@workspace/db";
import { sendAdminNotificationAsync } from "./notification-service.js";

export function notifyAdminOrganiserRegistered(organizer: Organizer): void {
  sendAdminNotificationAsync("NEW_ORGANISER_REGISTERED", {
    organizerId: organizer.id,
    name: organizer.name,
    email: organizer.email,
    mobile: organizer.mobile,
    company: null,
    registeredAt: organizer.createdAt?.toISOString() ?? new Date().toISOString(),
  });
}

export function notifyAdminTournamentCreated(tournament: Tournament): void {
  sendAdminNotificationAsync("NEW_TOURNAMENT_CREATED", {
    tournamentId: tournament.id,
    tournamentName: tournament.name,
    sport: tournament.sport,
    organizerName: tournament.organizerName,
    organizerId: tournament.organizerId,
    city: tournament.city ?? null,
    createdAt: tournament.createdAt?.toISOString() ?? new Date().toISOString(),
  });
}

export function notifyAdminContactFormSubmission(
  params: {
    inquiryId: number;
    referenceId: string;
    name: string;
    email: string;
    mobile: string | null;
    subject: string;
    message: string;
    inquiryType: string;
    submittedAt: string;
  },
  options?: { skipEmail?: boolean },
): void {
  sendAdminNotificationAsync("CONTACT_FORM_SUBMISSION", params, options);
}

export function notifyAdminLicenseRequested(params: {
  requestId: number;
  tournamentId: number;
  tournamentName: string;
  sport: string;
  organizerId: number;
  organizerName: string;
  organizerMobile: string;
  requestedModules: "auction" | "scoring" | "both";
  notes?: string | null;
  requestedAt?: string;
}): void {
  sendAdminNotificationAsync("LICENSE_REQUESTED", {
    ...params,
    requestedAt: params.requestedAt ?? new Date().toISOString(),
  });
}

export function notifyAdminWebChatLead(
  params: {
    sessionId: number;
    visitorName: string | null;
    visitorCity: string | null;
    visitorPhone: string | null;
    language: string;
    leadTemperature: string;
    exploredTopics: string[];
    summary: string;
    submittedAt?: string;
  },
  options?: { skipEmail?: boolean },
): void {
  sendAdminNotificationAsync(
    "WEB_CHAT_LEAD",
    {
      ...params,
      submittedAt: params.submittedAt ?? new Date().toISOString(),
    },
    options,
  );
}

