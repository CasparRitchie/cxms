import SwiftUI
import WebKit

struct VideoDetail: View {
    @ObservedObject var store: SammyTVStore
    let video: LibraryVideo
    @State private var embedURL: URL?
    @State private var message: String?
    @State private var loading = true
    @State private var attempt = 0

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                if let embedURL {
                    YouTubePlayer(url: embedURL)
                        .frame(minHeight: 220)
                        .aspectRatio(16.0 / 9.0, contentMode: .fit)
                } else {
                    VideoArtwork(video: video, thumbnails: store.thumbnailsEnabled)
                        .overlay {
                            if loading {
                                ProgressView(video.isCamera ? "Checking camera…" : "Opening video…")
                                    .padding()
                                    .background(.black.opacity(0.75), in: RoundedRectangle(cornerRadius: 12))
                            }
                        }
                }
                Text(video.title).font(.title.bold())
                Text(video.channel.name).foregroundStyle(.secondary)
                if !video.categories.isEmpty {
                    Text(video.categories.joined(separator: " · ")).font(.subheadline).foregroundStyle(.secondary)
                }
                if let message {
                    Label(message, systemImage: "info.circle").foregroundStyle(.secondary)
                    Button("Try again") { attempt += 1 }
                        .buttonStyle(.borderedProminent).disabled(loading)
                }
                Text("YouTube provides the player, playback controls and links.").font(.footnote).foregroundStyle(.secondary)
                Button {
                    store.toggleFavourite(video.id)
                } label: {
                    Label(store.favourites.contains(video.id) ? "Saved to favourites" : "Save to favourites",
                          systemImage: store.favourites.contains(video.id) ? "heart.fill" : "heart")
                }.buttonStyle(.bordered)
                if !video.description.isEmpty { Text(video.description).font(.body) }
            }.padding(24).frame(maxWidth: 850, alignment: .leading).frame(maxWidth: .infinity)
        }
        .navigationTitle(video.isCamera ? "Live camera" : "Watch")
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
        // The card tap navigates here. Each appearance/retry checks approval before creating a player.
        // SwiftUI cancels this task when Back or the interactive edge swipe removes the destination.
        .task(id: "\(video.id):\(attempt)") { await openPlayer() }
        .onDisappear { embedURL = nil }
    }

    private func openPlayer() async {
        loading = true
        message = nil
        embedURL = nil
        defer { loading = false }
        do {
            let result = try await store.playback(video)
            try Task.checkCancellation()
            embedURL = result
        } catch {
            guard !Task.isCancelled else { return }
            if let network = error as? URLError {
                message = network.code == .notConnectedToInternet
                    ? "You’re offline. Connect to the internet to watch."
                    : "This video couldn’t be opened. Please try again."
            } else { message = error.localizedDescription }
        }
    }
}

/// The session cookie stays in URLSession and Keychain. It is never passed to YouTube or this web view.
private struct YouTubePlayer {
    let url: URL
    private var html: String {
        // The API has already validated this exact approved embed. Request playback only after
        // the viewer selects its card; keep the server's default autoplay=0 for website callers.
        var components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        var parameters = components?.queryItems ?? []
        parameters.removeAll { $0.name == "autoplay" }
        parameters.append(URLQueryItem(name: "autoplay", value: "1"))
        components?.queryItems = parameters
        let source = (components?.url ?? url).absoluteString
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "\"", with: "&quot;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
        return """
        <!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="referrer" content="strict-origin-when-cross-origin">
        <style>html,body{margin:0;width:100%;height:100%;background:#000}iframe{display:block;width:100%;height:100%;border:0}</style>
        </head><body><iframe title="YouTube video player" src="\(source)"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen
        referrerpolicy="strict-origin-when-cross-origin"></iframe></body></html>
        """
    }
    func makePlayer() -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        // Selecting a card is the app's explicit play action. YouTube still supplies its own controls.
        configuration.mediaTypesRequiringUserActionForPlayback = []
        #if os(iOS)
        configuration.allowsInlineMediaPlayback = true
        configuration.allowsPictureInPictureMediaPlayback = true
        #endif
        let player = WKWebView(frame: .zero, configuration: configuration)
        player.loadHTMLString(html, baseURL: SammyTVAPI.origin.appendingPathComponent("sammytv/"))
        return player
    }
}
#if os(macOS)
extension YouTubePlayer: NSViewRepresentable {
    func makeNSView(context: Context) -> WKWebView { makePlayer() }
    func updateNSView(_ nsView: WKWebView, context: Context) {}
    static func dismantleNSView(_ nsView: WKWebView, coordinator: ()) {
        nsView.stopLoading(); nsView.loadHTMLString("", baseURL: nil)
    }
}
#else
extension YouTubePlayer: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView { makePlayer() }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
    static func dismantleUIView(_ uiView: WKWebView, coordinator: ()) {
        uiView.stopLoading(); uiView.loadHTMLString("", baseURL: nil)
    }
}
#endif
