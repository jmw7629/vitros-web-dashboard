import SwiftUI
import Observation

/// Theme palettes mirroring src/contexts/ThemeContext.tsx THEME_PALETTES.
enum ThemeMode: String, CaseIterable, Identifiable, Codable {
    case dark, light, midnight, ocean
    var id: String { rawValue }

    var label: String {
        switch self {
        case .dark: return "Dark"
        case .light: return "Light"
        case .midnight: return "Midnight"
        case .ocean: return "Ocean"
        }
    }

    var symbol: String {
        switch self {
        case .dark: return "moon.fill"
        case .light: return "sun.max.fill"
        case .midnight: return "sparkles"
        case .ocean: return "water.waves"
        }
    }

    var colorScheme: ColorScheme { self == .light ? .light : .dark }

    var palette: Palette {
        switch self {
        case .dark:
            return Palette(pageBg: 0x0c111b, cardBg: 0x1a2035, cardBorder: 0x1e293b, textPrimary: 0xf1f5f9, textSecondary: 0x94a3b8, textMuted: 0x64748b,
                           statusOk: 0x12a573, statusLow: 0xEB9C26, statusOut: 0xef4545, statusOver: 0x14b8d4, accent: 0x6366f1, iconPurple: 0x8b5cf6,
                           chart: [0x21bda6, 0xf59e14, 0x14b8d4, 0xf54f66, 0x84cc16], navBg: 0x0f172a, inputBg: 0x111827)
        case .light:
            return Palette(pageBg: 0xf8fafc, cardBg: 0xffffff, cardBorder: 0xe2e8f0, textPrimary: 0x1e293b, textSecondary: 0x475569, textMuted: 0x94a3b8,
                           statusOk: 0x16a34a, statusLow: 0xd97706, statusOut: 0xdc2626, statusOver: 0x0891b2, accent: 0x4f46e5, iconPurple: 0x7c3aed,
                           chart: [0x14b8a6, 0xf59e0b, 0x06b6d4, 0xef4444, 0x84cc16], navBg: 0xffffff, inputBg: 0xf1f5f9)
        case .midnight:
            return Palette(pageBg: 0x0f0a1e, cardBg: 0x1a1333, cardBorder: 0x2d2250, textPrimary: 0xe8e0f7, textSecondary: 0xa78bdb, textMuted: 0x6d5b95,
                           statusOk: 0x10b981, statusLow: 0xf59e0b, statusOut: 0xef4444, statusOver: 0x06b6d4, accent: 0x818cf8, iconPurple: 0xa78bfa,
                           chart: [0x34d399, 0xfbbf24, 0x22d3ee, 0xf87171, 0xa3e635], navBg: 0x120d24, inputBg: 0x150f2a)
        case .ocean:
            return Palette(pageBg: 0x0a1628, cardBg: 0x0f2440, cardBorder: 0x1a3a5c, textPrimary: 0xe0f2fe, textSecondary: 0x7dd3fc, textMuted: 0x4a8ab5,
                           statusOk: 0x10b981, statusLow: 0xf59e0b, statusOut: 0xef4444, statusOver: 0x22d3ee, accent: 0x38bdf8, iconPurple: 0x818cf8,
                           chart: [0x2dd4bf, 0xfbbf24, 0x38bdf8, 0xfb7185, 0xa3e635], navBg: 0x0c1a30, inputBg: 0x0d1e38)
        }
    }
}

struct Palette {
    let pageBg, cardBg, cardBorder, textPrimary, textSecondary, textMuted: Color
    let statusOk, statusLow, statusOut, statusOver, accent, iconPurple: Color
    let chart: [Color]
    let navBg, inputBg: Color

    init(pageBg: UInt32, cardBg: UInt32, cardBorder: UInt32, textPrimary: UInt32, textSecondary: UInt32, textMuted: UInt32,
         statusOk: UInt32, statusLow: UInt32, statusOut: UInt32, statusOver: UInt32, accent: UInt32, iconPurple: UInt32,
         chart: [UInt32], navBg: UInt32, inputBg: UInt32) {
        self.pageBg = Color(hex: pageBg); self.cardBg = Color(hex: cardBg); self.cardBorder = Color(hex: cardBorder)
        self.textPrimary = Color(hex: textPrimary); self.textSecondary = Color(hex: textSecondary); self.textMuted = Color(hex: textMuted)
        self.statusOk = Color(hex: statusOk); self.statusLow = Color(hex: statusLow); self.statusOut = Color(hex: statusOut); self.statusOver = Color(hex: statusOver)
        self.accent = Color(hex: accent); self.iconPurple = Color(hex: iconPurple)
        self.chart = chart.map { Color(hex: $0) }
        self.navBg = Color(hex: navBg); self.inputBg = Color(hex: inputBg)
    }

    func color(for status: StockStatus) -> Color {
        switch status {
        case .ok: return statusOk
        case .low: return statusLow
        case .out: return statusOut
        case .over: return statusOver
        }
    }

    func chartColor(_ index: Int) -> Color { chart[index % chart.count] }
}

@MainActor
@Observable
final class ThemeStore {
    private static let key = "vitros.themeMode"
    var mode: ThemeMode {
        didSet { UserDefaults.standard.set(mode.rawValue, forKey: Self.key) }
    }
    var palette: Palette { mode.palette }

    init() {
        mode = UserDefaults.standard.string(forKey: Self.key).flatMap(ThemeMode.init(rawValue:)) ?? .dark
    }
}

extension Color {
    init(hex: UInt32, opacity: Double = 1) {
        self.init(.sRGB,
                  red: Double((hex >> 16) & 0xff) / 255,
                  green: Double((hex >> 8) & 0xff) / 255,
                  blue: Double(hex & 0xff) / 255,
                  opacity: opacity)
    }
}
