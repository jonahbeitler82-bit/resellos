import SwiftUI

struct InventoryView: View {
    @Bindable var store: AppStore

    @State private var filter: InventoryFilter = .active
    @State private var searchText = ""
    @State private var selectedItem: InventoryItem?
    @State private var showAddSheet = false

    private var filteredItems: [InventoryItem] {
        store.inventory.filter { item in
            guard filter.matches(item) else { return false }
            let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            if q.isEmpty { return true }
            return item.title.lowercased().contains(q)
                || (item.brand ?? "").lowercased().contains(q)
                || (item.size ?? "").lowercased().contains(q)
                || (item.color ?? "").lowercased().contains(q)
        }
    }

    var body: some View {
        NavigationStack {
            ZStack {
                Theme.bg.ignoresSafeArea()

                VStack(spacing: 0) {
                    // Filter Chips
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(InventoryFilter.allCases) { f in
                                let count = store.inventory.filter { f.matches($0) }.count
                                let active = filter == f
                                Button {
                                    withAnimation(.easeInOut(duration: 0.18)) {
                                        filter = f
                                    }
                                } label: {
                                    HStack(spacing: 5) {
                                        Text(f.label)
                                        Text("\(count)")
                                            .font(.caption2.weight(.bold))
                                            .monospacedDigit()
                                            .padding(.horizontal, 6)
                                            .padding(.vertical, 2)
                                            .background(active ? Color.black.opacity(0.22) : Color.white.opacity(0.1), in: Capsule())
                                    }
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(active ? .black : .white)
                                    .padding(.horizontal, 12)
                                    .padding(.vertical, 7)
                                    .background(
                                        active ? (f == .sold ? Theme.green : Theme.cyan) : Theme.card,
                                        in: Capsule()
                                    )
                                    .overlay(
                                        Capsule().stroke(active ? Color.clear : Theme.border, lineWidth: 1)
                                    )
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 10)
                    }

                    if filteredItems.isEmpty {
                        Spacer()
                        ContentUnavailableView {
                            Label(
                                filter == .active ? "Kein aktiver Bestand" : "Keine Artikel gefunden",
                                systemImage: filter == .sold ? "checkmark.seal.fill" : "tshirt"
                            )
                        } description: {
                            Text(
                                searchText.isEmpty
                                    ? "In dieser Ansicht sind aktuell keine Artikel."
                                    : "Keine Treffer für „\(searchText)“."
                            )
                        }
                        Spacer()
                    } else {
                        List {
                            ForEach(filteredItems) { item in
                                inventoryRow(item)
                                    .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
                                    .listRowSeparator(.hidden)
                                    .listRowBackground(Color.clear)
                                    .swipeActions(edge: .leading, allowsFullSwipe: true) {
                                        if !item.isSold {
                                            Button {
                                                store.pendingSoldItem = item
                                            } label: {
                                                Label("Sold", systemImage: "eurosign.circle.fill")
                                            }
                                            .tint(Theme.green)
                                        }
                                    }
                                    .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                        Button(role: .destructive) {
                                            Task { await store.deleteItem(item) }
                                        } label: {
                                            Label("Löschen", systemImage: "trash")
                                        }
                                    }
                            }
                        }
                        .listStyle(.plain)
                        .scrollContentBackground(.hidden)
                        .refreshable {
                            await store.refreshDashboardAndInventory()
                        }
                    }
                }
            }
            .navigationTitle("Inventar")
            .searchable(text: $searchText, prompt: "Marke, Titel, Größe …")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showAddSheet = true
                    } label: {
                        Image(systemName: "plus.circle.fill")
                            .font(.title3)
                            .foregroundStyle(Theme.cyan)
                    }
                }
            }
            .sheet(item: $selectedItem) { item in
                ItemDetailSheet(item: item, store: store)
            }
            .sheet(isPresented: $showAddSheet) {
                AddInventorySheet(store: store)
            }
        }
    }

    private func inventoryRow(_ item: InventoryItem) -> some View {
        HStack(spacing: 12) {
            AuthRemoteImage(source: item.primaryImage, size: 60, cornerRadius: 12)

            VStack(alignment: .leading, spacing: 4) {
                Text(item.title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.white)
                    .lineLimit(2)

                if !item.subtitleParts.isEmpty {
                    Text(item.subtitleParts)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }

                HStack(spacing: 8) {
                    StatusPill(label: item.statusLabel, color: item.statusColor)

                    if item.isSold {
                        Text("VK \(Formatters.eur(item.sale_price))")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(.white)
                            .monospacedDigit()
                        if let m = item.margin_eur {
                            Text(Formatters.signedEur(m))
                                .font(.caption.weight(.bold))
                                .foregroundStyle(m >= 0 ? Theme.green : Theme.red)
                                .monospacedDigit()
                        }
                    } else {
                        Text("EK \(Formatters.eur(item.effectiveCost))")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .monospacedDigit()
                        if let lp = item.listing_price, lp > 0 {
                            Text("→ \(Formatters.eur(lp))")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(Theme.cyan)
                                .monospacedDigit()
                        }
                    }
                }
            }

            Spacer(minLength: 4)

            if !item.isSold {
                Button {
                    store.pendingSoldItem = item
                } label: {
                    Text("Sold")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(.black)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 9)
                        .background(Theme.green, in: Capsule())
                }
                .buttonStyle(.plain)
            } else {
                VStack(alignment: .trailing, spacing: 2) {
                    Image(systemName: "checkmark.seal.fill")
                        .foregroundStyle(Theme.green)
                    Text(Formatters.shortDate(item.sale_date))
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                        .monospacedDigit()
                }
            }
        }
        .padding(12)
        .background(Theme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(item.isSold ? Theme.green.opacity(0.25) : Theme.border, lineWidth: 1)
        )
        .contentShape(Rectangle())
        .onTapGesture {
            selectedItem = item
        }
    }
}

// MARK: - Item Detail & Edit Sheet

struct ItemDetailSheet: View {
    let item: InventoryItem
    let store: AppStore

    @Environment(\.dismiss) private var dismiss

    @State private var title: String
    @State private var brand: String
    @State private var size: String
    @State private var status: String
    @State private var purchasePrice: String
    @State private var shippingCost: String
    @State private var listingPrice: String
    @State private var salePrice: String
    @State private var notes: String
    @State private var isSaving = false
    @State private var openURL: URL?
    @State private var showDeleteConfirm = false

    init(item: InventoryItem, store: AppStore) {
        self.item = item
        self.store = store
        _title = State(initialValue: item.title)
        _brand = State(initialValue: item.brand ?? "")
        _size = State(initialValue: item.size ?? "")
        _status = State(initialValue: item.status)
        _purchasePrice = State(initialValue: item.purchase_price.map { String(format: "%.2f", $0).replacingOccurrences(of: ".", with: ",") } ?? "")
        _shippingCost = State(initialValue: item.shipping_cost.map { String(format: "%.2f", $0).replacingOccurrences(of: ".", with: ",") } ?? "")
        _listingPrice = State(initialValue: item.listing_price.map { String(format: "%.2f", $0).replacingOccurrences(of: ".", with: ",") } ?? "")
        _salePrice = State(initialValue: item.sale_price.map { String(format: "%.2f", $0).replacingOccurrences(of: ".", with: ",") } ?? "")
        _notes = State(initialValue: item.notes ?? "")
    }

    var body: some View {
        NavigationStack {
            Form {
                if let img = item.primaryImage {
                    Section {
                        HStack {
                            Spacer()
                            AuthRemoteImage(source: img, size: 150, cornerRadius: 18)
                            Spacer()
                        }
                        .listRowBackground(Color.clear)
                    }
                }

                if !item.isSold {
                    Section {
                        Button {
                            dismiss()
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
                                store.pendingSoldItem = item
                            }
                        } label: {
                            HStack {
                                Spacer()
                                Label("Jetzt als Sold markieren", systemImage: "eurosign.circle.fill")
                                    .font(.headline.weight(.bold))
                                    .foregroundStyle(.black)
                                Spacer()
                            }
                            .padding(.vertical, 6)
                        }
                        .listRowBackground(Theme.green)
                    }
                }

                Section("Artikel") {
                    TextField("Titel", text: $title)
                    TextField("Marke", text: $brand)
                    TextField("Größe", text: $size)
                    Picker("Status", selection: $status) {
                        Text("Gekauft (unterwegs)").tag("purchased")
                        Text("Angekommen").tag("arrived")
                        Text("Online (gelistet)").tag("listed")
                        Text("Sold (verkauft)").tag("sold")
                    }
                }

                Section("Preise (€)") {
                    HStack {
                        Text("Einkaufspreis")
                        Spacer()
                        TextField("0,00", text: $purchasePrice)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                    }
                    HStack {
                        Text("Versand / Gebühren")
                        Spacer()
                        TextField("0,00", text: $shippingCost)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                    }
                    HStack {
                        Text("Listenpreis")
                        Spacer()
                        TextField("0,00", text: $listingPrice)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                    }
                    if status == "sold" || !salePrice.isEmpty {
                        HStack {
                            Text("Verkaufspreis")
                            Spacer()
                            TextField("0,00", text: $salePrice)
                                .keyboardType(.decimalPad)
                                .multilineTextAlignment(.trailing)
                        }
                    }
                }

                Section("Notizen") {
                    TextField("Optionale Notiz …", text: $notes, axis: .vertical)
                        .lineLimit(2...5)
                }

                if let urlStr = item.vinted_url, let url = URL(string: urlStr) {
                    Section {
                        Button {
                            openURL = url
                        } label: {
                            Label("Auf Vinted öffnen", systemImage: "safari")
                        }
                    }
                }

                Section {
                    Button(role: .destructive) {
                        showDeleteConfirm = true
                    } label: {
                        Label("Artikel löschen", systemImage: "trash")
                    }
                }
            }
            .navigationTitle("Artikel-Details")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Schließen") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isSaving ? "…" : "Speichern") {
                        Task { await save() }
                    }
                    .disabled(isSaving || title.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .confirmationDialog("Artikel wirklich löschen?", isPresented: $showDeleteConfirm, titleVisibility: .visible) {
                Button("Löschen", role: .destructive) {
                    Task {
                        await store.deleteItem(item)
                        dismiss()
                    }
                }
                Button("Abbrechen", role: .cancel) {}
            }
            .sheet(item: $openURL) { url in
                SafariSheet(url: url)
            }
        }
    }

    private func save() async {
        isSaving = true
        var fields: [String: Any] = [
            "title": title.trimmingCharacters(in: .whitespacesAndNewlines),
            "brand": brand.trimmingCharacters(in: .whitespacesAndNewlines),
            "size": size.trimmingCharacters(in: .whitespacesAndNewlines),
            "status": status,
            "notes": notes,
            "purchase_price": Formatters.parseDecimal(purchasePrice) ?? 0,
            "shipping_cost": Formatters.parseDecimal(shippingCost) ?? 0,
        ]
        if let lp = Formatters.parseDecimal(listingPrice) {
            fields["listing_price"] = lp
        }
        if let sp = Formatters.parseDecimal(salePrice) {
            fields["sale_price"] = sp
        }
        let ok = await store.saveItemEdits(id: item.id, fields: fields)
        isSaving = false
        if ok { dismiss() }
    }
}

// MARK: - Add Inventory Sheet

struct AddInventorySheet: View {
    let store: AppStore
    @Environment(\.dismiss) private var dismiss

    @State private var title = ""
    @State private var brand = ""
    @State private var size = ""
    @State private var purchasePrice = ""
    @State private var shippingCost = ""
    @State private var listingPrice = ""
    @State private var status = "purchased"
    @State private var isSaving = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Neuer Artikel") {
                    TextField("Titel (z. B. Hollister Zip Hoodie Navy)", text: $title)
                    TextField("Marke (z. B. Hollister)", text: $brand)
                    TextField("Größe (z. B. M)", text: $size)
                    Picker("Status", selection: $status) {
                        Text("Gekauft (unterwegs)").tag("purchased")
                        Text("Angekommen").tag("arrived")
                        Text("Online (gelistet)").tag("listed")
                    }
                }
                Section("Preise (€)") {
                    HStack {
                        Text("Einkaufspreis")
                        Spacer()
                        TextField("15,00", text: $purchasePrice)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                    }
                    HStack {
                        Text("Versand / Käuferschutz")
                        Spacer()
                        TextField("0,00", text: $shippingCost)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                    }
                    HStack {
                        Text("Geplanter Listenpreis")
                        Spacer()
                        TextField("40,00", text: $listingPrice)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                    }
                }
            }
            .navigationTitle("Artikel hinzufügen")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Abbrechen") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isSaving ? "…" : "Speichern") {
                        Task { await create() }
                    }
                    .disabled(isSaving || title.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
    }

    private func create() async {
        isSaving = true
        var fields: [String: Any] = [
            "title": title.trimmingCharacters(in: .whitespacesAndNewlines),
            "brand": brand.trimmingCharacters(in: .whitespacesAndNewlines),
            "size": size.trimmingCharacters(in: .whitespacesAndNewlines),
            "status": status,
            "purchase_price": Formatters.parseDecimal(purchasePrice) ?? 0,
            "shipping_cost": Formatters.parseDecimal(shippingCost) ?? 0,
        ]
        if let lp = Formatters.parseDecimal(listingPrice) {
            fields["listing_price"] = lp
        }
        let ok = await store.createItem(fields: fields)
        isSaving = false
        if ok { dismiss() }
    }
}

extension URL: @retroactive Identifiable {
    public var id: String { absoluteString }
}
