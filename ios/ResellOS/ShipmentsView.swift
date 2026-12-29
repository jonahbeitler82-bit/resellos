import SwiftUI

struct ShipmentsView: View {
    @Bindable var store: AppStore
    @State private var isSyncing = false

    private var openShipments: [ShipmentRecord] {
        store.shipments.filter { !$0.delivered }
    }

    private var openOrders: [VintedOrder] {
        (store.vintedLive?.orders ?? []).filter { !($0.dismissed ?? false) }
    }

    var body: some View {
        NavigationStack {
            ZStack {
                Theme.bg.ignoresSafeArea()

                ScrollView {
                    VStack(spacing: 16) {
                        // Vinted Guthaben Card
                        if let bal = store.vintedLive?.api?.balance {
                            let avail = Double(bal.availableCents ?? 0) / 100.0
                            let escrow = Double(bal.escrowCents ?? 0) / 100.0
                            HStack(spacing: 12) {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text("Vinted Verfügbar")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(.secondary)
                                    Text(Formatters.eur(avail))
                                        .font(.title3.weight(.bold))
                                        .foregroundStyle(Theme.green)
                                        .monospacedDigit()
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)

                                Divider().frame(height: 36)

                                VStack(alignment: .leading, spacing: 4) {
                                    Text("Ausstehend (Treuhand)")
                                        .font(.caption.weight(.semibold))
                                        .foregroundStyle(.secondary)
                                    Text(Formatters.eur(escrow))
                                        .font(.title3.weight(.bold))
                                        .foregroundStyle(Theme.cyan)
                                        .monospacedDigit()
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                            }
                            .padding(16)
                            .background(Theme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Theme.border, lineWidth: 1))
                        }

                        // Gekaufte Inventar-Artikel unterwegs (1-Klick Angekommen)
                        let incomingPurchased = store.inventory.filter { $0.status == "purchased" }
                        if !incomingPurchased.isEmpty {
                            VStack(alignment: .leading, spacing: 10) {
                                Text("Gekauft & unterwegs (\(incomingPurchased.count))")
                                    .font(.headline.weight(.bold))
                                    .foregroundStyle(.white)

                                ForEach(incomingPurchased) { item in
                                    HStack(spacing: 12) {
                                        AuthRemoteImage(source: item.primaryImage, size: 50, cornerRadius: 10)
                                        VStack(alignment: .leading, spacing: 3) {
                                            Text(item.title)
                                                .font(.subheadline.weight(.semibold))
                                                .foregroundStyle(.white)
                                                .lineLimit(1)
                                            Text("EK \(Formatters.eur(item.effectiveCost)) · \(Formatters.shortDate(item.purchase_date))")
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                                .monospacedDigit()
                                        }
                                        Spacer(minLength: 4)
                                        Button {
                                            Task { await store.updateStatus(item: item, newStatus: "arrived") }
                                        } label: {
                                            Text("Da!")
                                                .font(.caption.weight(.bold))
                                                .foregroundStyle(.black)
                                                .padding(.horizontal, 12)
                                                .padding(.vertical, 7)
                                                .background(Theme.amber, in: Capsule())
                                        }
                                        .buttonStyle(.plain)
                                    }
                                    .padding(12)
                                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.border, lineWidth: 1))
                                }
                            }
                        }

                        // Vinted Live Bestellungen
                        if !openOrders.isEmpty {
                            VStack(alignment: .leading, spacing: 10) {
                                Text("Vinted Bestellungen (\(openOrders.count))")
                                    .font(.headline.weight(.bold))
                                    .foregroundStyle(.white)

                                ForEach(openOrders.prefix(15)) { order in
                                    HStack(spacing: 12) {
                                        AuthRemoteImage(source: order.image, size: 48, cornerRadius: 10)
                                        VStack(alignment: .leading, spacing: 3) {
                                            Text(order.title)
                                                .font(.subheadline.weight(.semibold))
                                                .foregroundStyle(.white)
                                                .lineLimit(1)
                                            HStack(spacing: 6) {
                                                StatusPill(
                                                    label: order.direction == "sold" ? "Verkauf" : "Kauf",
                                                    color: order.direction == "sold" ? Theme.green : Theme.cyan
                                                )
                                                Text(order.status)
                                                    .font(.caption)
                                                    .foregroundStyle(.secondary)
                                            }
                                        }
                                        Spacer()
                                        if let cents = order.paidCents ?? order.priceCents {
                                            Text(Formatters.eur(Double(cents) / 100.0))
                                                .font(.caption.weight(.bold))
                                                .foregroundStyle(.white)
                                                .monospacedDigit()
                                        }
                                    }
                                    .padding(12)
                                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.border, lineWidth: 1))
                                }
                            }
                        }

                        // Tracking-Sendungen
                        if !openShipments.isEmpty {
                            VStack(alignment: .leading, spacing: 10) {
                                Text("Offene Pakete (\(openShipments.count))")
                                    .font(.headline.weight(.bold))
                                    .foregroundStyle(.white)

                                ForEach(openShipments) { s in
                                    HStack(spacing: 12) {
                                        Image(systemName: "shippingbox.fill")
                                            .font(.title3)
                                            .foregroundStyle(Theme.cyan)
                                            .frame(width: 40, height: 40)
                                            .background(Theme.cyan.opacity(0.14), in: RoundedRectangle(cornerRadius: 10))

                                        VStack(alignment: .leading, spacing: 3) {
                                            Text(s.title)
                                                .font(.subheadline.weight(.semibold))
                                                .foregroundStyle(.white)
                                                .lineLimit(1)
                                            Text("\(s.carrier) · \(s.status_text ?? "Unterwegs")")
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                                .lineLimit(1)
                                        }
                                        Spacer()
                                        Button {
                                            Task {
                                                try? await ResellOSAPI.shared.updateShipment(id: s.id, delivered: true)
                                                if let sh = try? await ResellOSAPI.shared.fetchShipments() {
                                                    store.shipments = sh.shipments
                                                }
                                                store.showToast("Paket als zugestellt markiert")
                                            }
                                        } label: {
                                            Image(systemName: "checkmark.circle")
                                                .font(.title3)
                                                .foregroundStyle(Theme.green)
                                        }
                                        .buttonStyle(.plain)
                                    }
                                    .padding(12)
                                    .background(Theme.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Theme.border, lineWidth: 1))
                                }
                            }
                        }
                    }
                    .padding(16)
                }
                .refreshable {
                    await store.loadAll(silent: true)
                }
            }
            .navigationTitle("Pakete")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        Task {
                            isSyncing = true
                            try? await ResellOSAPI.shared.syncShipments()
                            await store.loadAll(silent: true)
                            isSyncing = false
                            store.showToast("DHL-Tracking aktualisiert")
                        }
                    } label: {
                        if isSyncing {
                            ProgressView()
                        } else {
                            Image(systemName: "arrow.triangle.2.circlepath")
                        }
                    }
                }
            }
        }
    }
}
