import SwiftUI

/// Mirrors src/pages/RoleLogin.tsx: engineer signs in with initials, superuser with a password.
/// The server resolves identity and issues the role. Nothing here is trusted client-side.
struct RoleLoginView: View {
    @Environment(AuthSession.self) private var session
    @Environment(ThemeStore.self) private var theme
    @State private var initials = ""
    @State private var password = ""
    @State private var showSuperuser = false
    @FocusState private var focus: Field?
    private enum Field { case initials, password }

    var body: some View {
        ScrollView {
            VStack(spacing: Spacing.xl) {
                VStack(spacing: Spacing.md) {
                    BrandMark(size: 72).padding(.top, Spacing.xxl)
                    Text("REM Command Center").font(Fonts.title).foregroundStyle(theme.palette.textPrimary)
                    Text("Dashboard & Scan Kiosk").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                }

                VitrosCard(accent: .indigo) {
                    VStack(alignment: .leading, spacing: Spacing.md) {
                        HStack(spacing: Spacing.md) {
                            GradientIcon(symbol: "person.badge.key.fill", gradient: .indigo, size: 44)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Engineer").font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
                                Text("Employee identity · No password required").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                            }
                        }
                        TextField("Initials", text: $initials)
                            .textInputAutocapitalization(.characters).autocorrectionDisabled()
                            .font(Font.system(size: 28, weight: .bold, design: .rounded)).multilineTextAlignment(.center).tracking(6)
                            .padding(Spacing.md)
                            .background(RoundedRectangle(cornerRadius: Spacing.radiusSmall).fill(theme.palette.inputBg))
                            .focused($focus, equals: .initials)
                            .onChange(of: initials) { _, new in initials = String(new.filter(\.isLetter).prefix(4)) }
                            .onSubmit(signInEngineer)
                            .accessibilityLabel("Employee initials")
                        Button(action: signInEngineer) {
                            Label("Enter as Engineer", systemImage: "arrow.right.circle.fill").font(Fonts.heading).frame(maxWidth: .infinity).padding(.vertical, 6)
                        }
                        .buttonStyle(.borderedProminent).tint(BrandGradient.indigo.start)
                        .disabled(initials.count < 2 || session.isSigningIn)
                    }
                }

                VitrosCard(accent: .amber) {
                    VStack(alignment: .leading, spacing: Spacing.md) {
                        Button { withAnimation(.snappy) { showSuperuser.toggle(); if showSuperuser { focus = .password } } } label: {
                            HStack(spacing: Spacing.md) {
                                GradientIcon(symbol: "crown.fill", gradient: .amber, size: 44)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Superuser").font(Fonts.heading).foregroundStyle(theme.palette.textPrimary)
                                    Text("Full configuration and SAP access").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                                }
                                Spacer()
                                Image(systemName: "chevron.down").rotationEffect(.degrees(showSuperuser ? 180 : 0)).foregroundStyle(theme.palette.textMuted)
                            }
                        }
                        .buttonStyle(.plain)
                        if showSuperuser {
                            SecureField("Password", text: $password)
                                .textContentType(.password)
                                .padding(Spacing.md)
                                .background(RoundedRectangle(cornerRadius: Spacing.radiusSmall).fill(theme.palette.inputBg))
                                .focused($focus, equals: .password)
                                .onSubmit(signInSuperuser)
                            Button(action: signInSuperuser) {
                                Label("Verify & Enter", systemImage: "lock.open.fill").font(Fonts.heading).frame(maxWidth: .infinity).padding(.vertical, 6)
                            }
                            .buttonStyle(.borderedProminent).tint(BrandGradient.amber.start)
                            .disabled(password.isEmpty || session.isSigningIn)
                        }
                    }
                }

                if let error = session.lastError {
                    Label(error, systemImage: "exclamationmark.octagon.fill")
                        .font(Fonts.caption).foregroundStyle(theme.palette.statusOut)
                        .padding(Spacing.md).frame(maxWidth: .infinity, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: Spacing.radiusSmall).fill(theme.palette.statusOut.opacity(0.12)))
                        .transition(.move(edge: .top).combined(with: .opacity))
                }

                if session.isSigningIn { ProgressView("Verifying…").tint(theme.palette.accent).foregroundStyle(theme.palette.textSecondary) }

                VStack(spacing: Spacing.xs) {
                    Text(session.deploymentURL?.host() ?? "")
                        .font(Fonts.mono).foregroundStyle(theme.palette.textMuted)
                    Button("Change deployment…") { Task { await session.resetDeployment() } }
                        .font(Fonts.caption).tint(theme.palette.accent)
                        .accessibilityHint("Returns to the deployment setup screen")
                }.padding(.top, Spacing.lg)
            }
            .padding(.horizontal, Spacing.lg)
            .animation(.snappy, value: session.lastError)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(theme.palette.pageBg.ignoresSafeArea())
    }

    private func signInEngineer() {
        guard initials.count >= 2 else { return }
        Task { await session.signIn(.engineer(initials: initials)) }
    }

    private func signInSuperuser() {
        guard !password.isEmpty else { return }
        Task { await session.signIn(.superuser(secret: password)); password = "" }
    }
}
