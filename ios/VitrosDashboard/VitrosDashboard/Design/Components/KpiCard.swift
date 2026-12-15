import SwiftUI

/// Mirrors src/components/vitros/KpiCard.tsx: left accent rule, gradient icon tile, large rounded figure.
struct KpiCard: View {
    @Environment(ThemeStore.self) private var theme
    @Environment(\.colorScheme) private var scheme
    let title: String
    let value: String
    var subtitle: String? = nil
    let symbol: String
    let gradient: BrandGradient
    var trend: Double? = nil

    var body: some View {
        HStack(alignment: .top, spacing: Spacing.md) {
            RoundedRectangle(cornerRadius: 2).fill(gradient.linear).frame(width: 4)
            VStack(alignment: .leading, spacing: Spacing.sm) {
                HStack {
                    Text(title.uppercased()).font(Fonts.eyebrow).foregroundStyle(theme.palette.textMuted).lineLimit(1)
                    Spacer(minLength: 4)
                    GradientIcon(symbol: symbol, gradient: gradient, size: 30)
                }
                Text(value)
                    .font(Fonts.kpi.monospacedDigit())
                    .foregroundStyle(theme.palette.textPrimary)
                    .contentTransition(.numericText())
                    .lineLimit(1).minimumScaleFactor(0.6)
                HStack(spacing: 6) {
                    if let trend {
                        Image(systemName: trend >= 0 ? "arrow.up.right" : "arrow.down.right")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(trend >= 0 ? theme.palette.statusOk : theme.palette.statusOut)
                    }
                    if let subtitle { Text(subtitle).font(Fonts.caption).foregroundStyle(theme.palette.textSecondary).lineLimit(1) }
                }
            }
        }
        .padding(Spacing.md)
        .background {
            RoundedRectangle(cornerRadius: Spacing.radius, style: .continuous)
                .fill(theme.palette.cardBg)
                .overlay(RoundedRectangle(cornerRadius: Spacing.radius, style: .continuous).fill(gradient.wash(scheme)))
                .overlay(RoundedRectangle(cornerRadius: Spacing.radius, style: .continuous).strokeBorder(theme.palette.cardBorder, lineWidth: 1))
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(title): \(value). \(subtitle ?? "")")
    }
}
