import SwiftUI

/// Tailwind-derived gradient tokens (`from-X-500 to-X-700`) used for icon tiles and KPI accents.
enum BrandGradient: CaseIterable, Sendable {
    case indigo, indigoLight, violet, skyIndigo, sky, amber, emerald, emeraldDeep, red, orange, teal, pink, cyan, slate, blue, green, purple, yellow

    var stops: (UInt32, UInt32) {
        switch self {
        case .indigo: return (0x6366f1, 0x4338ca)
        case .indigoLight: return (0x818cf8, 0x4f46e5)
        case .violet: return (0x8b5cf6, 0x6d28d9)
        case .skyIndigo: return (0x0ea5e9, 0x4f46e5)
        case .sky: return (0x38bdf8, 0x0284c7)
        case .amber: return (0xf59e0b, 0xb45309)
        case .emerald: return (0x10b981, 0x047857)
        case .emeraldDeep: return (0x059669, 0x065f46)
        case .red: return (0xef4444, 0xb91c1c)
        case .orange: return (0xf97316, 0xc2410c)
        case .teal: return (0x14b8a6, 0x0f766e)
        case .pink: return (0xec4899, 0xbe185d)
        case .cyan: return (0x06b6d4, 0x0e7490)
        case .slate: return (0x64748b, 0x334155)
        case .blue: return (0x60a5fa, 0x2563eb)
        case .green: return (0x34d399, 0x16a34a)
        case .purple: return (0xa78bfa, 0x7c3aed)
        case .yellow: return (0xfacc15, 0xf97316)
        }
    }

    var start: Color { Color(hex: stops.0) }
    var end: Color { Color(hex: stops.1) }

    var linear: LinearGradient {
        LinearGradient(colors: [start, end], startPoint: .topLeading, endPoint: .bottomTrailing)
    }

    /// Soft wash for card backgrounds (mirrors `to-{color}-50/60` + dark `to-{color}-900/20`).
    func wash(_ scheme: ColorScheme) -> LinearGradient {
        LinearGradient(colors: [.clear, start.opacity(scheme == .dark ? 0.18 : 0.10)], startPoint: .topLeading, endPoint: .bottomTrailing)
    }
}
