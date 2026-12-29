import Foundation
import SwiftUI

// MARK: - Formatting Helpers

enum Formatters {
    static let eurFormatter: NumberFormatter = {
        let f = NumberFormatter()
        f.numberStyle = .currency
        f.currencyCode = "EUR"
        f.locale = Locale(identifier: "de_DE")
        f.minimumFractionDigits = 2
        f.maximumFractionDigits = 2
        return f
    }()

    static let isoDay: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static let deDay: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "de_DE")
        f.dateFormat = "dd.MM.yyyy"
        return f
    }()

    static func eur(_ value: Double?) -> String {
        guard let value, !value.isNaN, !value.isInfinite else { return "—" }
        return eurFormatter.string(from: NSNumber(value: value)) ?? String(format: "%.2f €", value)
    }

    static func signedEur(_ value: Double?) -> String {
        guard let value, !value.isNaN, !value.isInfinite else { return "—" }
        let formatted = eur(abs(value))
        if value > 0.004 { return "+\(formatted)" }
        if value < -0.004 { return "-\(formatted)" }
        return formatted
    }

    static func shortDate(_ iso: String?) -> String {
        guard let iso, !iso.isEmpty else { return "—" }
        let prefix = String(iso.prefix(10))
        if let d = isoDay.date(from: prefix) {
            return deDay.string(from: d)
        }
        return prefix
    }

    static func parseDecimal(_ raw: String) -> Double? {
        let cleaned = raw
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "€", with: "")
            .replacingOccurrences(of: " ", with: "")
            .replacingOccurrences(of: ",", with: ".")
        return Double(cleaned)
    }
}

// MARK: - Dashboard

struct DashboardResponse: Codable, Sendable {
    let kpis: [String: PeriodKPI]
    let monthly_goal: MonthlyGoal
    let margin_summary: MarginSummary
    let stock_summary: StockSummary
    let top_brands: [TopBrand]
    let recent_items: [InventoryItem]

    func kpi(for period: String) -> PeriodKPI {
        kpis[period] ?? PeriodKPI(income: 0, sales_count: 0, expenses: 0, purchases_count: 0, extra_expenses: 0, profit: 0)
    }
}

struct PeriodKPI: Codable, Sendable {
    let income: Double
    let sales_count: Int
    let expenses: Double
    let purchases_count: Int
    let extra_expenses: Double?
    let profit: Double
}

struct MonthlyGoal: Codable, Sendable {
    let current: Double
    let target: Double
    let percentage: Int
    let sales_count: Int
}

struct MarginSummary: Codable, Sendable {
    let avg_margin_eur: Double
    let avg_margin_pct: Double
    let total_profit_30d: Double
    let total_profit_all: Double
    let linked_sales_count: Int
    let total_sales_count: Int
}

struct StockSummary: Codable, Sendable {
    let count: Int
    let invested_cost: Double
    let potential_revenue: Double
}

struct TopBrand: Codable, Identifiable, Sendable {
    var id: String { brand }
    let brand: String
    let count: Int
    let revenue: Double
    let profit: Double
}

// MARK: - Inventory

struct InventoryItem: Codable, Identifiable, Equatable, Sendable {
    let id: String
    let title: String
    let brand: String?
    let category: String?
    let size: String?
    let condition: String?
    let color: String?
    let status: String
    let item_type: String?
    let purchase_price: Double?
    let shipping_cost: Double?
    let total_cost: Double?
    let listing_price: Double?
    let sale_price: Double?
    let margin_eur: Double?
    let margin_pct: Double?
    let purchase_date: String?
    let sale_date: String?
    let listed_at: String?
    let vinted_url: String?
    let vinted_sale_url: String?
    let notes: String?
    let sku: String?
    let description: String?
    let purchase_image: String?
    let images: [String]?
    let updated_at: String?

    var isSold: Bool { status == "sold" }

    var effectiveCost: Double {
        if let total_cost, total_cost > 0 { return total_cost }
        return (purchase_price ?? 0) + (shipping_cost ?? 0)
    }

    var primaryImage: String? {
        if let first = images?.first(where: { !$0.isEmpty }) { return first }
        if let p = purchase_image, !p.isEmpty { return p }
        return nil
    }

    var subtitleParts: String {
        [brand, size.flatMap { $0.isEmpty ? nil : "Gr. \($0)" }, color]
            .compactMap { $0 }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }

    var statusLabel: String {
        switch status {
        case "purchased": return "Gekauft"
        case "arrived": return "Angekommen"
        case "listed": return "Online"
        case "sold": return "Sold"
        default: return status.capitalized
        }
    }

    var statusColor: Color {
        switch status {
        case "purchased": return Color(red: 0.25, green: 0.58, blue: 1.0)
        case "arrived": return Color(red: 1.0, green: 0.68, blue: 0.20)
        case "listed": return Color(red: 0.16, green: 0.80, blue: 0.96)
        case "sold": return Color(red: 0.19, green: 0.82, blue: 0.35)
        default: return .secondary
        }
    }
}

enum InventoryFilter: String, CaseIterable, Identifiable {
    case active = "active"
    case listed = "listed"
    case arrived = "arrived"
    case purchased = "purchased"
    case sold = "sold"
    case all = "all"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .active: return "Aktiv"
        case .listed: return "Online"
        case .arrived: return "Da"
        case .purchased: return "Unterwegs"
        case .sold: return "Sold"
        case .all: return "Alle"
        }
    }

    func matches(_ item: InventoryItem) -> Bool {
        switch self {
        case .active: return !item.isSold
        case .listed: return item.status == "listed"
        case .arrived: return item.status == "arrived"
        case .purchased: return item.status == "purchased"
        case .sold: return item.isSold
        case .all: return true
        }
    }
}

// MARK: - Buy Advisor

struct BuyAdvisorAnalysis: Codable, Identifiable, Sendable {
    let id: String
    let title: String
    let context: String?
    let vinted_url: String?
    let asking_price: Double?
    let recommendation: String
    let confidence: Int
    let estimated_resale: Double
    let fast_sale_price: Double
    let max_profit_price: Double
    let max_buy_price: Double
    let estimated_profit: Double
    let reasons: [String]?
    let risks: [String]?
    let images: [String]?
    let ai_used: String?
    let created_at: String?

    var verdictTitle: String {
        switch recommendation {
        case "buy": return "KAUFEN"
        case "negotiate": return "VERHANDELN"
        default: return "NICHT KAUFEN"
        }
    }

    var verdictColor: Color {
        switch recommendation {
        case "buy": return Color(red: 0.19, green: 0.82, blue: 0.35)
        case "negotiate": return Color(red: 1.0, green: 0.72, blue: 0.20)
        default: return Color(red: 1.0, green: 0.30, blue: 0.28)
        }
    }
}

struct ParsedVintedURL: Codable, Sendable {
    let title: String?
    let brand: String?
    let size: String?
    let condition: String?
    let color: String?
    let price: Double?
    let description: String?
    let images: [String]?
    let fetched_live: Bool?
}

// MARK: - Listings

struct ListingRecord: Codable, Identifiable, Sendable {
    let id: String
    let inventory_item_id: String?
    let title: String
    let description: String
    let price: Double
    let fast_sale_price: Double?
    let max_profit_price: Double?
    let suggested_category: String?
    let vinted_url: String?
    let status: String?
    let images: [String]?
    let hashtags: [String]?
    let created_at: String?
}

// MARK: - Shipments & Vinted Live

struct ShipmentsResponse: Codable, Sendable {
    let shipments: [ShipmentRecord]
    let purchased_items: [InventoryItem]
}

struct ShipmentRecord: Codable, Identifiable, Sendable {
    let id: String
    let title: String
    let carrier: String
    let tracking_code: String
    let direction: String?
    let status_text: String?
    let eta_text: String?
    let note: String?
    let delivered: Bool
}

struct VintedLiveResponse: Codable, Sendable {
    let connected: Bool
    let lastSync: String?
    let error: String?
    let api: VintedLiveAPI?
    let summary: VintedLiveSummary?
    let orders: [VintedOrder]?
}

struct VintedLiveAPI: Codable, Sendable {
    let connected: Bool?
    let error: String?
    let balance: VintedBalance?
}

struct VintedBalance: Codable, Sendable {
    let availableCents: Int?
    let escrowCents: Int?
}

struct VintedLiveSummary: Codable, Sendable {
    let toShip: Int?
    let incoming: Int?
    let outgoing: Int?
    let pendingPayoutCents: Int?
}

struct VintedOrder: Codable, Identifiable, Sendable {
    var id: String { key }
    let key: String
    let direction: String
    let title: String
    let status: String
    let priceCents: Int?
    let paidCents: Int?
    let walletCents: Int?
    let eta: String?
    let counterparty: String?
    let issue: Bool?
    let dismissed: Bool?
    let image: String?
    let inventory_item_id: String?
    let inventory_status: String?
}
