import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mockAuthState = vi.hoisted(() => ({
  organizer: null as { id: number; name: string; email: string } | null,
  isLoggedIn: false,
  isLoading: false,
  tournaments: [] as Array<{ id: number; name: string; sport: string; status: string; licenseStatus: string; city: null; venue: null; auctionDate: null; createdAt: string }>,
}));

const mockNavigate = vi.hoisted(() => vi.fn());
const mockSearch = vi.hoisted(() => ({ value: "" }));

vi.mock("wouter", async (importOriginal) => {
  const actual = await importOriginal<typeof import("wouter")>();
  return {
    ...actual,
    useSearch: () => mockSearch.value,
    useLocation: () => ["/login", mockNavigate],
  };
});

vi.mock("@/hooks/use-auth", () => ({
  useOrganizerAccountAuth: () => mockAuthState,
}));

vi.mock("@/components/layout", () => ({
  FullscreenLayout: ({ children }: { children: React.ReactNode }) =>
    React.createElement("div", { "data-testid": "fullscreen-layout" }, children),
}));

vi.mock("@/pages/organizer-portal", () => ({
  AuthForm: ({ embedded }: { embedded?: boolean }) =>
    React.createElement(
      "div",
      { "data-testid": "auth-form", "data-embedded": String(Boolean(embedded)) },
      "AuthFormMock",
    ),
}));

vi.mock("@/lib/auth", () => ({
  logoutOrganizerAccount: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/navigate-after-organizer-auth", () => ({
  navigateAfterOrganizerAuth: vi.fn(),
}));

import ScoringLoginPage from "@/pages/scoring-login";
import { navigateAfterOrganizerAuth } from "@/lib/navigate-after-organizer-auth";

class MiniNode {
  childNodes: MiniNode[] = [];
  nodeType = 1;
  tagName = "DIV";
  nodeName = "DIV";
  textContentValue: string | null = null;
  attributes: Record<string, string> = {};
  ownerDocument: unknown = null;
  get textContent() {
    if (this.textContentValue !== null) return this.textContentValue;
    return this.childNodes.map((c) => collectText(c)).join("");
  }
  set textContent(v: string | null) {
    this.textContentValue = v;
    if (v === "") this.childNodes = [];
  }
  addEventListener() {}
  removeEventListener() {}
  setAttribute(k: string, v: string) {
    this.attributes[k] = v;
  }
  removeAttribute(k: string) {
    delete this.attributes[k];
  }
  appendChild(child: MiniNode) {
    this.childNodes.push(child);
    return child;
  }
  removeChild(child: MiniNode) {
    this.childNodes = this.childNodes.filter((c) => c !== child);
    return child;
  }
}

class MiniText {
  nodeType = 3;
  nodeValue: string;
  constructor(v: string) {
    this.nodeValue = v;
  }
}

function collectText(node: MiniNode | MiniText): string {
  if (node instanceof MiniText) return node.nodeValue;
  if (node.childNodes.length === 0 && node.textContentValue !== null) return node.textContentValue;
  return node.childNodes.map((c) => collectText(c)).join(" ");
}

function findByAttr(node: MiniNode | MiniText, attr: string): MiniNode | null {
  if (node instanceof MiniText) return null;
  if (attr in node.attributes) return node;
  for (const c of node.childNodes) {
    const found = findByAttr(c, attr);
    if (found) return found;
  }
  return null;
}

describe("ScoringLoginPage UX", () => {
  let root: Root | null = null;
  let qc: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSearch.value = "";
    mockAuthState.organizer = null;
    mockAuthState.isLoggedIn = false;
    mockAuthState.isLoading = false;
    mockAuthState.tournaments = [];

    const doc: Record<string, unknown> = {
      activeElement: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      createElement: (tag: string) => {
        const n = new MiniNode();
        n.tagName = tag.toUpperCase();
        n.nodeName = n.tagName;
        n.ownerDocument = doc;
        return n;
      },
      createTextNode: (t: string) => new MiniText(t),
    };
    const win = {
      document: doc,
      Node: MiniNode,
      Element: MiniNode,
      HTMLElement: MiniNode,
      HTMLIFrameElement: MiniNode,
      setTimeout: ((...args: Parameters<typeof setTimeout>) =>
        globalThis.setTimeout(...args)) as typeof setTimeout,
      clearTimeout: ((id: ReturnType<typeof setTimeout>) =>
        globalThis.clearTimeout(id)) as typeof clearTimeout,
    };
    Object.assign(globalThis, {
      window: win,
      document: doc,
      Node: MiniNode,
      Element: MiniNode,
      HTMLElement: MiniNode,
      HTMLIFrameElement: MiniNode,
      IS_REACT_ACT_ENVIRONMENT: true,
    });

    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    qc.clear();
    vi.useRealTimers();
  });

  it("renders embedded AuthForm cleanly without Organizer Portal outer branding when unauthenticated", async () => {
    const container = document.createElement("div") as unknown as MiniNode;
    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(React.createElement(QueryClientProvider, { client: qc }, React.createElement(ScoringLoginPage)));
    });
    const text = collectText(container);
    expect(text).toContain("BidWar Scoring");
    expect(text).toContain("Sign in to continue");
    const formNode = findByAttr(container, "data-embedded");
    expect(formNode?.attributes["data-embedded"]).toBe("true");
  });

  it("renders clear empty-tournament state instead of infinite spinner when logged in with 0 tournaments", async () => {
    mockAuthState.isLoggedIn = true;
    mockAuthState.organizer = { id: 1, name: "Coach", email: "coach@example.com" };
    mockAuthState.tournaments = [];

    const container = document.createElement("div") as unknown as MiniNode;
    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(React.createElement(QueryClientProvider, { client: qc }, React.createElement(ScoringLoginPage)));
    });
    const text = collectText(container);
    expect(text).toContain("No scoring tournaments yet");
    expect(text).toContain("Coach");
    expect(text).toContain("Open Organizer Portal");
    expect(text).toContain("Sign out");
  });

  it("redirects to first scoring tournament when logged in with tournaments", async () => {
    mockAuthState.isLoggedIn = true;
    mockAuthState.tournaments = [
      { id: 4, name: "Cricket Cup", sport: "cricket", status: "active", licenseStatus: "active", city: null, venue: null, auctionDate: null, createdAt: "" },
    ];

    const container = document.createElement("div") as unknown as MiniNode;
    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(React.createElement(QueryClientProvider, { client: qc }, React.createElement(ScoringLoginPage)));
    });
    expect(navigateAfterOrganizerAuth).toHaveBeenCalledWith("/scoring-app/tournament/4/score", mockNavigate);
  });

  it("recovers from stalled auth loading after timeout to show Sign in form", async () => {
    vi.useFakeTimers();
    mockAuthState.isLoading = true;

    const container = document.createElement("div") as unknown as MiniNode;
    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(React.createElement(QueryClientProvider, { client: qc }, React.createElement(ScoringLoginPage)));
    });
    expect(collectText(container)).not.toContain("AuthFormMock");

    await act(async () => {
      vi.advanceTimersByTime(4100);
    });
    expect(collectText(container)).toContain("AuthFormMock");
  });

  it("renders Sign in form directly when logged_out=1 even while loading", async () => {
    mockSearch.value = "?logged_out=1";
    mockAuthState.isLoading = true;

    const container = document.createElement("div") as unknown as MiniNode;
    root = createRoot(container as unknown as HTMLElement);
    await act(async () => {
      root!.render(React.createElement(QueryClientProvider, { client: qc }, React.createElement(ScoringLoginPage)));
    });
    expect(collectText(container)).toContain("AuthFormMock");
  });
});
