import SwiftUI
import VisionKit

/// Live barcode capture via VisionKit's DataScanner. Falls back gracefully when unavailable.
struct BarcodeScannerView: UIViewControllerRepresentable {
    let onScan: (String) -> Void

    static var isSupported: Bool { DataScannerViewController.isSupported && DataScannerViewController.isAvailable }

    func makeCoordinator() -> Coordinator { Coordinator(onScan: onScan) }

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let controller = DataScannerViewController(
            recognizedDataTypes: [.barcode(symbologies: [.code128, .code39, .qr, .dataMatrix, .ean13, .upce, .pdf417, .aztec, .itf14])],
            qualityLevel: .balanced,
            recognizesMultipleItems: false,
            isHighFrameRateTrackingEnabled: true,
            isHighlightingEnabled: true
        )
        controller.delegate = context.coordinator
        return controller
    }

    func updateUIViewController(_ controller: DataScannerViewController, context: Context) {
        if !controller.isScanning { try? controller.startScanning() }
    }

    static func dismantleUIViewController(_ controller: DataScannerViewController, coordinator: Coordinator) {
        controller.stopScanning()
    }

    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        let onScan: (String) -> Void
        private var lastValue: String?
        private var lastTime: Date = .distantPast
        init(onScan: @escaping (String) -> Void) { self.onScan = onScan }

        func dataScanner(_ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            for item in addedItems {
                if case .barcode(let barcode) = item, let value = barcode.payloadStringValue?.trimmingCharacters(in: .whitespacesAndNewlines), !value.isEmpty {
                    // Debounce identical reads within 1.5 s.
                    if value == lastValue, Date().timeIntervalSince(lastTime) < 1.5 { continue }
                    lastValue = value; lastTime = Date()
                    UINotificationFeedbackGenerator().notificationOccurred(.success)
                    onScan(value)
                }
            }
        }
    }
}
