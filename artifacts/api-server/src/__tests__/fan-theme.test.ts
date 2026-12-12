import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  FAN_DARK_OVERRIDE_TTL_MS,
  FAN_THEME_STORAGE_KEY,
  LEGACY_FAN_THEME_KEY,
  persistFanThemePreference,
  resolveFanThemePreference,
} from "../../../fan-platform/src/lib/fan-theme";

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
  };
}

describe("P1 — Fan Theme Preference Resolver (Light default + finite dark TTL)", () => {
  const originalWindow = (globalThis as any).window;
  const originalLocalStorage = (globalThis as any).localStorage;
  let storage: ReturnType<typeof createMemoryStorage>;

  beforeEach(() => {
    storage = createMemoryStorage();
    (globalThis as any).window = {};
    (globalThis as any).localStorage = storage;
  });

  afterEach(() => {
    (globalThis as any).window = originalWindow;
    (globalThis as any).localStorage = originalLocalStorage;
  });

  it("defaults to light mode when no preference is stored", () => {
    expect(resolveFanThemePreference(1000)).toBe("light");
  });

  it("clears legacy plain bidwar_fan_theme and ignores generic theme/bidwar_theme keys", () => {
    storage.setItem(LEGACY_FAN_THEME_KEY, "dark");
    storage.setItem("bidwar_theme", "dark");
    storage.setItem("theme", "dark");

    expect(resolveFanThemePreference(1000)).toBe("light");
    expect(storage.getItem(LEGACY_FAN_THEME_KEY)).toBeNull();
    // Must not clear unrelated organizer/admin keys
    expect(storage.getItem("bidwar_theme")).toBe("dark");
    expect(storage.getItem("theme")).toBe("dark");
  });

  it("persists explicit dark mode within TTL and reverts to light after expiry", () => {
    const t0 = 1_700_000_000_000;
    persistFanThemePreference("dark", t0);

    expect(resolveFanThemePreference(t0 + 1000)).toBe("dark");
    expect(resolveFanThemePreference(t0 + FAN_DARK_OVERRIDE_TTL_MS - 1)).toBe("dark");
    expect(resolveFanThemePreference(t0 + FAN_DARK_OVERRIDE_TTL_MS + 1)).toBe("light");
    expect(storage.getItem(FAN_THEME_STORAGE_KEY)).toBeNull();
  });

  it("clears dark override immediately when user chooses light mode", () => {
    const t0 = 1_700_000_000_000;
    persistFanThemePreference("dark", t0);
    expect(resolveFanThemePreference(t0 + 500)).toBe("dark");

    persistFanThemePreference("light", t0 + 1000);
    expect(storage.getItem(FAN_THEME_STORAGE_KEY)).toBeNull();
    expect(resolveFanThemePreference(t0 + 1000)).toBe("light");
  });

  it("falls back to light mode when localStorage throws (private browsing)", () => {
    (globalThis as any).localStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(resolveFanThemePreference(1000)).toBe("light");
    expect(() => persistFanThemePreference("dark", 1000)).not.toThrow();
  });
});
