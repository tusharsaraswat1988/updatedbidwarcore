export const FAN_THEME_STORAGE_KEY = "bidwar_fan_theme_pref";
export const LEGACY_FAN_THEME_KEY = "bidwar_fan_theme";
export const FAN_DARK_OVERRIDE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export const FAN_LIGHT_THEME_COLOR = "#f4f6fb";
export const FAN_DARK_THEME_COLOR = "#070B14";

export type FanTheme = "light" | "dark";

interface StoredFanThemeRecord {
  theme: "dark";
  expiresAt: number;
}

export function resolveFanThemePreference(nowMs: number = Date.now()): FanTheme {
  if (typeof window === "undefined") return "light";
  try {
    // Clear legacy plain fan key so stale dark preferences cannot resurrect
    try {
      if (localStorage.getItem(LEGACY_FAN_THEME_KEY) !== null) {
        localStorage.removeItem(LEGACY_FAN_THEME_KEY);
      }
    } catch {
      // ignore storage errors
    }

    const raw = localStorage.getItem(FAN_THEME_STORAGE_KEY);
    if (!raw) return "light";

    const parsed = JSON.parse(raw) as Partial<StoredFanThemeRecord> | null;
    if (
      parsed &&
      parsed.theme === "dark" &&
      typeof parsed.expiresAt === "number" &&
      Number.isFinite(parsed.expiresAt) &&
      parsed.expiresAt > nowMs
    ) {
      return "dark";
    }

    // Expired or malformed record -> clear and return default Light Mode
    localStorage.removeItem(FAN_THEME_STORAGE_KEY);
    return "light";
  } catch {
    return "light";
  }
}

export function persistFanThemePreference(
  next: FanTheme,
  nowMs: number = Date.now(),
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(LEGACY_FAN_THEME_KEY);
    if (next === "dark") {
      const record: StoredFanThemeRecord = {
        theme: "dark",
        expiresAt: nowMs + FAN_DARK_OVERRIDE_TTL_MS,
      };
      localStorage.setItem(FAN_THEME_STORAGE_KEY, JSON.stringify(record));
    } else {
      localStorage.removeItem(FAN_THEME_STORAGE_KEY);
    }
  } catch {
    // Private browsing / storage unavailable: keep in-memory state working
  }
}

export function applyFanDocumentTheme(next: FanTheme): void {
  if (typeof document === "undefined") return;
  const bg = next === "dark" ? FAN_DARK_THEME_COLOR : FAN_LIGHT_THEME_COLOR;
  const targets = [document.documentElement, document.body].filter(Boolean);
  for (const el of targets) {
    el.setAttribute("data-theme", next);
    el.style.backgroundColor = bg;
    el.style.colorScheme = next;
    if (next === "light") {
      el.classList.add("light");
      el.classList.remove("dark");
    } else {
      el.classList.add("dark");
      el.classList.remove("light");
    }
  }
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute("content", bg);
  }
}
