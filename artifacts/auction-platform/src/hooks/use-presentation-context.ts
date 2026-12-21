import { useMutation } from "@tanstack/react-query";
import type { AuctionState } from "@workspace/api-client-react";
import { customFetch } from "../../../../lib/api-client-react/src/custom-fetch";
import type {
  BannerVariant,
  GlobalBrandingPayload,
  PresentationContextKind,
  PrizePlate,
  SponsorPresentationMode,
} from "@/lib/presentation-context";

export type SetPresentationContextBody = {
  context?: PresentationContextKind;
  selectedTeamId?: number | null;
  expectedRevision: number;
  /** Null closes the prize plate. Omit the field to leave the current plate alone. */
  prize?: PrizePlate | null;
  /** Null or "ticker" restores the bottom ticker. Omit to leave current mode alone. */
  sponsorMode?: SponsorPresentationMode | null;
  /** When true, fires the isolated 8s Ribbon BIDWAR Branding stinger without changing sponsorMode. */
  triggerRibbonBrand?: boolean;
  /** Selectable banner variant ("default" vs "custom"). Omit to leave untouched. */
  bannerVariant?: BannerVariant | null;
  /** Persistent 4-screen global branding takeover. Null clears; omit to leave untouched. */
  globalBranding?: Omit<GlobalBrandingPayload, "seq"> | GlobalBrandingPayload | null;
};

export async function setPresentationContext(
  tournamentId: number,
  data: SetPresentationContextBody,
): Promise<AuctionState> {
  return customFetch<AuctionState>(
    `/api/tournaments/${tournamentId}/auction/presentation-context`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    },
  );
}

export function useSetPresentationContext() {
  return useMutation({
    mutationKey: ["setPresentationContext"],
    mutationFn: ({
      tournamentId,
      data,
    }: {
      tournamentId: number;
      data: SetPresentationContextBody;
    }) => setPresentationContext(tournamentId, data),
  });
}
