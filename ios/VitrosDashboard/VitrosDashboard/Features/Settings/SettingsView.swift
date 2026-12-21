import SwiftUI

struct SettingsView: View {
    @Environment(AuthSession.self) private var session
    @Environment(ThemeStore.self) private var theme
    @Environment(InventoryStore.self) private var inventory
    @State private var editingURL = false
    @State private var urlDraft = ""
    @State private var urlError: String?
    @State private var confirmSignOut = false

    var body: some View {
        ScreenScaffold(title: "Settings") {
            SectionHeader("Appearance", subtitle: "Mirrors the web theme palettes")
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: Spacing.sm) {
                ForEach(ThemeMode.allCases) { mode in
                    Button { withAnimation(.snappy) { theme.mode = mode } } label: {
                        let p = mode.palette
                        HStack(spacing: Spacing.sm) {
                            HStack(spacing: 3) {
                                Circle().fill(p.pageBg).overlay(Circle().strokeBorder(p.cardBorder)).frame(width: 14, height: 14)
                                Circle().fill(p.accent).frame(width: 14, height: 14)
                                Circle().fill(p.statusOk).frame(width: 14, height: 14)
                                Circle().fill(p.chart[1]).frame(width: 14, height: 14)
                            }
                            Label(mode.label, systemImage: mode.symbol).font(Fonts.label).foregroundStyle(theme.palette.textPrimary)
                            Spacer()
                            if theme.mode == mode { Image(systemName: "checkmark.circle.fill").foregroundStyle(theme.palette.accent) }
                        }
                        .padding(Spacing.md)
                        .background(RoundedRectangle(cornerRadius: Spacing.radius).fill(theme.palette.cardBg))
                        .overlay(RoundedRectangle(cornerRadius: Spacing.radius).strokeBorder(theme.mode == mode ? theme.palette.accent : theme.palette.cardBorder, lineWidth: theme.mode == mode ? 2 : 1))
                    }.buttonStyle(PressableStyle())
                }
            }

            SectionHeader("Account")
            VitrosCard {
                VStack(spacing: Spacing.sm) {
                    MetricRow(label: "Name", value: session.user?.name ?? "—")
                    MetricRow(label: "Role", value: session.role.title)
                    if let email = session.user?.email { MetricRow(label: "Email", value: email) }
                }
            }
            Button(role: .destructive) { confirmSignOut = true } label: {
                Label("Sign out", systemImage: "rectangle.portrait.and.arrow.right").frame(maxWidth: .infinity)
            }.buttonStyle(.bordered).tint(theme.palette.statusOut)
            .confirmationDialog("Sign out of VITROS?", isPresented: $confirmSignOut, titleVisibility: .visible) {
                Button("Sign out", role: .destructive) { Task { await session.signOut() } }
            }

            SectionHeader("Connection")
            VitrosCard {
                VStack(alignment: .leading, spacing: Spacing.sm) {
                    MetricRow(label: "Deployment", value: session.deploymentURL?.host() ?? "—")
                    if let last = inventory.lastLoaded { MetricRow(label: "Last sync", value: last.formatted(date: .omitted, time: .standard)) }
                    MetricRow(label: "Parts cached", value: inventory.parts.count.formatted())
                    if editingURL {
                        TextField("https://…convex.cloud", text: $urlDraft).textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL).font(Fonts.mono)
                            .padding(Spacing.sm).background(RoundedRectangle(cornerRadius: 8).fill(theme.palette.inputBg))
                            .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(urlError != nil ? theme.palette.statusOut : .clear))
                        if let urlError { Text(urlError).font(Fonts.caption).foregroundStyle(theme.palette.statusOut) }
                        HStack {
                            Button("Save") {
                                Task {
                                    if let message = await session.connect(urlDraft) { urlError = message } else { urlError = nil; editingURL = false; await session.signOut() }
                                }
                            }.buttonStyle(.borderedProminent)
                            Button("Cancel") { editingURL = false; urlError = nil }.buttonStyle(.bordered)
                        }
                        Text("Changing the deployment signs you out.").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                    } else {
                        Button("Change deployment URL") { urlDraft = session.deploymentURL?.absoluteString ?? ""; editingURL = true }.font(Fonts.caption)
                    }
                }
            }

            SectionHeader("About")
            VitrosCard {
                VStack(spacing: Spacing.sm) {
                    MetricRow(label: "App", value: "VITROS for iOS")
                    MetricRow(label: "Version", value: "\(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0") (\(Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "1"))")
                    MetricRow(label: "Invariants", value: "Ledger-authoritative · No SAP posting · Server RBAC")
                }
            }
        }
    }
}
