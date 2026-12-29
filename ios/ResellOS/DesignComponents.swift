import SwiftUI
import SafariServices

enum Theme {
    static let bg = Color(red: 0.043, green: 0.043, blue: 0.051)
    static let card = Color(red: 0.075, green: 0.075, blue: 0.086)
    static let cardElevated = Color(red: 0.102, green: 0.102, blue: 0.122)
    static let border = Color.white.opacity(0.08)
    static let green = Color(red: 0.188, green: 0.820, blue: 0.345)
    static let cyan = Color(red: 0.063, green: 0.725, blue: 0.506)
    static let amber = Color(red: 1.0, green: 0.70, blue: 0.20)
    static let red = Color(red: 1.0, green: 0.30, blue: 0.28)
}

// MARK: - Authenticated Remote Image

struct AuthRemoteImage: View {
    let source: String?
    var size: CGFloat = 56
    var cornerRadius: CGFloat = 12

    @State private var uiImage: UIImage?

    var body: some View {
        Group {
            if let uiImage {
                Image(uiImage: uiImage)
                    .resizable()
                    .scaledToFill()
            } else {
                ZStack {
                    Theme.cardElevated
                    Image(systemName: "tshirt.fill")
                        .font(.system(size: size * 0.36))
                        .foregroundStyle(.white.opacity(0.25))
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                .stroke(Theme.border, lineWidth: 1)
        )
        .task(id: source) {
            guard let source, !source.isEmpty else {
                uiImage = nil
                return
            }
            if let cached = AuthImageCache.shared.image(for: source) {
                uiImage = cached
                return
            }
            uiImage = await AuthImageCache.shared.load(source)
        }
    }
}

// MARK: - Status Pill

struct StatusPill: View {
    let label: String
    let color: Color

    var body: some View {
        Text(label)
            .font(.system(size: 11, weight: .bold))
            .foregroundStyle(color)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(color.opacity(0.16), in: Capsule())
    }
}

// MARK: - 1-Tap Mark Sold Sheet

struct MarkSoldSheet: View {
    let item: InventoryItem
    let store: AppStore

    @Environment(\.dismiss) private var dismiss
    @FocusState private var priceFocused: Bool

    @State private var priceText: String = ""
    @State private var saleDate: Date = Date()
    @State private var isSaving = false
    @State private var saveSuccessTrigger = false

    private var parsedPrice: Double? {
        Formatters.parseDecimal(priceText)
    }

    private var previewProfit: Double? {
        guard let price = parsedPrice else { return nil }
        return price - item.effectiveCost
    }

    private var previewMarginPct: Double? {
        guard let price = parsedPrice, price > 0, let profit = previewProfit else { return nil }
        return (profit / price) * 100
    }

    var body: some View {
        NavigationStack {
            ZStack {
                Theme.bg.ignoresSafeArea()

                ScrollView {
                    VStack(spacing: 18) {
                        // Artikel-Vorschau
                        HStack(spacing: 14) {
                            AuthRemoteImage(source: item.primaryImage, size: 64, cornerRadius: 14)
                            VStack(alignment: .leading, spacing: 4) {
                                Text(item.title)
                                    .font(.headline)
                                    .foregroundStyle(.white)
                                    .lineLimit(2)
                                if !item.subtitleParts.isEmpty {
                                    Text(item.subtitleParts)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                HStack(spacing: 10) {
                                    Text("Einkauf: \(Formatters.eur(item.effectiveCost))")
                                        .font(.caption.weight(.medium))
                                        .foregroundStyle(.white.opacity(0.75))
                                        .monospacedDigit()
                                    if let lp = item.listing_price, lp > 0 {
                                        Text("Inseriert: \(Formatters.eur(lp))")
                                            .font(.caption.weight(.medium))
                                            .foregroundStyle(Theme.cyan)
                                            .monospacedDigit()
                                    }
                                }
                            }
                            Spacer(minLength: 0)
                        }
                        .padding(14)
                        .background(Theme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 16, style: .continuous)
                                .stroke(Theme.border, lineWidth: 1)
                        )

                        // Großes Verkaufspreis-Feld
                        VStack(alignment: .leading, spacing: 10) {
                            Text("FÜR WIE VIEL VERKAUFT?")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(.secondary)

                            HStack(alignment: .firstTextBaseline, spacing: 8) {
                                TextField("0,00", text: $priceText)
                                    .keyboardType(.decimalPad)
                                    .focused($priceFocused)
                                    .font(.system(size: 40, weight: .bold, design: .rounded))
                                    .foregroundStyle(.white)
                                    .monospacedDigit()
                                Text("€")
                                    .font(.system(size: 30, weight: .bold, design: .rounded))
                                    .foregroundStyle(.secondary)
                            }
                            .padding(.horizontal, 16)
                            .padding(.vertical, 14)
                            .background(Theme.cardElevated, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: 16, style: .continuous)
                                    .stroke(Theme.green.opacity(priceFocused ? 0.8 : 0.25), lineWidth: 1.5)
                            )

                            // Schnellwahl-Chips falls Listenpreis da ist
                            if let lp = item.listing_price, lp > 0 {
                                HStack(spacing: 8) {
                                    quickPriceChip(label: "Listenpreis", value: lp)
                                    quickPriceChip(label: "-10 %", value: (lp * 0.9).rounded())
                                    quickPriceChip(label: "-20 %", value: (lp * 0.8).rounded())
                                }
                            }
                        }

                        // Live Gewinn-Berechnung
                        if let profit = previewProfit {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Dein Gewinn")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(.secondary)
                                    Text(Formatters.signedEur(profit))
                                        .font(.title2.weight(.bold))
                                        .foregroundStyle(profit >= 0 ? Theme.green : Theme.red)
                                        .monospacedDigit()
                                }
                                Spacer()
                                if let pct = previewMarginPct {
                                    VStack(alignment: .trailing, spacing: 2) {
                                        Text("Marge")
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(.secondary)
                                        Text("\(Int(pct.rounded())) %")
                                            .font(.title3.weight(.bold))
                                            .foregroundStyle(profit >= 0 ? Theme.green : Theme.red)
                                            .monospacedDigit()
                                    }
                                }
                            }
                            .padding(14)
                            .background(
                                (profit >= 0 ? Theme.green : Theme.red).opacity(0.12),
                                in: RoundedRectangle(cornerRadius: 14, style: .continuous)
                            )
                            .overlay(
                                RoundedRectangle(cornerRadius: 14, style: .continuous)
                                    .stroke((profit >= 0 ? Theme.green : Theme.red).opacity(0.35), lineWidth: 1)
                            )
                        }

                        // Verkaufsdatum
                        DatePicker("Verkaufsdatum", selection: $saleDate, displayedComponents: .date)
                            .datePickerStyle(.compact)
                            .tint(Theme.green)
                            .padding(14)
                            .background(Theme.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))

                        // Speichern Button
                        Button {
                            Task { await submitSale() }
                        } label: {
                            HStack(spacing: 8) {
                                if isSaving {
                                    ProgressView().tint(.black)
                                } else {
                                    Image(systemName: "checkmark.circle.fill")
                                        .font(.title3)
                                }
                                Text(isSaving ? "Speichere Verkauf …" : "Als Sold speichern")
                                    .font(.headline.weight(.bold))
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 16)
                            .foregroundStyle(.black)
                            .background(
                                (parsedPrice ?? -1) >= 0 ? Theme.green : Color.gray.opacity(0.4),
                                in: RoundedRectangle(cornerRadius: 16, style: .continuous)
                            )
                        }
                        .disabled(isSaving || parsedPrice == nil || (parsedPrice ?? -1) < 0)
                    }
                    .padding(16)
                }
            }
            .navigationTitle("Als verkauft markieren")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Abbrechen") { dismiss() }
                }
            }
            .sensoryFeedback(.success, trigger: saveSuccessTrigger)
            .onAppear {
                if let sp = item.sale_price, sp > 0 {
                    priceText = formatEditablePrice(sp)
                } else if let lp = item.listing_price, lp > 0 {
                    priceText = formatEditablePrice(lp)
                }
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                    priceFocused = true
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }

    private func quickPriceChip(label: String, value: Double) -> some View {
        Button {
            priceText = formatEditablePrice(value)
        } label: {
            Text("\(label) (\(Int(value)) €)")
                .font(.caption.weight(.semibold))
                .foregroundStyle(.white)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(Theme.card, in: Capsule())
                .overlay(Capsule().stroke(Theme.border, lineWidth: 1))
        }
    }

    private func formatEditablePrice(_ value: Double) -> String {
        if value.truncatingRemainder(dividingBy: 1) == 0 {
            return String(Int(value))
        }
        return String(format: "%.2f", value).replacingOccurrences(of: ".", with: ",")
    }

    private func submitSale() async {
        guard let price = parsedPrice, price >= 0 else { return }
        isSaving = true
        let ok = await store.markSold(item: item, salePrice: price, saleDate: saleDate)
        isSaving = false
        if ok {
            saveSuccessTrigger.toggle()
            dismiss()
        }
    }
}

// MARK: - Safari View Wrapper

struct SafariSheet: UIViewControllerRepresentable {
    let url: URL

    func makeUIViewController(context: Context) -> SFSafariViewController {
        let vc = SFSafariViewController(url: url)
        vc.preferredControlTintColor = UIColor(Theme.cyan)
        return vc
    }

    func updateUIViewController(_ uiViewController: SFSafariViewController, context: Context) {}
}
