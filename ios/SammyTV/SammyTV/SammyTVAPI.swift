import Foundation
import Security
import LocalAuthentication

struct Viewer: Decodable, Equatable, Sendable {
    let profileID: String
    let nickname: String
    let brandName: String
    let role: String
    enum CodingKeys: String, CodingKey {
        case profileID = "profile_id", nickname, brandName = "brand_name", role
    }
}

struct VideoCategory: Decodable, Identifiable, Sendable {
    let id: String
    let name: String
}

struct LibraryVideo: Decodable, Identifiable, Hashable, Sendable {
    struct Channel: Decodable, Hashable, Sendable { let id: String; let name: String }
    let id: String
    let title: String
    let description: String
    let duration: String
    let channel: Channel
    let categories: [String]
    let kind: String
    let isCamera: Bool
    let thumbnailURL: String
    enum CodingKeys: String, CodingKey {
        case id, title, description, duration, channel, categories, kind
        case isCamera = "is_camera", thumbnailURL = "thumbnail_url"
    }
    var symbol: String { isCamera ? "video.fill" : kind == "plane" ? "airplane" : kind == "comedy" ? "theatermasks.fill" : "tram.fill" }
    var safeThumbnail: URL? {
        guard let url = URL(string: thumbnailURL), url.scheme == "https", url.host == "i.ytimg.com",
              url.port == nil, url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              url.path.range(of: #"^/vi/[A-Za-z0-9_-]{11}/hqdefault\.jpg$"#, options: .regularExpression) != nil
        else { return nil }
        return url
    }
}

struct SessionEnvelope: Decodable, Sendable {
    let viewer: Viewer?
    let csrfToken: String
    enum CodingKeys: String, CodingKey { case viewer, csrfToken = "csrf_token" }
}
struct CatalogueEnvelope: Decodable, Sendable {
    let videos: [LibraryVideo]
    let categories: [VideoCategory]
    let hasMore: Bool
    let offset: Int
    let limit: Int
    let thumbnailsEnabled: Bool
    enum CodingKeys: String, CodingKey {
        case videos, categories, offset, limit
        case hasMore = "has_more", thumbnailsEnabled = "thumbnails_enabled"
    }
}
struct APIProblem: Decodable { let message: String }
struct PlaybackEnvelope: Decodable {
    let embedURL: String
    enum CodingKeys: String, CodingKey { case embedURL = "embed_url" }
}
struct SigninEnvelope: Decodable { let signedIn: Bool; enum CodingKeys: String, CodingKey { case signedIn = "signed_in" } }
struct SignoutEnvelope: Decodable { let signedOut: Bool; enum CodingKeys: String, CodingKey { case signedOut = "signed_out" } }

enum SammyTVError: LocalizedError {
    case signedOut, deployment, invalidResponse, message(String)
    var errorDescription: String? {
        switch self {
        case .signedOut: "Please sign in again. Your session has ended or access has changed."
        case .deployment: "The app connection is not available on the website yet. Deploy the SammyTV update, then try again."
        case .invalidResponse: "SammyTV received an unexpected response. Please try again."
        case .message(let text): text
        }
    }
}

/// Only the short-lived app session is remembered. Passwords and CSRF tokens never enter Keychain or UserDefaults.
struct SessionKeychain {
    private let service = "com.bensonsinclair.sammytv.session"
    private let account = "https://www.cxms.fr/sammytv"
    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
         kSecAttrAccount as String: account]
    }
    struct SavedCookie: Codable { let value: String; let expires: Date }
    func read() -> SavedCookie? {
        var attributes = query
        attributes[kSecReturnData as String] = true
        attributes[kSecMatchLimit as String] = kSecMatchLimitOne
        let context = LAContext()
        context.interactionNotAllowed = true
        attributes[kSecUseAuthenticationContext as String] = context
        var item: CFTypeRef?
        guard SecItemCopyMatching(attributes as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data, let cookie = try? JSONDecoder().decode(SavedCookie.self, from: data),
              cookie.expires > Date() else { return nil }
        return cookie
    }
    func save(_ cookie: SavedCookie) throws {
        let values = [kSecValueData as String: try JSONEncoder().encode(cookie),
                      kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly] as [String: Any]
        let status = SecItemUpdate(query as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            guard SecItemAdd(query.merging(values) { _, value in value } as CFDictionary, nil) == errSecSuccess
            else { throw SammyTVError.message("This sign-in could not be remembered securely.") }
        } else if status != errSecSuccess {
            throw SammyTVError.message("This sign-in could not be remembered securely.")
        }
    }
    func clear() { SecItemDelete(query as CFDictionary) }
}

@MainActor
final class SammyTVAPI: NSObject, URLSessionTaskDelegate {
    nonisolated static let origin = URL(string: "https://www.cxms.fr")!
    private let keychain = SessionKeychain()
    private let configuration: URLSessionConfiguration
    private let baseURL: URL
    private var csrfToken = ""
    private lazy var session = URLSession(configuration: configuration, delegate: self, delegateQueue: nil)

    init(baseURL: URL = SammyTVAPI.origin, configuration: URLSessionConfiguration = .ephemeral,
         restoreSession: Bool = true) {
        self.baseURL = baseURL
        configuration.urlCache = nil
        configuration.urlCredentialStorage = nil
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.timeoutIntervalForRequest = 25
        configuration.timeoutIntervalForResource = 45
        self.configuration = configuration
        super.init()
        if restoreSession, baseURL == Self.origin, let saved = keychain.read(),
           let cookie = HTTPCookie(properties: [.name: "sammytv_session", .value: saved.value,
               .domain: "www.cxms.fr", .path: "/sammytv", .secure: "TRUE", .expires: saved.expires]) {
            configuration.httpCookieStorage?.setCookie(cookie)
        }
    }

    // Never forward credentials/cookies to redirected URLs, including proxy/login error pages.
    nonisolated func urlSession(_ session: URLSession, task: URLSessionTask,
                                willPerformHTTPRedirection response: HTTPURLResponse,
                                newRequest request: URLRequest,
                                completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    func bootstrap() async throws -> Viewer? {
        let value: SessionEnvelope = try await request("/sammytv/api/session")
        csrfToken = value.csrfToken
        return value.viewer
    }
    func signIn(role: String, login: String, password: String, invitation: String) async throws {
        _ = try await bootstrap()
        var form = ["role": role, "password": password, "csrf_token": csrfToken]
        form[role == "parent" ? "email" : "username"] = login
        if role == "parent", !invitation.isEmpty { form["invitation"] = invitation }
        let result: SigninEnvelope = try await request("/sammytv/api/signin", form: form)
        guard result.signedIn else { throw SammyTVError.invalidResponse }
    }
    func rememberSession() -> Bool {
        guard baseURL == Self.origin,
              let cookie = configuration.httpCookieStorage?.cookies(for: baseURL.appendingPathComponent("sammytv"))?
                .first(where: { $0.name == "sammytv_session" }), let expires = cookie.expiresDate else { return false }
        do { try keychain.save(.init(value: cookie.value, expires: expires)); return true }
        catch { keychain.clear(); return false }
    }
    func signOut() async {
        // Clear this device even if the network is unavailable or the session has expired.
        if !csrfToken.isEmpty {
            let _: SignoutEnvelope? = try? await request("/sammytv/api/logout", form: ["csrf_token": csrfToken])
        }
        clearSession()
    }
    func clearSession() {
        configuration.httpCookieStorage?.cookies?.forEach { configuration.httpCookieStorage?.deleteCookie($0) }
        csrfToken = ""
        if baseURL == Self.origin { keychain.clear() }
    }
    func catalogue(offset: Int) async throws -> CatalogueEnvelope {
        try await request("/sammytv/api/catalogue?limit=48&offset=\(offset)")
    }
    func playback(videoID: String) async throws -> URL {
        guard UUID(uuidString: videoID) != nil else { throw SammyTVError.invalidResponse }
        let result: PlaybackEnvelope = try await request("/sammytv/api/videos/\(videoID)/playback")
        guard let url = URL(string: result.embedURL), url.scheme == "https", url.host == "www.youtube-nocookie.com",
              url.port == nil, url.user == nil, url.password == nil, url.fragment == nil,
              url.path.range(of: #"^/embed/[A-Za-z0-9_-]{11}$"#, options: .regularExpression) != nil,
              URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.contains(URLQueryItem(name: "autoplay", value: "0")) == true
        else { throw SammyTVError.invalidResponse }
        return url
    }

    private func request<T: Decodable>(_ path: String, form: [String: String]? = nil) async throws -> T {
        guard let url = URL(string: path, relativeTo: baseURL)?.absoluteURL,
              url.scheme == "https", url.host == baseURL.host, url.port == baseURL.port,
              url.path.hasPrefix("/sammytv/api/") else { throw SammyTVError.invalidResponse }
        var request = URLRequest(url: url)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let form {
            request.httpMethod = "POST"
            request.setValue("application/x-www-form-urlencoded; charset=utf-8", forHTTPHeaderField: "Content-Type")
            // Percent-encode '+' and every separator, so passwords survive form decoding exactly.
            let allowed = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")
            request.httpBody = form.sorted { $0.key < $1.key }.map {
                "\($0.key.addingPercentEncoding(withAllowedCharacters: allowed)!)=\($0.value.addingPercentEncoding(withAllowedCharacters: allowed)!)"
            }.joined(separator: "&").data(using: .utf8)
        }
        let (data, response) = try await session.data(for: request)
        try Task.checkCancellation()
        guard let http = response as? HTTPURLResponse else { throw SammyTVError.invalidResponse }
        if http.statusCode == 401 {
            if path == "/sammytv/api/signin", let problem = try? JSONDecoder().decode(APIProblem.self, from: data) {
                throw SammyTVError.message(problem.message)
            }
            throw SammyTVError.signedOut
        }
        if http.statusCode == 404 && (path == "/sammytv/api/session" || path == "/sammytv/api/signin") {
            throw SammyTVError.deployment
        }
        guard (200..<300).contains(http.statusCode) else {
            if let problem = try? JSONDecoder().decode(APIProblem.self, from: data) { throw SammyTVError.message(problem.message) }
            throw SammyTVError.message("SammyTV is temporarily unavailable. Please try again.")
        }
        guard http.mimeType == "application/json" else { throw SammyTVError.invalidResponse }
        do { return try JSONDecoder().decode(T.self, from: data) }
        catch { throw SammyTVError.invalidResponse }
    }
}
