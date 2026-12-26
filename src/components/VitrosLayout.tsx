import { useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { TopNavBar } from "./TopNavBar";
import { AppSidebar } from "./AppSidebar";
import { useConvexData } from "../hooks/useConvexData";
import { useTheme } from "../contexts/ThemeContext";
import { useConfig } from "../hooks/useConfig";
import { Menu } from "lucide-react";
import { InstallAppBanner } from "./InstallAppBanner";
import { PageErrorBoundary } from "./PageErrorBoundary";

/** Boards that use the full window instead of the reading width. */
const WIDE_ROUTES = new Set(["/rem/kanban"]);

export function VitrosLayout() {
  const { isLoading, error } = useConvexData();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const { palette } = useTheme();
  const { get } = useConfig();
  const isRem = location.pathname.startsWith("/rem");
  const routeLabels = get<Record<string, string>>("nav.routeLabels");
  const sectionLabel = routeLabels[location.pathname] || (isRem ? "REM Tracker" : "Inventory");

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: palette.pageBg }}>
      <div className="print:hidden">
        <TopNavBar onMenuToggle={() => setSidebarOpen(true)} />
        <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      </div>

      {/* Content below top nav */}
      <main className="flex-1 mt-[48px] print:mt-0">
        {/* Sub-header with hamburger + section label */}
        <div className="flex items-center gap-3 px-4 py-2 border-b print:hidden" style={{ backgroundColor: palette.cardBg, borderColor: palette.cardBorder }}>
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-1.5 rounded-lg hover:bg-white/10 transition-colors"
          >
            <Menu className="w-5 h-5" style={{ color: palette.textMuted }} />
          </button>
          <span className="text-sm font-semibold" style={{ color: palette.textSecondary }}>{sectionLabel}</span>
        </div>

        <div className="print:hidden"><InstallAppBanner /></div>

        {/* Page content */}
        {isLoading ? (
          <div className="flex items-center justify-center h-[60vh]">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 mx-auto mb-3" style={{ borderColor: palette.accentBlue }} />
              <p className="text-sm" style={{ color: palette.textMuted }}>Loading data...</p>
            </div>
          </div>
        ) : error ? (
          <div className="flex items-center justify-center h-[60vh]">
            <div className="text-center">
              <p className="text-lg font-semibold mb-1" style={{ color: palette.statusOut }}>Connection Error</p>
              <p className="text-sm" style={{ color: palette.textSecondary }}>{error}</p>
            </div>
          </div>
        ) : (
          <div className={`p-4 mx-auto ${WIDE_ROUTES.has(location.pathname) ? "max-w-[1800px]" : isRem ? "max-w-[1100px]" : "max-w-[800px]"}`}>
            <PageErrorBoundary key={location.pathname}><Outlet /></PageErrorBoundary>
          </div>
        )}
      </main>

    </div>
  );
}
