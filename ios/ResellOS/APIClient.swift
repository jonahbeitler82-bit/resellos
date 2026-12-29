import Foundation
import UIKit

enum ServerConfig {
    private static let urlKey = "resellos_server_url"
    private static let authKey = "resellos_auth_header"

    static var baseURLString: String {
        get {
            let stored = UserDefaults.standard.string(forKey: urlKey)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            return stored.isEmpty ? "http://localhost:3847" : stored.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        }
        set {
            UserDefaults.standard.set(newValue.trimmingCharacters(in: .whitespacesAndNewlines), forKey: urlKey)
        }
    }

    static var authHeader: String? {
        get {
            let stored = UserDefaults.standard.string(forKey: authKey)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            return stored.isEmpty ? nil : stored
        }
        set {
            UserDefaults.standard.set(newValue?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "", forKey: authKey)
        }
    }

    static var host: String? {
        URL(string: baseURLString)?.host
    }

    static func resolveURL(_ raw: String) -> URL? {
        if raw.hasPrefix("http://") || raw.hasPrefix("https://") {
            return URL(string: raw)
        }
        if raw.hasPrefix("/") {
            return URL(string: "\(baseURLString)\(raw)")
        }
        return URL(string: "\(baseURLString)/\(raw)")
    }
}

enum APIError: LocalizedError {
    case invalidURL
    case httpError(Int, String)
    case decodingError(String)

    var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "Invalid server URL."
        case .httpError(let code, let msg):
            return msg.isEmpty ? "Server error (HTTP \(code))" : msg
        case .decodingError(let msg):
            return "Failed to decode response: \(msg)"
        }
    }
}

final class ResellOSAPI: Sendable {
    static let shared = ResellOSAPI()

    private let session: URLSession

    private init() {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 20
        config.timeoutIntervalForResource = 45
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        self.session = URLSession(configuration: config)
    }

    private func makeRequest(_ path: String, method: String = "GET", body: Data? = nil) throws -> URLRequest {
        guard let url = URL(string: "\(ServerConfig.baseURLString)\(path)") else {
            throw APIError.invalidURL
        }
        var req = URLRequest(url: url)
        req.httpMethod = method
        if let auth = ServerConfig.authHeader {
            req.setValue(auth, forHTTPHeaderField: "Authorization")
        }
        if body != nil {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = body
        }
        return req
    }

    private func send<T: Decodable>(_ path: String, method: String = "GET", jsonBody: [String: Any]? = nil) async throws -> T {
        let bodyData = try jsonBody.map { try JSONSerialization.data(withJSONObject: $0) }
        let req = try makeRequest(path, method: method, body: bodyData)
        let (data, response) = try await session.data(for: req)
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            var message = ""
            if let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               let err = obj["error"] as? String {
                message = err
            }
            throw APIError.httpError(code, message)
        }
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw APIError.decodingError(error.localizedDescription)
        }
    }

    private func sendVoid(_ path: String, method: String = "POST", jsonBody: [String: Any]? = nil) async throws {
        let bodyData = try jsonBody.map { try JSONSerialization.data(withJSONObject: $0) }
        let req = try makeRequest(path, method: method, body: bodyData)
        let (data, response) = try await session.data(for: req)
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            var message = ""
            if let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               let err = obj["error"] as? String {
                message = err
            }
            throw APIError.httpError(code, message)
        }
    }

    // MARK: - Endpoints

    func fetchDashboard() async throws -> DashboardResponse {
        try await send("/api/dashboard")
    }

    func fetchInventory() async throws -> [InventoryItem] {
        try await send("/api/inventory")
    }

    func markItemSold(id: String, salePrice: Double, saleDate: String) async throws -> InventoryItem {
        try await send("/api/inventory/\(id)", method: "PUT", jsonBody: [
            "status": "sold",
            "sale_price": salePrice,
            "sale_date": saleDate,
        ])
    }

    func updateItem(id: String, fields: [String: Any]) async throws -> InventoryItem {
        try await send("/api/inventory/\(id)", method: "PUT", jsonBody: fields)
    }

    func createItem(fields: [String: Any]) async throws -> InventoryItem {
        try await send("/api/inventory", method: "POST", jsonBody: fields)
    }

    func deleteItem(id: String) async throws {
        try await sendVoid("/api/inventory/\(id)", method: "DELETE")
    }

    func fetchAnalyses() async throws -> [BuyAdvisorAnalysis] {
        try await send("/api/buy-advisor")
    }

    func parseVintedURL(_ url: String) async throws -> ParsedVintedURL {
        try await send("/api/vinted/parse-url", method: "POST", jsonBody: ["url": url])
    }

    func runBuyAdvisor(fields: [String: Any]) async throws -> BuyAdvisorAnalysis {
        try await send("/api/buy-advisor/analyze", method: "POST", jsonBody: fields)
    }

    func deleteAnalysis(id: String) async throws {
        try await sendVoid("/api/buy-advisor/\(id)", method: "DELETE")
    }

    func fetchListings() async throws -> [ListingRecord] {
        try await send("/api/listings")
    }

    func markListingListed(id: String) async throws {
        try await sendVoid("/api/listings/\(id)/mark-listed", method: "POST", jsonBody: [:])
    }

    func deleteListing(id: String) async throws {
        try await sendVoid("/api/listings/\(id)", method: "DELETE")
    }

    func fetchShipments() async throws -> ShipmentsResponse {
        try await send("/api/shipments")
    }

    func syncShipments() async throws {
        try await sendVoid("/api/shipments/sync", method: "POST")
    }

    func updateShipment(id: String, delivered: Bool) async throws {
        try await sendVoid("/api/shipments/\(id)", method: "PATCH", jsonBody: ["delivered": delivered])
    }

    func fetchVintedLive() async throws -> VintedLiveResponse {
        try await send("/api/vinted-live")
    }

    func dismissVintedOrder(key: String, dismissed: Bool, inventoryItemId: String?, direction: String) async throws {
        var body: [String: Any] = [
            "key": key,
            "dismissed": dismissed,
            "direction": direction,
        ]
        if let inventoryItemId { body["inventory_item_id"] = inventoryItemId }
        try await sendVoid("/api/vinted-live/dismiss", method: "POST", jsonBody: body)
    }
}

// MARK: - Authenticated Image Cache

@MainActor
final class AuthImageCache {
    static let shared = AuthImageCache()
    private let cache = NSCache<NSString, UIImage>()

    private init() {
        cache.countLimit = 150
    }

    func image(for key: String) -> UIImage? {
        cache.object(forKey: key as NSString)
    }

    func load(_ raw: String) async -> UIImage? {
        if let cached = cache.object(forKey: raw as NSString) {
            return cached
        }
        guard let url = ServerConfig.resolveURL(raw) else { return nil }
        var req = URLRequest(url: url)
        req.timeoutInterval = 15
        if let host = ServerConfig.host, url.host == host, let auth = ServerConfig.authHeader {
            req.setValue(auth, forHTTPHeaderField: "Authorization")
        } else {
            req.setValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15", forHTTPHeaderField: "User-Agent")
        }
        guard let (data, response) = try? await URLSession.shared.data(for: req),
              let code = (response as? HTTPURLResponse)?.statusCode,
              (200..<300).contains(code),
              let uiImage = UIImage(data: data) else {
            return nil
        }
        cache.setObject(uiImage, forKey: raw as NSString)
        return uiImage
    }
}
