// Standalone connection checks. Compiled with the actual API/store sources; no live accounts or network.
import Foundation

final class StubProtocol: URLProtocol, @unchecked Sendable {
    struct Reply: Sendable { let path: String; let status: Int; let body: Data }
    nonisolated static let lock = NSLock()
    nonisolated(unsafe) static var replies: [Reply] = []
    nonisolated(unsafe) static var observed: [URLRequest] = []
    nonisolated static func enqueue(_ path: String, _ body: [String: Any], status: Int = 200) {
        lock.lock(); defer { lock.unlock() }
        replies.append(Reply(path: path, status: status, body: try! JSONSerialization.data(withJSONObject: body)))
    }
    nonisolated override class func canInit(with request: URLRequest) -> Bool { true }
    nonisolated override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    nonisolated override func startLoading() {
        Self.lock.lock()
        let reply = Self.replies.isEmpty ? nil : Self.replies.removeFirst()
        Self.observed.append(request)
        Self.lock.unlock()
        guard let reply, request.url?.path == reply.path else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse)); return
        }
        let response = HTTPURLResponse(url: request.url!, statusCode: reply.status, httpVersion: nil,
                                       headerFields: ["Content-Type": "application/json", "Cache-Control": "private, no-store"])!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: reply.body)
        client?.urlProtocolDidFinishLoading(self)
    }
    nonisolated override func stopLoading() {}
    nonisolated static func body(of request: URLRequest) -> String {
        if let data = request.httpBody { return String(decoding: data, as: UTF8.self) }
        guard let stream = request.httpBodyStream else { return "" }
        stream.open(); defer { stream.close() }
        var result = Data(); var bytes = [UInt8](repeating: 0, count: 1024)
        while stream.hasBytesAvailable {
            let count = stream.read(&bytes, maxLength: bytes.count)
            if count <= 0 { break }; result.append(bytes, count: count)
        }
        return String(decoding: result, as: UTF8.self)
    }
    nonisolated static func lastRequest() -> URLRequest {
        lock.lock(); defer { lock.unlock() }; return observed.last!
    }
}

@main
struct NativeConnectionChecks {
    static let videoID = "60000000-0000-0000-0000-000000000001"
    static let profileA = "30000000-0000-0000-0000-000000000001"
    static let profileB = "30000000-0000-0000-0000-000000000002"
    static func session(_ profile: String? = profileA) -> [String: Any] {
        ["viewer": profile.map { ["profile_id": $0, "nickname": "Viewer", "brand_name": "SammyTV", "role": "viewer"] } as Any? ?? NSNull(),
         "csrf_token": "signed-csrf-token"]
    }
    static func video(_ thumbnail: String = "https://i.ytimg.com/vi/AbCdEf123_-/hqdefault.jpg") -> [String: Any] {
        ["id": videoID, "title": "Railway", "description": "A train", "duration": "1:00",
         "channel": ["id": "channel", "name": "Rail Journal"], "categories": ["Trains"], "kind": "train",
         "is_camera": false, "thumbnail_url": thumbnail]
    }
    static func page(_ videos: [[String: Any]] = [video()], offset: Int = 0, more: Bool = false) -> [String: Any] {
        ["videos": videos, "categories": [["id": "category", "name": "Trains"]], "offset": offset,
         "limit": 48, "has_more": more, "thumbnails_enabled": true]
    }
    static func expect(_ value: @autoclosure () -> Bool, _ message: String) throws {
        if !value() { throw SammyTVError.message("FAIL: " + message) }
    }
    @MainActor static func main() async throws {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [StubProtocol.self]
        let api = SammyTVAPI(baseURL: URL(string: "https://sammytv.example.test")!, configuration: configuration, restoreSession: false)
        let preferences = UserDefaults(suiteName: "sammytv.native.checks.\(UUID().uuidString)")!
        let store = SammyTVStore(api: api, defaults: preferences)

        StubProtocol.enqueue("/sammytv/api/session", session())
        StubProtocol.enqueue("/sammytv/api/catalogue", page())
        await store.start()
        try expect(store.viewer?.profileID == profileA && store.videos.count == 1, "restore and catalogue contract")
        store.toggleFavourite(videoID)
        try expect(store.favourites.contains(videoID), "favourite saves for profile A")

        StubProtocol.enqueue("/sammytv/api/session", session())
        StubProtocol.enqueue("/sammytv/api/catalogue", page([]))
        await store.refresh()
        try expect(store.videos.isEmpty, "hidden video disappears after refresh")

        StubProtocol.enqueue("/sammytv/api/session", session(profileB))
        StubProtocol.enqueue("/sammytv/api/catalogue", page())
        await store.refresh()
        try expect(store.favourites.isEmpty, "profile B does not inherit profile A favourites")
        StubProtocol.enqueue("/sammytv/api/session", session())
        StubProtocol.enqueue("/sammytv/api/catalogue", page())
        await store.refresh()
        try expect(store.favourites.contains(videoID), "profile A favourites restored independently")

        StubProtocol.enqueue("/sammytv/api/session", session())
        StubProtocol.enqueue("/sammytv/api/catalogue", page(Array(repeating: video(), count: 48), more: true))
        StubProtocol.enqueue("/sammytv/api/catalogue", ["message": "Collection unavailable"], status: 503)
        await store.refresh()
        try expect(store.videos.isEmpty && store.message != nil, "partial pagination never publishes a stale collection")

        StubProtocol.enqueue("/sammytv/api/session", session(nil))
        await store.refresh()
        try expect(store.viewer == nil && store.videos.isEmpty && store.favourites.isEmpty, "paused/expired session clears private state")

        StubProtocol.enqueue("/sammytv/api/session", session(nil))
        StubProtocol.enqueue("/sammytv/api/signin", ["signed_in": true])
        try await api.signIn(role: "child", login: "railfan", password: "space + & = café", invitation: "")
        let posted = StubProtocol.body(of: StubProtocol.lastRequest())
        try expect(posted.contains("password=space%20%2B%20%26%20%3D%20caf%C3%A9"), "form preserves spaces, plus, ampersand, equals and Unicode")
        try expect(posted.contains("csrf_token=signed-csrf-token"), "sign-in uses signed CSRF token")
        try expect(StubProtocol.lastRequest().url?.query == nil, "credentials do not enter request URLs")

        StubProtocol.enqueue("/sammytv/api/session", session(nil))
        StubProtocol.enqueue("/sammytv/api/signin", ["message": "Check your username and password."], status: 401)
        do { try await api.signIn(role: "child", login: "railfan", password: "wrong", invitation: ""); throw SammyTVError.invalidResponse }
        catch SammyTVError.message(let text) { try expect(text.contains("Check your username"), "wrong-password message") }

        StubProtocol.enqueue("/sammytv/api/session", ["message": "Not found"], status: 404)
        do { _ = try await api.bootstrap(); throw SammyTVError.invalidResponse }
        catch SammyTVError.deployment {}

        StubProtocol.enqueue("/sammytv/api/videos/\(videoID)/playback", ["embed_url": "https://www.youtube-nocookie.com/embed/AbCdEf123_-?autoplay=0&playsinline=1"])
        let player = try await api.playback(videoID: videoID)
        try expect(player.host == "www.youtube-nocookie.com", "approved player URL")
        StubProtocol.enqueue("/sammytv/api/videos/\(videoID)/playback", ["embed_url": "https://untrusted.example/embed/AbCdEf123_-?autoplay=0"])
        do { _ = try await api.playback(videoID: videoID); throw SammyTVError.message("FAIL: unsafe player URL accepted") }
        catch SammyTVError.invalidResponse {}
        StubProtocol.enqueue("/sammytv/api/videos/\(videoID)/playback", ["message": "This camera is offline or unavailable."], status: 410)
        do { _ = try await api.playback(videoID: videoID); throw SammyTVError.invalidResponse }
        catch SammyTVError.message(let text) { try expect(text.contains("offline"), "offline camera message") }

        let decoder = JSONDecoder()
        let unsafe = try decoder.decode(LibraryVideo.self, from: JSONSerialization.data(withJSONObject: video("https://untrusted.example/tracker.jpg")))
        try expect(unsafe.safeThumbnail == nil, "thumbnail host is restricted")
        let safe = try decoder.decode(LibraryVideo.self, from: JSONSerialization.data(withJSONObject: video()))
        try expect(safe.safeThumbnail?.host == "i.ytimg.com", "approved thumbnail URL")

        // The delegate must decline redirects rather than forwarding credentials to a different host.
        let testSession = URLSession(configuration: .ephemeral)
        let task = testSession.dataTask(with: URL(string: "https://sammytv.example.test")!)
        api.urlSession(testSession, task: task,
                       willPerformHTTPRedirection: HTTPURLResponse(url: task.originalRequest!.url!, statusCode: 302, httpVersion: nil, headerFields: nil)!,
                       newRequest: URLRequest(url: URL(string: "https://untrusted.example")!)) { result in
            precondition(result == nil, "Redirect must be rejected")
        }
        testSession.invalidateAndCancel()
        print("PASS: native restore, pagination failure, profile favourites, revocation, form encoding, CSRF, deployment state, playback, camera errors, thumbnail validation and redirects")
    }
}
