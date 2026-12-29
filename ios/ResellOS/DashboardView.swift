import SwiftUI

struct DashboardView: View {
    @Bindable var store: AppStore

    private let periods: [(id: String, label: String)] = [
        ("7", "7T"),
        ("30", "30T"),
        ("60", "60T"),
        ("90", "90T"),
        ("all", "Gesamt"),
    ]

    var body: some View {
        NavigationStack {
            ZStack {
                Theme.bg.ignoresSafeArea()

                ScrollView {
                    VStack(spacing: 16) {
                        // Zeitraum-Picker
                        Picker("Zeitraum", selection: $store.selectedPeriod) {
                            ForEach(periods, id: \.id) { p in
                                Text(p.label).tag(p.id)
                            }
                        }
                        .pickerStyle(.segmented)

                        if let dash = store.dashboard {
                            let kpi = dash.kpi(for: store.selectedPeriod)

                            // 2x2 KPI Grid
                            LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                                kpiCard(
                                    title: "Einnahmen",
                                    value: Formatters.eur(kpi.income),
                                    sub: "\(kpi.sales_count) Verkäufe",
                                    accent: Theme.green,
                                    symbol: "arrow.up.right.circle.fill"
                                )
                                kpiCard(
                                    title: "Ausgaben",
                                    value: Formatters.eur(kpi.expenses),
                                    sub: "\(kpi.purchases_count) Einkäufe",
                                    accent: Theme.amber,
                                    symbol: "cart.fill"
                                )
                                kpiCard(
                                    title: "Gewinn",
                                    value: Formatters.signedEur(kpi.profit),
                                    sub: store.selectedPeriod == "all" ? "Gesamt" : "Letzte \(store.selectedPeriod) Tage",
                                    accent: kpi.profit >= 0 ? Theme.green : Theme.red,
                                    symbol: "chart.line.uptrend.xyaxis"
                                )
                                kpiCard(
                                    title: "Ø Marge",
                                    value: Formatters.eur(dash.margin_summary.avg_margin_eur),
                                    sub: "\(Int(dash.margin_summary.avg_margin_pct.rounded())) % pro Artikel",
                                    accent: Theme.cyan,
                                    symbol: "percent"
                                )
                            }

                            // Monatsziel Card
                            VStack(alignment: .leading, spacing: 10) {
                                HStack {
                                    Label("Monatsziel", systemImage: "target")
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(.white)
                                    Spacer()
                                    Text("\(dash.monthly_goal.percentage) %")
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(Theme.cyan)
                                        .monospacedDigit()
                                }

                                GeometryReader { geo in
                                    ZStack(alignment: .leading) {
                                        Capsule().fill(Color.white.opacity(0.08))
                                        Capsule()
                                            .fill(LinearGradient(colors: [Theme.cyan, Theme.green], startPoint: .leading, endPoint: .trailing))
                                            .frame(width: max(8, geo.size.width * CGFloat(min(100, max(0, dash.monthly_goal.percentage))) / 100.0))
                                    }
                                }
                                .frame(height: 10)

                                HStack {
                                    Text("\(Formatters.eur(dash.monthly_goal.current)) von \(Formatters.eur(dash.monthly_goal.target))")
                                        .font(.caption.weight(.medium))
                                        .foregroundStyle(.secondary)
                                        .monospacedDigit()
                                    Spacer()
                                    Text("\(dash.monthly_goal.sales_count) Verkäufe")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(.white.opacity(0.75))
                                }
                            }
                            .padding(16)
                            .background(Theme.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Theme.border, lineWidth: 1))

                            // Lagerbestand Card
                            HStack(spacing: 12) {
                                statColumn(title: "Aktiv im Lager", value: "\(dash.stock_summary.count)", color: .white)
                                Divider().frame(height: 34)
                                statColumn(title: "Einkaufswert", value: Formatters.eur(dash.stock_summary.invested_cost), color: Theme.amber)
                                Divider().frame(height: 34)
                                statColumn(title: "Potenzial", value: Formatters.eur(dash.stock_summary.potential_revenue), color: Theme.green)
                            }
                            .padding(14)
                            .background(Theme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Theme.border, lineWidth: 1))
                        }

                        // Schnell als Sold markieren (aktive Artikel)
                        let quickItems = store.activeInventory.sorted { a, b in
                            let rank: (String) -> Int = { $0 == "listed" ? 0 : ($0 == "arrived" ? 1 : 2) }
                            return rank(a.status) < rank(b.status)
                        }

                        if !quickItems.isEmpty {
                            VStack(alignment: .leading, spacing: 10) {
                                HStack {
                                    Text("Schnell als Sold markieren")
                                        .font(.headline.weight(.bold))
                                        .foregroundStyle(.white)
                                    Spacer()
                                    Button("Alle (\(quickItems.count))") {
                                        store.selectedTab = .inventory
                                    }
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(Theme.cyan)
                                }

                                VStack(spacing: 10) {
                                    ForEach(quickItems.prefix(6)) { item in
                                        HStack(spacing: 12) {
                                            AuthRemoteImage(source: item.primaryImage, size: 52, cornerRadius: 12)

                                            VStack(alignment: .leading, spacing: 3) {
                                                Text(item.title)
                                                    .font(.subheadline.weight(.semibold))
                                                    .foregroundStyle(.white)
                                                    .lineLimit(1)
                                                HStack(spacing: 6) {
                                                    StatusPill(label: item.statusLabel, color: item.statusColor)
                                                    Text("EK \(Formatters.eur(item.effectiveCost))")
                                                        .font(.caption)
                                                        .foregroundStyle(.secondary)
                                                        .monospacedDigit()
                                                }
                                            }

                                            Spacer(minLength: 4)

                                            Button {
                                                store.pendingSoldItem = item
                                            } label: {
                                                Text("Sold")
                                                    .font(.subheadline.weight(.bold))
                                                    .foregroundStyle(.black)
                                                    .padding(.horizontal, 14)
                                                    .padding(.vertical, 8)
                                                    .background(Theme.green, in: Capsule())
                                            }
                                            .buttonStyle(.plain)
                                        }
                                        .padding(12)
                                        .background(Theme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                                        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Theme.border, lineWidth: 1))
                                    }
                                }
                            }
                        }

                        // Top Marken
                        if let brands = store.dashboard?.top_brands, !brands.isEmpty {
                            VStack(alignment: .leading, spacing: 10) {
                                Text("Top Marken")
                                    .font(.headline.weight(.bold))
                                    .foregroundStyle(.white)

                                VStack(spacing: 0) {
                                    ForEach(Array(brands.enumerated()), id: \.element.id) { idx, b in
                                        HStack {
                                            Text(b.brand)
                                                .font(.subheadline.weight(.semibold))
                                                .foregroundStyle(.white)
                                            Text("(\(b.count)×)")
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                            Spacer()
                                            VStack(alignment: .trailing, spacing: 1) {
                                                Text(Formatters.signedEur(b.profit))
                                                    .font(.subheadline.weight(.bold))
                                                    .foregroundStyle(b.profit >= 0 ? Theme.green : Theme.red)
                                                    .monospacedDigit()
                                                Text("Umsatz \(Formatters.eur(b.revenue))")
                                                    .font(.caption2)
                                                    .foregroundStyle(.secondary)
                                                    .monospacedDigit()
                                            }
                                        }
                                        .padding(.vertical, 10)
                                        .padding(.horizontal, 14)

                                        if idx < brands.count - 1 {
                                            Divider().padding(.leading, 14)
                                        }
                                    }
                                }
                                .background(Theme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Theme.border, lineWidth: 1))
                            }
                        }
                    }
                    .padding(16)
                }
                .refreshable {
                    await store.loadAll(silent: true)
                }
            }
            .navigationTitle("ResellOS")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        Task { await store.loadAll() }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                    }
                }
            }
        }
    }

    private func kpiCard(title: String, value: String, sub: String, accent: Color, symbol: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(title)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                Spacer()
                Image(systemName: symbol)
                    .font(.subheadline)
                    .foregroundStyle(accent)
            }
            Text(value)
                .font(.title3.weight(.bold))
                .foregroundStyle(.white)
                .monospacedDigit()
                .minimumScaleFactor(0.75)
                .lineLimit(1)
            Text(sub)
                .font(.caption2)
                .foregroundStyle(.secondary)
                .lineLimit(1)
        }
        .padding(14)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Theme.border, lineWidth: 1))
    }

    private func statColumn(title: String, value: String, color: Color) -> some View {
        VStack(spacing: 4) {
            Text(title)
                .font(.caption2.weight(.medium))
                .foregroundStyle(.secondary)
            Text(value)
                .font(.subheadline.weight(.bold))
                .foregroundStyle(color)
                .monospacedDigit()
        }
        .frame(maxWidth: .infinity)
    }
}
