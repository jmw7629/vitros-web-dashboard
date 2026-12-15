import SwiftUI

/// First-run: the public Convex deployment URL (the same value as VITE_CONVEX_URL). Not a secret.
struct DeploymentSetupView: View {
    @Environment(AuthSession.self) private var session
    @Environment(ThemeStore.self) private var theme
    @State private var url = Deployment.production.absoluteString
    @State private var error: String?
    @State private var connecting = false
    @FocusState private var focused: Bool

    var body: some View {
        VStack(spacing: Spacing.xl) {
            Spacer()
            BrandMark(size: 80)
            VStack(spacing: Spacing.sm) {
                Text("Connect to VITROS").font(Fonts.title).foregroundStyle(theme.palette.textPrimary)
                Text("Confirm the Convex deployment URL. It is the public VITE_CONVEX_URL of the web dashboard; the production deployment is pre-filled.")
                    .font(Fonts.caption).foregroundStyle(theme.palette.textSecondary).multilineTextAlignment(.center)
            }
            VStack(alignment: .leading, spacing: Spacing.sm) {
                TextField("https://your-deployment.convex.cloud", text: $url)
                    .textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
                    .font(Fonts.mono)
                    .padding(Spacing.md)
                    .background(RoundedRectangle(cornerRadius: Spacing.radiusSmall).fill(theme.palette.inputBg))
                    .overlay(RoundedRectangle(cornerRadius: Spacing.radiusSmall).strokeBorder(error != nil ? theme.palette.statusOut : theme.palette.cardBorder))
                    .focused($focused)
                    .onSubmit(connect)
                if let error {
                    Label(error, systemImage: "exclamationmark.octagon.fill")
                        .font(Fonts.caption).foregroundStyle(theme.palette.statusOut)
                        .accessibilityLabel("Connection error: \(error)")
                }
            }
            Button(action: connect) {
                HStack(spacing: Spacing.sm) {
                    if connecting { ProgressView().tint(.white) }
                    Text(connecting ? "Connecting…" : "Continue").font(Fonts.heading)
                }.frame(maxWidth: .infinity).padding(.vertical, 6)
            }
            .buttonStyle(.borderedProminent).tint(theme.palette.accent)
            .disabled(url.trimmingCharacters(in: .whitespaces).isEmpty || connecting)
            Spacer()
            Spacer()
        }
        .padding(.horizontal, Spacing.xl)
        .background(theme.palette.pageBg.ignoresSafeArea())
        .animation(.snappy, value: error)
    }

    private func connect() {
        guard !connecting else { return }
        connecting = true
        error = nil
        Task {
            error = await session.connect(url)
            connecting = false
        }
    }
}
