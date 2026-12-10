import Foundation
import Combine

@MainActor
final class SammyTVStore: ObservableObject {
    @Published private(set) var viewer: Viewer?
    @Published private(set) var videos: [LibraryVideo] = []
    @Published private(set) var categories: [VideoCategory] = []
    @Published private(set) var favourites: Set<String> = []
    @Published private(set) var busy = false
    @Published private(set) var checkingSession = true
    @Published private(set) var thumbnailsEnabled = false
    @Published var message: String?
    @Published var selectedVideo: LibraryVideo?
    private let api: SammyTVAPI
    private let defaults: UserDefaults
    private var generation = 0
    private var started = false

    init(api: SammyTVAPI? = nil, defaults: UserDefaults = .standard) {
        self.api = api ?? SammyTVAPI()
        self.defaults = defaults
    }
    private var favouritesKey: String? { viewer.map { "sammytv.favourites.profile.\($0.profileID)" } }

    func start() async {
        guard !started else { return }
        started = true
        await restore()
    }
    func restore() async {
        guard !busy else { return }
        checkingSession = true
        busy = true
        message = nil
        let current = generation
        defer { if current == generation { busy = false; checkingSession = false } }
        do {
            let identity = try await api.bootstrap()
            guard current == generation else { return }
            guard let identity else { expire(); return }
            setViewer(identity)
            try await loadCollection(generation: current)
        } catch { handle(error, generation: current) }
    }

    func signIn(role: String, login: String, password: String, invitation: String) async {
        guard !busy else { return }
        busy = true
        message = nil
        let current = generation
        defer { if current == generation { busy = false } }
        do {
            try await api.signIn(role: role, login: login.trimmingCharacters(in: .whitespacesAndNewlines),
                                 password: password, invitation: invitation.trimmingCharacters(in: .whitespacesAndNewlines))
            guard current == generation else { return }
            guard let identity = try await api.bootstrap() else { throw SammyTVError.signedOut }
            guard current == generation else { return }
            setViewer(identity)
            let remembered = api.rememberSession()
            try await loadCollection(generation: current)
            if !remembered { message = "You’re signed in for this session. This device couldn’t remember the sign-in securely." }
        } catch { handle(error, generation: current) }
    }

    func refresh() async {
        guard viewer != nil, !busy else { return }
        busy = true
        message = nil
        // Do not continue showing a stale collection when revalidation fails.
        videos = []; categories = []; thumbnailsEnabled = false
        selectedVideo = nil
        let current = generation
        defer { if current == generation { busy = false } }
        do {
            guard let identity = try await api.bootstrap() else { throw SammyTVError.signedOut }
            guard current == generation else { return }
            setViewer(identity)
            try await loadCollection(generation: current)
        } catch { handle(error, generation: current) }
    }

    private func loadCollection(generation current: Int) async throws {
        var result: [LibraryVideo] = []
        var offset = 0
        var latestCategories: [VideoCategory] = []
        var thumbnails = false
        while true {
            let page = try await api.catalogue(offset: offset)
            try Task.checkCancellation()
            guard current == generation else { return }
            guard page.offset == offset, page.limit == 48, page.videos.count <= 48,
                  !page.hasMore || page.videos.count == 48 else { throw SammyTVError.invalidResponse }
            result.append(contentsOf: page.videos)
            latestCategories = page.categories
            thumbnails = page.thumbnailsEnabled
            if !page.hasMore { break }
            offset += page.limit
            guard offset <= 10000 else { throw SammyTVError.message("This collection is too large to load. Please ask a parent for help.") }
        }
        guard current == generation else { return }
        // Pages can shift while a parent edits the collection; never duplicate cards.
        var seen = Set<String>()
        videos = result.filter { seen.insert($0.id).inserted }
        categories = latestCategories
        thumbnailsEnabled = thumbnails
    }

    func toggleFavourite(_ id: String) {
        guard let key = favouritesKey, videos.contains(where: { $0.id == id }) else { return }
        if favourites.contains(id) { favourites.remove(id) } else { favourites.insert(id) }
        defaults.set(favourites.sorted(), forKey: key)
    }

    func playback(_ video: LibraryVideo) async throws -> URL {
        let current = generation
        do {
            let url = try await api.playback(videoID: video.id)
            guard current == generation, viewer != nil else { throw CancellationError() }
            return url
        } catch {
            if case SammyTVError.signedOut = error { handle(error, generation: current) }
            throw error
        }
    }

    func signOut() async {
        generation += 1
        viewer = nil; videos = []; categories = []; favourites = []; thumbnailsEnabled = false
        selectedVideo = nil; message = nil; busy = true; checkingSession = false
        await api.signOut()
        busy = false
    }
    func suspend() {
        // A resumed window must recheck access before redisplaying a collection or player.
        generation += 1
        videos = []; categories = []; selectedVideo = nil; thumbnailsEnabled = false
        busy = false
    }
    private func setViewer(_ identity: Viewer) {
        viewer = identity
        favourites = Set(defaults.stringArray(forKey: favouritesKey!) ?? [])
    }
    private func expire() {
        api.clearSession()
        viewer = nil; videos = []; categories = []; favourites = []; thumbnailsEnabled = false
        selectedVideo = nil
    }
    private func handle(_ error: Error, generation current: Int) {
        guard current == generation else { return }
        videos = []; categories = []; thumbnailsEnabled = false
        if error is CancellationError || (error as? URLError)?.code == .cancelled { return }
        if case SammyTVError.signedOut = error { expire() }
        if let network = error as? URLError {
            message = network.code == .notConnectedToInternet
                ? "You’re offline. Connect to the internet, then try again."
                : "SammyTV couldn’t connect. Check your connection and try again."
        } else { message = error.localizedDescription }
    }
}
