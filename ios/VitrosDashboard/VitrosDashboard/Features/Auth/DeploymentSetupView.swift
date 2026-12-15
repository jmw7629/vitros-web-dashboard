import SwiftUI

/// First-run: the public Convex deployment URL (the same value as VITE_CONVEX_URL). Not a secret.
struct DeploymentSetupView: View {
    @Environment(AuthSession.self) private var session
    @Environment(ThemeStore.self) private var theme
    @State private var url = ""
    @State private var invalid = false
    @FocusState private var focused: Bool

    var body: some View {
        VStack(spacing: Spacing.xl) {
            Spacer()
            BrandMark(size: 80)
            VStack(spacing: Spacing.sm) {
                Text("Connect to VITROS").font(Fonts.title).foregroundStyle(theme.palette.textPrimary)
                Text("Enter your Convex deployment URL. It is the public `VITE_CONVEX_URL` of the web dashboard.")
                    .font(Fonts.caption).foregroundStyle(theme.palette.textSecondary).multilineTextAlignment(.center)
            }
            VStack(alignment: .leading, spacing: Spacing.sm) {
                TextField("https://your-deployment.convex.cloud", text: $url)
                    .textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
                    .font(Fonts.mono)
                    .padding(Spacing.md)
                    .background(RoundedRectangle(cornerRadius: Spacing.radiusSmall).fill(theme.palette.inputBg))
                    .overlay(RoundedRectangle(cornerRadius: Spacing.radiusSmall).strokeBorder(invalid ? theme.palette.statusOut : theme.palette.cardBorder))
                    .focused($focused)
                    .onSubmit(connect)
                if invalid {
                    Text("Use a full https:// URL, for example https://happy-animal-123.convex.cloud")
                        .font(Fonts.caption).foregroundStyle(theme.palette.statusOut)
                }
            }
            Button(action: connect) {
                Text("Continue").font(Fonts.heading).frame(maxWidth: .infinity).padding(.vertical, 6)
            }
            .buttonStyle(.borderedProminent).tint(theme.palette.accent)
            .disabled(url.trimmingCharacters(in: .whitespaces).isEmpty)
            Spacer()
            Spacer()
        }
        .padding(.horizontal, Spacing.xl)
        .background(theme.palette.pageBg.ignoresSafeArea())
        .onAppear { focused = true }
    }

    private func connect() {
        invalid = !session.setDeploymentURL(url)
    }
}
