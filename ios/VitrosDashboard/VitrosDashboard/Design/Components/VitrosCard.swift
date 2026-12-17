import SwiftUI

/// Base surface: palette card background, hairline border, optional gradient wash.
struct VitrosCard<Content: View>: View {
    @Environment(ThemeStore.self) private var theme
    @Environment(\.colorScheme) private var scheme
    var accent: BrandGradient? = nil
    var padding: CGFloat = Spacing.lg
    @ViewBuilder var content: () -> Content

    var body: some View {
        content()
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background {
                RoundedRectangle(cornerRadius: Spacing.radius, style: .continuous)
                    .fill(theme.palette.cardBg)
                    .overlay {
                        if let accent {
                            RoundedRectangle(cornerRadius: Spacing.radius, style: .continuous).fill(accent.wash(scheme))
                        }
                    }
                    .overlay {
                        RoundedRectangle(cornerRadius: Spacing.radius, style: .continuous)
                            .strokeBorder(theme.palette.cardBorder, lineWidth: 1)
                    }
            }
    }
}

/// Section header with small-caps eyebrow and optional trailing control.
struct SectionHeader<Trailing: View>: View {
    @Environment(ThemeStore.self) private var theme
    let title: String
    var subtitle: String? = nil
    @ViewBuilder var trailing: () -> Trailing

    init(_ title: String, subtitle: String? = nil, @ViewBuilder trailing: @escaping () -> Trailing = { EmptyView() }) {
        self.title = title; self.subtitle = subtitle; self.trailing = trailing
    }

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
                if let subtitle { Text(subtitle).font(Fonts.caption).foregroundStyle(theme.palette.textMuted) }
            }
            Spacer()
            trailing()
        }
        .padding(.horizontal, Spacing.xs)
    }
}

/// 3D-style gradient icon tile, the signature VITROS nav affordance.
struct GradientIcon: View {
    let symbol: String
    let gradient: BrandGradient
    var size: CGFloat = 40

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: size * 0.28, style: .continuous)
                .fill(gradient.linear)
                .shadow(color: gradient.end.opacity(0.45), radius: size * 0.18, y: size * 0.1)
            RoundedRectangle(cornerRadius: size * 0.28, style: .continuous)
                .strokeBorder(.white.opacity(0.25), lineWidth: 1)
            Image(systemName: symbol)
                .font(.system(size: size * 0.46, weight: .semibold))
                .foregroundStyle(.white)
                .symbolRenderingMode(.hierarchical)
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

struct StatusBadge: View {
    @Environment(ThemeStore.self) private var theme
    let status: StockStatus

    var body: some View {
        Text(status.rawValue)
            .font(Fonts.caption.monospacedDigit())
            .foregroundStyle(theme.palette.color(for: status))
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(Capsule().fill(theme.palette.color(for: status).opacity(0.14)))
            .overlay(Capsule().strokeBorder(theme.palette.color(for: status).opacity(0.4), lineWidth: 1))
            .accessibilityLabel(status.label)
    }
}

struct TagPill: View {
    @Environment(ThemeStore.self) private var theme
    let text: String
    var color: Color? = nil

    var body: some View {
        Text(text)
            .font(Fonts.caption)
            .foregroundStyle(color ?? theme.palette.textSecondary)
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(Capsule().fill((color ?? theme.palette.textMuted).opacity(0.12)))
    }
}

/// Horizontal progress rail with gradient fill.
struct ProgressRail: View {
    @Environment(ThemeStore.self) private var theme
    let value: Double
    var gradient: BrandGradient = .teal
    var height: CGFloat = 8

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(theme.palette.cardBorder)
                Capsule().fill(gradient.linear)
                    .frame(width: max(height, geo.size.width * min(max(value, 0), 1)))
                    .animation(.spring(duration: 0.5, bounce: 0.15), value: value)
            }
        }
        .frame(height: height)
        .accessibilityValue("\(Int(value * 100)) percent")
    }
}
