import SwiftUI
import UIKit

struct BuyAdvisorView: View {
    @Bindable var store: AppStore

    @State private var vintedURL = ""
    @State private var manualTitle = ""
    @State private var manualPrice = ""
    @State private var isAnalyzing = false
    @State private var activeResult: BuyAdvisorAnalysis?

    var body: some View {
        NavigationStack {
            ZStack {
                Theme.bg.ignoresSafeArea()

                ScrollView {
                    VStack(spacing: 16) {
                        // Vinted-Link Eingabe
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Vinted-Link prüfen")
                                .font(.headline.weight(.bold))
                                .foregroundStyle(.white)

                            HStack(spacing: 8) {
                                TextField("https://www.vinted.de/items/...", text: $vintedURL)
                                    .textInputAutocapitalization(.never)
                                    .autocorrectionDisabled()
                                    .padding(12)
                                    .background(Theme.cardElevated, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                                    .foregroundStyle(.white)

                                Button {
                                    if let clip = UIPasteboard.general.string {
                                        vintedURL = clip.trimmingCharacters(in: .whitespacesAndNewlines)
                                        if vintedURL.contains("vinted.") {
                                            Task { await analyzeFromURL(vintedURL) }
                                        }
                                    }
                                } label: {
                                    Image(systemName: "doc.on.clipboard.fill")
                                        .font(.title3)
                                        .foregroundStyle(.black)
                                        .padding(11)
                                        .background(Theme.cyan, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                                }
                            }

                            Button {
                                Task { await analyzeFromURL(vintedURL) }
                            } label: {
                                HStack(spacing: 8) {
                                    if isAnalyzing {
                                        ProgressView().tint(.black)
                                    } else {
                                        Image(systemName: "sparkles")
                                    }
                                    Text(isAnalyzing ? "Analysiere Deal …" : "Link analysieren")
                                        .font(.subheadline.weight(.bold))
                                }
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 13)
                                .foregroundStyle(.black)
                                .background(
                                    vintedURL.trimmingCharacters(in: .whitespaces).isEmpty ? Color.gray.opacity(0.35) : Theme.cyan,
                                    in: RoundedRectangle(cornerRadius: 14, style: .continuous)
                                )
                            }
                            .disabled(isAnalyzing || vintedURL.trimmingCharacters(in: .whitespaces).isEmpty)
                        }
                        .padding(16)
                        .background(Theme.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Theme.border, lineWidth: 1))

                        // Oder manuell prüfen
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Schnell-Check ohne Link")
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(.white)

                            HStack(spacing: 8) {
                                TextField("z. B. Carhartt Hoodie L", text: $manualTitle)
                                    .padding(11)
                                    .background(Theme.cardElevated, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                                    .foregroundStyle(.white)

                                TextField("€", text: $manualPrice)
                                    .keyboardType(.decimalPad)
                                    .frame(width: 76)
                                    .padding(11)
                                    .background(Theme.cardElevated, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                                    .foregroundStyle(.white)
                                    .multilineTextAlignment(.trailing)
                            }

                            Button {
                                Task { await analyzeManual() }
                            } label: {
                                Text("Deal berechnen")
                                    .font(.subheadline.weight(.semibold))
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 11)
                                    .foregroundStyle(.white)
                                    .background(Theme.cardElevated, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                                    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.border, lineWidth: 1))
                            }
                            .disabled(isAnalyzing || manualTitle.trimmingCharacters(in: .whitespaces).isEmpty)
                        }
                        .padding(14)
                        .background(Theme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Theme.border, lineWidth: 1))

                        // Aktives Ergebnis
                        if let result = activeResult ?? store.analyses.first {
                            resultCard(result)
                        }

                        // Letzte Analysen
                        if store.analyses.count > 1 {
                            VStack(alignment: .leading, spacing: 10) {
                                Text("Letzte Analysen")
                                    .font(.headline.weight(.bold))
                                    .foregroundStyle(.white)

                                ForEach(store.analyses) { analysis in
                                    HStack(spacing: 12) {
                                        AuthRemoteImage(source: analysis.images?.first, size: 46, cornerRadius: 10)
                                        VStack(alignment: .leading, spacing: 3) {
                                            Text(analysis.title)
                                                .font(.subheadline.weight(.semibold))
                                                .foregroundStyle(.white)
                                                .lineLimit(1)
                                            HStack(spacing: 8) {
                                                StatusPill(label: analysis.verdictTitle, color: analysis.verdictColor)
                                                Text("Gewinn \(Formatters.signedEur(analysis.estimated_profit))")
                                                    .font(.caption.weight(.semibold))
                                                    .foregroundStyle(.secondary)
                                                    .monospacedDigit()
                                            }
                                        }
                                        Spacer()
                                        Image(systemName: "chevron.right")
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                    }
                                    .padding(12)
                                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.border, lineWidth: 1))
                                    .contentShape(Rectangle())
                                    .onTapGesture {
                                        withAnimation { activeResult = analysis }
                                    }
                                }
                            }
                        }
                    }
                    .padding(16)
                }
                .refreshable {
                    if let adv = try? await ResellOSAPI.shared.fetchAnalyses() {
                        store.analyses = adv
                    }
                }
            }
            .navigationTitle("Buy Advisor")
            .onChange(of: store.pendingAdvisorURL) { _, incoming in
                guard let incoming, !incoming.isEmpty else { return }
                vintedURL = incoming
                store.pendingAdvisorURL = nil
                Task { await analyzeFromURL(incoming) }
            }
        }
    }

    private func resultCard(_ r: BuyAdvisorAnalysis) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 12) {
                AuthRemoteImage(source: r.images?.first, size: 58, cornerRadius: 12)
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        StatusPill(label: r.verdictTitle, color: r.verdictColor)
                        Text("\(r.confidence)% sicher")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(.secondary)
                            .monospacedDigit()
                    }
                    Text(r.title)
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(.white)
                        .lineLimit(2)
                }
            }

            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                metricBox("Wiederverkauf", Formatters.eur(r.estimated_resale), .white)
                metricBox("Max. Kaufpreis", Formatters.eur(r.max_buy_price), Theme.cyan)
                metricBox("Gewinn", Formatters.signedEur(r.estimated_profit), r.estimated_profit >= 0 ? Theme.green : Theme.red)
            }

            HStack {
                Text("Fast Sale: \(Formatters.eur(r.fast_sale_price))")
                Spacer()
                Text("Max Profit: \(Formatters.eur(r.max_profit_price))")
            }
            .font(.caption.weight(.medium))
            .foregroundStyle(.secondary)
            .monospacedDigit()

            if let reasons = r.reasons, !reasons.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Gründe")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(Theme.green)
                    ForEach(reasons, id: \.self) { reason in
                        Text("• \(reason)")
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.9))
                    }
                }
            }

            if let risks = r.risks, !risks.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Risiken")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(Theme.amber)
                    ForEach(risks, id: \.self) { risk in
                        Text("• \(risk)")
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.82))
                    }
                }
            }
        }
        .padding(16)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(r.verdictColor.opacity(0.45), lineWidth: 1.5)
        )
    }

    private func metricBox(_ title: String, _ value: String, _ color: Color) -> some View {
        VStack(spacing: 3) {
            Text(title)
                .font(.caption2)
                .foregroundStyle(.secondary)
                .lineLimit(1)
            Text(value)
                .font(.subheadline.weight(.bold))
                .foregroundStyle(color)
                .monospacedDigit()
                .minimumScaleFactor(0.8)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
        .background(Theme.cardElevated, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    private func analyzeFromURL(_ raw: String) async {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        isAnalyzing = true
        defer { isAnalyzing = false }
        do {
            let parsed = try await ResellOSAPI.shared.parseVintedURL(trimmed)
            var payload: [String: Any] = [
                "vinted_url": trimmed,
                "context": "iOS App",
                "title": parsed.title ?? "Vinted Artikel",
            ]
            if let b = parsed.brand { payload["brand"] = b }
            if let s = parsed.size { payload["size"] = s }
            if let c = parsed.condition { payload["condition"] = c }
            if let col = parsed.color { payload["color"] = col }
            if let p = parsed.price { payload["asking_price"] = p }
            if let d = parsed.description { payload["description"] = d }
            if let imgs = parsed.images { payload["images"] = imgs }

            let analysis = try await ResellOSAPI.shared.runBuyAdvisor(fields: payload)
            activeResult = analysis
            store.analyses.insert(analysis, at: 0)
            store.showToast("Deal geprüft: \(analysis.verdictTitle)")
        } catch {
            store.showToast("Analyse fehlgeschlagen: \(error.localizedDescription)", isError: true)
        }
    }

    private func analyzeManual() async {
        let title = manualTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !title.isEmpty else { return }
        isAnalyzing = true
        defer { isAnalyzing = false }
        do {
            var payload: [String: Any] = [
                "title": title,
                "context": "iOS App · Manuell",
            ]
            if let p = Formatters.parseDecimal(manualPrice) {
                payload["asking_price"] = p
            }
            let analysis = try await ResellOSAPI.shared.runBuyAdvisor(fields: payload)
            activeResult = analysis
            store.analyses.insert(analysis, at: 0)
            store.showToast("Deal geprüft: \(analysis.verdictTitle)")
        } catch {
            store.showToast("Analyse fehlgeschlagen: \(error.localizedDescription)", isError: true)
        }
    }
}
