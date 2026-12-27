import type { CSSProperties } from "react";
import { cn } from "../lib/utils";

// Glow colour for each Tailwind hue that menu configs use in `iconBg` ("from-amber-500 to-amber-700").
const HUES: Record<string, string> = {
  slate: "#94a3b8",
  gray: "#9ca3af",
  red: "#ef4444",
  orange: "#f97316",
  amber: "#f59e0b",
  yellow: "#eab308",
  lime: "#84cc16",
  green: "#22c55e",
  emerald: "#10b981",
  teal: "#14b8a6",
  cyan: "#06b6d4",
  sky: "#0ea5e9",
  blue: "#3b82f6",
  indigo: "#6366f1",
  violet: "#8b5cf6",
  purple: "#a855f7",
  fuchsia: "#d946ef",
  pink: "#ec4899",
  rose: "#f43f5e",
};

function glowFor(iconBg?: string): string {
  const hue = iconBg?.match(/from-([a-z]+)-\d+/)?.[1];
  return (hue && HUES[hue]) || HUES.sky;
}

// Spread the glints out so icons shine one at a time rather than together.
function delayFor(seed: string): string {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `${(h % 70) / 10}s`;
}

export function MenuGlyph({
  icon,
  iconBg,
  seed,
  active,
}: {
  icon: string;
  iconBg?: string;
  seed: string;
  active?: boolean;
}) {
  const style = {
    "--glyph-glow": glowFor(iconBg),
    "--glyph-delay": delayFor(seed),
  } as CSSProperties;
  return (
    <span
      aria-hidden="true"
      className={cn("menu-glyph", active && "menu-glyph-active")}
      style={style}
    >
      {icon}
    </span>
  );
}
