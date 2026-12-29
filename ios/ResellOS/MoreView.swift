import SwiftUI
import UIKit

struct MoreView: View {
    @Bindable var store: AppStore
    @State private var webURL: URL?

    var body: some View {
        NavigationStack {
            ZStack {
                Theme.bg.ignoresSafeArea()

                List {
                    Section("Listings & Tools") {
                        NavigationLink {
                            ListingsListView(store: store)
                        } label: {
                            Label {
                                HStack {
                                    Text("Gespeicherte Listings")
                                    Spacer()
                                    Text("\(store.listings.count)")
                                        .foregroundStyle(.secondary)
                                        .monospacedDigit()
                                }
                            } icon: {
                                Image(systemName: "tag.fill").foregroundStyle(Theme.cyan)
                            }
                        }

                        Button {
                            webURL = URL(string: ServerConfig.baseURLString)
                        } label: {
                            Label("Web-Vollansicht öffnen (Studio-Fotos, Relister, Excel)", systemImage: "safari.fill")
                                .foregroundStyle(.white)
                        }
                    }

                    Section("Cloud-Server") {
                        HStack {
                            Label("Hetzner Cloud", systemImage: "server.rack")
                            Spacer()
                            Text(store.connectionError == nil ? "Verbunden" : "Fehler")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(store.connectionError == nil ? Theme.green : Theme.red)
                        }
                        HStack {
                            Text("Aktiver Bestand")
                            Spacer()
                            Text("\(store.activeInventory.count) Artikel")
                                .foregroundStyle(.secondary)
                                .monospacedDigit()
                        }
                        HStack {
                            Text("Verkauft (Sold)")
                            Spacer()
                            Text("\(store.soldInventory.count) Artikel")
                                .foregroundStyle(Theme.green)
                                .monospacedDigit()
                        }
                        Button {
                            Task {
                                await store.loadAll()
                                store.showToast("Alle Daten synchronisiert")
                            }
                        } label: {
                            Label("Alles neu laden", systemImage: "arrow.clockwise")
                        }
                    }
                }
                .scrollContentBackground(.hidden)
            }
            .navigationTitle("Mehr")
            .sheet(item: $webURL) { url in
                SafariSheet(url: url)
            }
        }
    }
}

struct ListingsListView: View {
    @Bindable var store: AppStore

    var body: some View {
        ZStack {
            Theme.bg.ignoresSafeArea()

            if store.listings.isEmpty {
                ContentUnavailableView("Keine Listings", systemImage: "tag")
            } else {
                List {
                    ForEach(store.listings) { listing in
                        VStack(alignment: .leading, spacing: 10) {
                            HStack(spacing: 12) {
                                AuthRemoteImage(source: listing.images?.first, size: 54, cornerRadius: 12)
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(listing.title)
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(.white)
                                        .lineLimit(2)
                                    Text(Formatters.eur(listing.price))
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(Theme.green)
                                        .monospacedDigit()
                                }
                                Spacer()
                            }

                            HStack(spacing: 8) {
                                Button {
                                    UIPasteboard.general.string = listing.title
                                    store.showToast("Titel kopiert")
                                } label: {
                                    Label("Titel", systemImage: "doc.on.doc")
                                        .font(.caption.weight(.semibold))
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 6)
                                        .background(Theme.cardElevated, in: Capsule())
                                }
                                .buttonStyle(.plain)

                                Button {
                                    UIPasteboard.general.string = listing.description
                                    store.showToast("Beschreibung kopiert")
                                } label: {
                                    Label("Text", systemImage: "text.alignleft")
                                        .font(.caption.weight(.semibold))
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 6)
                                        .background(Theme.cardElevated, in: Capsule())
                                }
                                .buttonStyle(.plain)

                                Spacer()

                                if listing.status != "published" {
                                    Button {
                                        Task {
                                            try? await ResellOSAPI.shared.markListingListed(id: listing.id)
                                            await store.loadAll(silent: true)
                                            store.showToast("Als Online markiert")
                                        }
                                    } label: {
                                        Text("Online")
                                            .font(.caption.weight(.bold))
                                            .foregroundStyle(.black)
                                            .padding(.horizontal, 10)
                                            .padding(.vertical, 6)
                                            .background(Theme.cyan, in: Capsule())
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                        }
                        .padding(12)
                        .background(Theme.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Theme.border, lineWidth: 1))
                        .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
                        .listRowSeparator(.hidden)
                        .listRowBackground(Color.clear)
                    }
                }
                .listStyle(.plain)
                .scrollContentBackground(.hidden)
                .refreshable {
                    if let ls = try? await ResellOSAPI.shared.fetchListings() {
                        store.listings = ls
                    }
                }
            }
        }
        .navigationTitle("Listings")
        .navigationBarTitleDisplayMode(.inline)
    }
}
