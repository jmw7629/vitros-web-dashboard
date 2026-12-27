import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useConfig } from "../hooks/useConfig";
import type { ThemeMode } from "../../convex/configContract";

// ─── Theme Palettes ───
export interface ThemePalette {
  label: string;
  emoji: string;
  pageBg: string;
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  statusOk: string;
  statusLow: string;
  statusOut: string;
  statusOver: string;
  accentBlue: string;
  iconPurple: string;
  warning: string;
  chart1: string;
  chart2: string;
  chart3: string;
  chart4: string;
  chart5: string;
  borderColor: string;
  sidebarBg: string;
  sidebarActiveBg: string;
  sidebarBorder: string;
  sidebarText: string;
  inputBg: string;
  navBg: string;
  navBorder: string;
}

export const THEME_PALETTES: Record<string, ThemePalette> = {
  dark: {
    // Graphite: macOS space-grey surfaces, system blue for action, champagne for emphasis.
    label: "Graphite",
    emoji: "◼️",
    pageBg: "#14171d",
    cardBg: "#252a33",
    cardBorder: "#4a5160",
    textPrimary: "#f5f5f7",
    textSecondary: "#b8c0cc",
    textMuted: "#8a93a2",
    statusOk: "#30d158",
    statusLow: "#ff9f0a",
    statusOut: "#ff453a",
    statusOver: "#64d2ff",
    accentBlue: "#0a84ff",
    iconPurple: "#c0c8d6",
    warning: "#ff9f0a",
    chart1: "#0a84ff",
    chart2: "#c0c8d6",
    chart3: "#64d2ff",
    chart4: "#ff375f",
    chart5: "#30d158",
    borderColor: "#4a5160",
    sidebarBg: "#1b1f27",
    sidebarActiveBg: "#2f3644",
    sidebarBorder: "#4a5160",
    sidebarText: "#d1d1d6",
    inputBg: "#1a1e26",
    navBg: "#1b1f27",
    navBorder: "#4a5160",
  },
  light: {
    label: "Light",
    emoji: "☀️",
    pageBg: "#f8fafc",
    cardBg: "#ffffff",
    cardBorder: "#e2e8f0",
    textPrimary: "#1e293b",
    textSecondary: "#475569",
    textMuted: "#94a3b8",
    statusOk: "#16a34a",
    statusLow: "#d97706",
    statusOut: "#dc2626",
    statusOver: "#0891b2",
    accentBlue: "#4f46e5",
    iconPurple: "#7c3aed",
    warning: "#d97706",
    chart1: "#14b8a6",
    chart2: "#f59e0b",
    chart3: "#06b6d4",
    chart4: "#ef4444",
    chart5: "#84cc16",
    borderColor: "#e2e8f0",
    sidebarBg: "#ffffff",
    sidebarActiveBg: "#f1f5f9",
    sidebarBorder: "#e2e8f0",
    sidebarText: "#334155",
    inputBg: "#f1f5f9",
    navBg: "#ffffff",
    navBorder: "#e2e8f0",
  },
  midnight: {
    label: "Midnight",
    emoji: "🔮",
    pageBg: "#0f0a1e",
    cardBg: "#1a1333",
    cardBorder: "#2d2250",
    textPrimary: "#e8e0f7",
    textSecondary: "#a78bdb",
    textMuted: "#6d5b95",
    statusOk: "#10b981",
    statusLow: "#f59e0b",
    statusOut: "#ef4444",
    statusOver: "#06b6d4",
    accentBlue: "#818cf8",
    iconPurple: "#a78bfa",
    warning: "#f59e0b",
    chart1: "#34d399",
    chart2: "#fbbf24",
    chart3: "#22d3ee",
    chart4: "#f87171",
    chart5: "#a3e635",
    borderColor: "#2d2250",
    sidebarBg: "#120d24",
    sidebarActiveBg: "#2d2250",
    sidebarBorder: "#3d3265",
    sidebarText: "#c4b5e0",
    inputBg: "#150f2a",
    navBg: "#120d24",
    navBorder: "#2d2250",
  },
  ocean: {
    label: "Ocean",
    emoji: "🌊",
    pageBg: "#0a1628",
    cardBg: "#0f2440",
    cardBorder: "#1a3a5c",
    textPrimary: "#e0f2fe",
    textSecondary: "#7dd3fc",
    textMuted: "#4a8ab5",
    statusOk: "#10b981",
    statusLow: "#f59e0b",
    statusOut: "#ef4444",
    statusOver: "#22d3ee",
    accentBlue: "#38bdf8",
    iconPurple: "#818cf8",
    warning: "#f59e0b",
    chart1: "#2dd4bf",
    chart2: "#fbbf24",
    chart3: "#38bdf8",
    chart4: "#fb7185",
    chart5: "#a3e635",
    borderColor: "#1a3a5c",
    sidebarBg: "#0c1a30",
    sidebarActiveBg: "#1a3a5c",
    sidebarBorder: "#2a4a70",
    sidebarText: "#bae6fd",
    inputBg: "#0d1e38",
    navBg: "#0c1a30",
    navBorder: "#1a3a5c",
  },
  vitros: {
    label: "VITROS Blue",
    emoji: "💎",
    pageBg: "#091524",
    cardBg: "#0f2038",
    cardBorder: "#1a3558",
    textPrimary: "#e2ecf7",
    textSecondary: "#8db4dc",
    textMuted: "#5a89b5",
    statusOk: "#12a573",
    statusLow: "#EB9C26",
    statusOut: "#ef4545",
    statusOver: "#14b8d4",
    accentBlue: "#3b82f6",
    iconPurple: "#6366f1",
    warning: "#EB9C26",
    chart1: "#21bda6",
    chart2: "#f59e14",
    chart3: "#14b8d4",
    chart4: "#f54f66",
    chart5: "#84cc16",
    borderColor: "#1a3558",
    sidebarBg: "#0b1a30",
    sidebarActiveBg: "#1a3558",
    sidebarBorder: "#2a4568",
    sidebarText: "#b8d4ee",
    inputBg: "#0d1e35",
    navBg: "#0b1a30",
    navBorder: "#1a3558",
  },
};

// ─── CSS Variable Names ───
const CSS_VAR_KEYS: (keyof ThemePalette)[] = [
  "pageBg", "cardBg", "cardBorder", "textPrimary", "textSecondary", "textMuted",
  "statusOk", "statusLow", "statusOut", "statusOver", "accentBlue", "iconPurple",
  "warning", "chart1", "chart2", "chart3", "chart4", "chart5", "borderColor",
  "sidebarBg", "sidebarActiveBg", "sidebarBorder", "sidebarText", "inputBg",
  "navBg", "navBorder",
];

function applyThemeCSSVars(palette: ThemePalette) {
  const root = document.documentElement;
  for (const key of CSS_VAR_KEYS) {
    root.style.setProperty(`--v-${key}`, palette[key]);
  }
}

// ─── Context ───

interface ThemeContextType {
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  palette: ThemePalette;
  availableModes: ThemeMode[];
}

const ThemeContext = createContext<ThemeContextType>({
  themeMode: "dark",
  setThemeMode: () => {},
  palette: THEME_PALETTES.dark,
  availableModes: ["dark", "light", "midnight", "ocean", "vitros"],
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { get, isPreviewing } = useConfig();
  const configDefaultMode = get<ThemeMode>("theme.defaultMode");
  const configAvailableModes = get<string[]>("theme.availableModes");

  // Filter available palettes to only include configured available modes
  const availableModes = useMemo(
    () => (Object.keys(THEME_PALETTES) as ThemeMode[]).filter((k) => configAvailableModes.includes(k)),
    [configAvailableModes]
  );

  // Store only an explicit personal choice. Defaults and preview overlays are
  // resolved on each render, including when an administrator removes a mode.
  const [personalMode, setPersonalMode] = useState(() => localStorage.getItem("vitros-theme"));
  const themeMode = !isPreviewing("theme.defaultMode") && personalMode && availableModes.includes(personalMode as ThemeMode)
    ? personalMode as ThemeMode
    : availableModes.includes(configDefaultMode) ? configDefaultMode : availableModes[0] || "dark";

  // setThemeMode updates both state and localStorage (explicit user choice)
  // Only allows modes that are in the configured availableModes
  const setThemeMode = (mode: ThemeMode) => {
    if (availableModes.includes(mode)) {
      setPersonalMode(mode);
      localStorage.setItem("vitros-theme", mode);
    }
  };

  const palette = THEME_PALETTES[themeMode] || THEME_PALETTES[availableModes[0]] || THEME_PALETTES.dark;

  // Apply theme CSS variables and tailwind dark class
  useEffect(() => {
    applyThemeCSSVars(palette);
    document.documentElement.setAttribute?.("data-theme", themeMode);
    if (themeMode === "light") {
      document.documentElement.classList.remove("dark");
    } else {
      document.documentElement.classList.add("dark");
    }
  }, [themeMode, palette]);

  return (
    <ThemeContext.Provider value={{ themeMode, setThemeMode, palette, availableModes }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
