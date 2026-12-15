import SwiftUI

/// Typographic scale: tight, numeric-first, editorial. Rounded display for figures, default text for labels.
enum Fonts {
    static let display = Font.system(size: 34, weight: .bold, design: .rounded)
    static let kpi = Font.system(size: 26, weight: .bold, design: .rounded)
    static let title = Font.system(.title2, design: .default, weight: .bold)
    static let heading = Font.system(.headline, design: .default, weight: .semibold)
    static let body = Font.system(.body)
    static let label = Font.system(.subheadline, weight: .medium)
    static let caption = Font.system(.caption, weight: .medium)
    static let eyebrow = Font.system(size: 11, weight: .semibold).uppercaseSmallCaps()
    static let mono = Font.system(.footnote, design: .monospaced, weight: .medium)
}

enum Spacing {
    static let xs: CGFloat = 4, sm: CGFloat = 8, md: CGFloat = 12, lg: CGFloat = 16, xl: CGFloat = 24, xxl: CGFloat = 32
    static let radius: CGFloat = 14
    static let radiusSmall: CGFloat = 10
}
