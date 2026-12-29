import Foundation
import Observation
import SwiftUI

enum MainTab: String, Hashable {
    case dashboard
    case inventory
    case advisor
    case shipments
    case more
}

@MainActor
@Observable
final class AppStore {
    var selectedTab: MainTab = .dashboard
    var selectedPeriod: String = "30"

    var dashboard: DashboardResponse?
    var inventory: [InventoryItem] = []
    var analyses: [BuyAdvisorAnalysis] = []
    var listings: [ListingRecord] = []
    var shipments: [ShipmentRecord] = []
    var purchasedItems: [InventoryItem] = []
    var vintedLive: VintedLiveResponse?

    var isInitialLoading = true
    var isRefreshing = false
    var connectionError: String?

    var pendingSoldItem: InventoryItem?
    var pendingAdvisorURL: String?

    var toastMessage: String?
    var toastIsError = false
    private var toastTask: Task<Void, Never>?

    var activeInventory: [InventoryItem] {
        inventory.filter { !$0.isSold }
    }

    var soldInventory: [InventoryItem] {
        inventory.filter { $0.isSold }
    }

    func showToast(_ message: String, isError: Bool = false) {
        toastTask?.cancel()
        toastIsError = isError
        withAnimation(.spring(duration: 0.25)) {
            toastMessage = message
        }
        toastTask = Task {
            try? await Task.sleep(for: .seconds(3.2))
            guard !Task.isCancelled else { return }
            withAnimation(.easeOut(duration: 0.2)) {
                toastMessage = nil
            }
        }
    }

    func loadAll(silent: Bool = false) async {
        if !silent { isRefreshing = true }
        defer {
            isInitialLoading = false
            isRefreshing = false
        }

        do {
            async let dashTask = ResellOSAPI.shared.fetchDashboard()
            async let invTask = ResellOSAPI.shared.fetchInventory()
            let (dash, inv) = try await (dashTask, invTask)
            dashboard = dash
            inventory = inv
            connectionError = nil
        } catch {
            connectionError = error.localizedDescription
            if !silent { showToast("Verbindung fehlgeschlagen: \(error.localizedDescription)", isError: true) }
        }

        // Sekundär-Daten parallel nachladen (nicht-blockierend)
        async let advTask = try? ResellOSAPI.shared.fetchAnalyses()
        async let listTask = try? ResellOSAPI.shared.fetchListings()
        async let shipTask = try? ResellOSAPI.shared.fetchShipments()
        async let vlTask = try? ResellOSAPI.shared.fetchVintedLive()

        if let adv = await advTask { analyses = adv }
        if let ls = await listTask { listings = ls }
        if let sh = await shipTask {
            shipments = sh.shipments
            purchasedItems = sh.purchased_items
        }
        if let vl = await vlTask { vintedLive = vl }
    }

    func refreshDashboardAndInventory() async {
        do {
            async let dashTask = ResellOSAPI.shared.fetchDashboard()
            async let invTask = ResellOSAPI.shared.fetchInventory()
            let (dash, inv) = try await (dashTask, invTask)
            dashboard = dash
            inventory = inv
            connectionError = nil
        } catch {
            showToast(error.localizedDescription, isError: true)
        }
    }

    /// Kern-Workflow für Reseller: Artikel als verkauft markieren -> Preis eintragen -> raus aus aktivem Bestand -> Geld aufs Dashboard!
    func markSold(item: InventoryItem, salePrice: Double, saleDate: Date) async -> Bool {
        let dateStr = Formatters.isoDay.string(from: saleDate)
        do {
            let updated = try await ResellOSAPI.shared.markItemSold(id: item.id, salePrice: salePrice, saleDate: dateStr)
            if let idx = inventory.firstIndex(where: { $0.id == updated.id }) {
                inventory[idx] = updated
            } else {
                inventory.insert(updated, at: 0)
            }
            // Dashboard & Shipments sofort im Hintergrund neu berechnen
            await refreshDashboardAndInventory()
            let profitPart = updated.margin_eur.map { " (\(Formatters.signedEur($0)))" } ?? ""
            showToast("Sold für \(Formatters.eur(salePrice))\(profitPart)")
            return true
        } catch {
            showToast("Konnte Verkauf nicht speichern: \(error.localizedDescription)", isError: true)
            return false
        }
    }

    func updateStatus(item: InventoryItem, newStatus: String) async {
        do {
            let updated = try await ResellOSAPI.shared.updateItem(id: item.id, fields: ["status": newStatus])
            if let idx = inventory.firstIndex(where: { $0.id == updated.id }) {
                inventory[idx] = updated
            }
            await refreshDashboardAndInventory()
            showToast("Status geändert: \(updated.statusLabel)")
        } catch {
            showToast(error.localizedDescription, isError: true)
        }
    }

    func saveItemEdits(id: String, fields: [String: Any]) async -> Bool {
        do {
            let updated = try await ResellOSAPI.shared.updateItem(id: id, fields: fields)
            if let idx = inventory.firstIndex(where: { $0.id == updated.id }) {
                inventory[idx] = updated
            }
            await refreshDashboardAndInventory()
            showToast("Artikel gespeichert")
            return true
        } catch {
            showToast(error.localizedDescription, isError: true)
            return false
        }
    }

    func createItem(fields: [String: Any]) async -> Bool {
        do {
            let created = try await ResellOSAPI.shared.createItem(fields: fields)
            inventory.insert(created, at: 0)
            await refreshDashboardAndInventory()
            showToast("Artikel hinzugefügt")
            return true
        } catch {
            showToast(error.localizedDescription, isError: true)
            return false
        }
    }

    func deleteItem(_ item: InventoryItem) async {
        do {
            try await ResellOSAPI.shared.deleteItem(id: item.id)
            inventory.removeAll { $0.id == item.id }
            await refreshDashboardAndInventory()
            showToast("Artikel gelöscht")
        } catch {
            showToast(error.localizedDescription, isError: true)
        }
    }

    func handleDeepLink(_ url: URL) {
        guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return }
        let host = components.host ?? ""
        if host == "buy-advisor" || components.path.contains("buy-advisor") {
            if let vintedUrl = components.queryItems?.first(where: { $0.name == "vintedUrl" })?.value {
                pendingAdvisorURL = vintedUrl
            }
            selectedTab = .advisor
        } else if host == "inventory" {
            selectedTab = .inventory
        } else if host == "shipments" {
            selectedTab = .shipments
        }
    }
}
