import SwiftUI

/// Mirrors src/pages/inventory/ScanKiosk.tsx. Writes go through `inventoryActions:scanStockTransition`
/// with a fresh correlationId per submit; the server validates, posts to the ledger and stages SAP.
struct ScanKioskView: View {
    @Environment(InventoryStore.self) private var store
    @Environment(ThemeStore.self) private var theme
    var fixedMode: TransactionMode? = nil
    var embedded = false

    @State private var mode: TransactionMode = .out
    @State private var partNumber = ""
    @State private var qty = 1
    @State private var analyzerSerial = ""
    @State private var showCamera = false
    @State private var submitting = false
    @State private var toast: Toast?
    @State private var recent: [Transaction] = []
    @FocusState private var focusPart: Bool

    struct Toast: Identifiable, Equatable { let id = UUID(); let text: String; let ok: Bool }

    private var matched: Part? { store.part(number: partNumber) }
    private var activeMode: TransactionMode { fixedMode ?? mode }
    private var modeGradient: BrandGradient {
        switch activeMode { case .out, .stockout: return .red; case .in, .receive: return .emerald; case .adjust: return .amber }
    }
    private var canSubmit: Bool { !partNumber.trimmingCharacters(in: .whitespaces).isEmpty && (activeMode == .adjust ? qty >= 0 : (activeMode == .stockout || qty > 0)) && !submitting }

    var body: some View {
        Group {
            if embedded { content } else { ScreenScaffold(title: "Scan Kiosk") { content } }
        }
        .sheet(isPresented: $showCamera) { cameraSheet }
        .overlay(alignment: .top) { if let toast { toastView(toast) } }
        .animation(.spring(duration: 0.4, bounce: 0.2), value: toast)
    }

    @ViewBuilder private var content: some View {
        if fixedMode == nil {
            PillSegment(options: [TransactionMode.out, .in, .receive, .adjust, .stockout], selection: $mode) { $0.label }
        }

        VitrosCard(accent: modeGradient) {
            VStack(alignment: .leading, spacing: Spacing.md) {
                HStack(spacing: Spacing.sm) {
                    Image(systemName: "number").foregroundStyle(theme.palette.textMuted)
                    TextField("Part number", text: $partNumber)
                        .textInputAutocapitalization(.characters).autocorrectionDisabled()
                        .font(Font.system(size: 22, weight: .semibold, design: .monospaced))
                        .foregroundStyle(theme.palette.textPrimary)
                        .focused($focusPart)
                        .submitLabel(.done)
                    if !partNumber.isEmpty {
                        Button { partNumber = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(theme.palette.textMuted) }
                    }
                    Button { showCamera = true } label: { GradientIcon(symbol: "barcode.viewfinder", gradient: .indigo, size: 40) }
                        .accessibilityLabel("Scan barcode")
                }
                .padding(Spacing.md)
                .background(RoundedRectangle(cornerRadius: Spacing.radiusSmall).fill(theme.palette.inputBg))

                if let part = matched {
                    HStack(spacing: Spacing.md) {
                        RoundedRectangle(cornerRadius: 2).fill(theme.palette.color(for: part.status)).frame(width: 4, height: 36)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(part.description).font(Fonts.label).foregroundStyle(theme.palette.textPrimary).lineLimit(1)
                            Text("\(part.binLocation.isEmpty ? "No bin" : part.binLocation) · min \(part.minQty) · max \(part.maxQty)").font(Fonts.caption).foregroundStyle(theme.palette.textMuted)
                        }
                        Spacer()
                        VStack(alignment: .trailing, spacing: 2) {
                            Text(part.qoh.formatted()).font(Fonts.kpi.monospacedDigit()).foregroundStyle(theme.palette.textPrimary)
                            StatusBadge(status: part.status)
                        }
                    }
                    .transition(.move(edge: .top).combined(with: .opacity))
                } else if !partNumber.isEmpty, !store.parts.isEmpty {
                    Label("Unknown part — the server will reject it if it does not exist.", systemImage: "questionmark.circle")
                        .font(Fonts.caption).foregroundStyle(theme.palette.statusLow)
                }

                HStack(spacing: Spacing.lg) {
                    Text(activeMode == .adjust ? "Set quantity to" : "Quantity").font(Fonts.label).foregroundStyle(theme.palette.textSecondary)
                    Spacer()
                    Stepper(value: $qty, in: 0...99_999) {
                        Text(qty.formatted()).font(Fonts.kpi.monospacedDigit()).foregroundStyle(theme.palette.textPrimary).frame(minWidth: 56, alignment: .trailing)
                    }
                    .disabled(activeMode == .stockout)
                }

                if activeMode == .out {
                    TextField("Analyzer serial (optional)", text: $analyzerSerial)
                        .textInputAutocapitalization(.characters).autocorrectionDisabled().font(Fonts.mono)
                        .padding(Spacing.md)
                        .background(RoundedRectangle(cornerRadius: Spacing.radiusSmall).fill(theme.palette.inputBg))
                }

                Button(action: submit) {
                    HStack {
                        if submitting { ProgressView().tint(.white) } else { Image(systemName: "checkmark.circle.fill") }
                        Text(submitLabel).font(Fonts.heading)
                    }
                    .frame(maxWidth: .infinity).padding(.vertical, 10)
                    .background(RoundedRectangle(cornerRadius: Spacing.radiusSmall).fill(modeGradient.linear).opacity(canSubmit ? 1 : 0.45))
                    .foregroundStyle(.white)
                }
                .buttonStyle(PressableStyle())
                .disabled(!canSubmit)
                .sensoryFeedback(.success, trigger: toast?.ok == true)
                .sensoryFeedback(.error, trigger: toast?.ok == false)
            }
        }
        .animation(.snappy, value: matched?.id)

        if !recent.isEmpty {
            SectionHeader("This session", subtitle: "\(recent.count) posted")
            VitrosCard(padding: 0) {
                VStack(spacing: 0) { ForEach(recent) { tx in TransactionRow(transaction: tx); Divider().overlay(theme.palette.cardBorder) } }
            }
        }
    }

    private var submitLabel: String {
        switch activeMode {
        case .out: return "Consume \(qty)"
        case .in: return "Stock In \(qty)"
        case .receive: return "Receive \(qty)"
        case .adjust: return "Adjust to \(qty)"
        case .stockout: return "Report Stock-Out"
        }
    }

    private var cameraSheet: some View {
        NavigationStack {
            Group {
                if BarcodeScannerView.isSupported {
                    BarcodeScannerView { value in
                        partNumber = value
                        showCamera = false
                    }
                    .ignoresSafeArea()
                    .overlay(alignment: .bottom) {
                        Text("Align the barcode inside the frame").font(Fonts.caption).foregroundStyle(.white)
                            .padding(10).background(Capsule().fill(.black.opacity(0.55))).padding(.bottom, Spacing.xl)
                    }
                } else {
                    EmptyState(symbol: "camera.metering.unknown", title: "Camera scanning unavailable", message: "This device cannot run the barcode scanner. Enter the part number manually.")
                }
            }
            .navigationTitle("Scan").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { showCamera = false } } }
        }
        .presentationDetents([.large])
    }

    private func toastView(_ toast: Toast) -> some View {
        Label(toast.text, systemImage: toast.ok ? "checkmark.seal.fill" : "exclamationmark.triangle.fill")
            .font(Fonts.label).foregroundStyle(.white)
            .padding(.horizontal, Spacing.lg).padding(.vertical, Spacing.md)
            .background(Capsule().fill((toast.ok ? BrandGradient.emerald : .red).linear).shadow(radius: 12, y: 6))
            .padding(.top, Spacing.sm)
            .transition(.move(edge: .top).combined(with: .opacity))
            .task { try? await Task.sleep(for: .seconds(2.5)); if self.toast == toast { self.toast = nil } }
    }

    private func submit() {
        guard canSubmit else { return }
        submitting = true
        let pn = partNumber.trimmingCharacters(in: .whitespaces).uppercased()
        let before = matched?.qoh ?? 0
        Task {
            do {
                _ = try await store.scan(partNumber: pn, mode: activeMode, qty: activeMode == .stockout ? 0 : qty, analyzerSerial: analyzerSerial)
                let after = store.part(number: pn)?.qoh ?? before
                recent.insert(Transaction(id: UUID().uuidString, timestamp: Date(), user: "", mode: activeMode.rawValue, partNumber: pn, description: matched?.description ?? "", qty: qty, qtyBefore: before, qtyAfter: after, sapStatus: "pending"), at: 0)
                toast = Toast(text: "\(activeMode.label) posted · \(pn)", ok: true)
                partNumber = ""; analyzerSerial = ""; if activeMode != .adjust { qty = 1 }
                focusPart = true
            } catch {
                toast = Toast(text: error.localizedDescription, ok: false)
            }
            submitting = false
        }
    }
}
