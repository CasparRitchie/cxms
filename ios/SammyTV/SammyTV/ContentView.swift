import SwiftUI

struct ContentView: View {
    @StateObject private var store = SammyTVStore()
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            if store.checkingSession {
                VStack(spacing: 20) { CameraMark(); ProgressView("Opening SammyTV…") }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let viewer = store.viewer {
                TabView {
                    FamilyLibrary(store: store, viewer: viewer, favouritesOnly: false)
                        .tabItem { Label("Home", systemImage: "house.fill") }
                    FamilyLibrary(store: store, viewer: viewer, favouritesOnly: true)
                        .tabItem { Label("Favourites", systemImage: "heart.fill") }
                    AccountView(store: store, viewer: viewer)
                        .tabItem { Label("Account", systemImage: "person.crop.circle") }
                }
            } else { SignInView(store: store) }
        }
        .tint(.blue)
        .preferredColorScheme(.dark)
        .frame(minWidth: 300, minHeight: 450)
        .task { await store.start() }
        .sheet(item: $store.selectedVideo) { video in VideoDetail(store: store, video: video) }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background { store.suspend() }
            else if phase == .active {
                Task {
                    if store.viewer != nil { await store.refresh() }
                    else if store.checkingSession { await store.restore() }
                }
            }
        }
    }
}

private struct SignInView: View {
    @ObservedObject var store: SammyTVStore
    @State private var role = "child"
    @State private var login = ""
    @State private var password = ""
    @State private var invitation = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                HStack { CameraMark(); Text("SammyTV").font(.largeTitle.bold()) }
                Text("Your videos. Your space.").font(.title2.bold())
                Text("Sign in with the account you already use on SammyTV.").foregroundStyle(.secondary)
                Picker("Sign in as", selection: $role) {
                    Text("I’m watching").tag("child")
                    Text("I’m a parent").tag("parent")
                }.pickerStyle(.segmented)
                VStack(alignment: .leading, spacing: 12) {
                    Text(role == "parent" ? "Parent email" : "Username").font(.headline)
                    TextField(role == "parent" ? "Email address" : "Username", text: $login)
                        .textContentType(.username).autocorrectionDisabled()
                        #if os(iOS)
                        .textInputAutocapitalization(.never)
                        .keyboardType(role == "parent" ? .emailAddress : .asciiCapable)
                        #endif
                    Text("Password").font(.headline)
                    SecureField("Password", text: $password).textContentType(.password)
                    if role == "parent" {
                        DisclosureGroup("Joining a family with an invitation?") {
                            TextField("Parent invitation code", text: $invitation)
                                .autocorrectionDisabled()
                                #if os(iOS)
                                .textInputAutocapitalization(.never)
                                #endif
                        }
                    }
                }.textFieldStyle(.roundedBorder)
                if let message = store.message { Notice(message: message) }
                Button {
                    Task {
                        let enteredPassword = password
                        password = ""
                        await store.signIn(role: role, login: login, password: enteredPassword, invitation: invitation)
                    }
                } label: {
                    HStack { Spacer(); if store.busy { ProgressView() }; Text("Sign in"); Spacer() }
                        .padding(.vertical, 8)
                }
                .buttonStyle(.borderedProminent)
                .disabled(store.busy || login.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || password.isEmpty)
                if store.message != nil {
                    Button("Retry saved sign-in") { Task { await store.restore() } }.disabled(store.busy)
                }
                Text(role == "child" ? "Need a login? Ask your parent to add you through their Family page." : "Use your existing verified parent account. Family and content management remain on the website.")
                    .font(.footnote).foregroundStyle(.secondary)
                Link("Open SammyTV website", destination: SammyTVAPI.origin.appendingPathComponent("sammytv/signin"))
                    .font(.footnote)
            }
            .padding(28).frame(maxWidth: 500).frame(maxWidth: .infinity)
        }
        .onChange(of: role) { _, _ in login = ""; password = ""; invitation = ""; store.message = nil }
    }
}

private struct FamilyLibrary: View {
    @ObservedObject var store: SammyTVStore
    let viewer: Viewer
    let favouritesOnly: Bool
    @State private var query = ""
    @State private var category: String?
    private let columns = [GridItem(.adaptive(minimum: 250), spacing: 20, alignment: .top)]

    private var videos: [LibraryVideo] {
        let search = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let categoryName = store.categories.first { $0.id == category }?.name
        return store.videos.filter { video in
            (!favouritesOnly || store.favourites.contains(video.id)) &&
            (categoryName == nil || video.categories.contains(categoryName!)) &&
            (search.isEmpty || (video.title + " " + video.description + " " + video.channel.name + " " + video.categories.joined(separator: " ")).localizedStandardContains(search))
        }
    }
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    HStack(spacing: 10) {
                        CameraMark()
                        Text(viewer.brandName).font(.title2.bold())
                        Spacer()
                        Button { Task { await store.refresh() } } label: { Image(systemName: "arrow.clockwise") }
                            .accessibilityLabel("Refresh collection").disabled(store.busy)
                    }
                    VStack(alignment: .leading, spacing: 8) {
                        Text(favouritesOnly ? "Your favourites" : "Your videos. Your space.")
                            .font(.largeTitle.bold()).accessibilityAddTraits(.isHeader)
                        Text("Hello, \(viewer.nickname).").foregroundStyle(.secondary)
                    }
                    HStack {
                        Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                        TextField("Search your videos", text: $query).textFieldStyle(.plain).autocorrectionDisabled()
                        if !query.isEmpty {
                            Button { query = "" } label: { Image(systemName: "xmark.circle.fill") }
                                .buttonStyle(.plain).accessibilityLabel("Clear search")
                        }
                    }.padding(14).background(.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 14))
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 10) {
                            categoryChip("All", id: nil)
                            ForEach(store.categories) { item in categoryChip(item.name, id: item.id) }
                        }
                    }
                    if let message = store.message { Notice(message: message) }
                    if store.busy {
                        ProgressView("Checking your collection…").frame(maxWidth: .infinity).padding()
                    } else if store.message != nil && store.videos.isEmpty {
                        Button("Try again") { Task { await store.refresh() } }.buttonStyle(.bordered)
                    } else if videos.isEmpty {
                        ContentUnavailableView(
                            favouritesOnly ? "No favourites to show" : "No matching videos",
                            systemImage: favouritesOnly ? "heart" : "magnifyingglass",
                            description: Text(favouritesOnly ? "Save an approved video with its heart button. Favourites stay on this device for your profile." : "Try another search or category. A parent can add videos to your collection."))
                    } else {
                        LazyVGrid(columns: columns, alignment: .leading, spacing: 24) {
                            ForEach(videos) { video in
                                VideoCard(video: video, thumbnails: store.thumbnailsEnabled,
                                          saved: store.favourites.contains(video.id),
                                          open: { store.selectedVideo = video },
                                          toggle: { store.toggleFavourite(video.id) })
                            }
                        }
                    }
                }.padding(20).frame(maxWidth: 1200, alignment: .leading).frame(maxWidth: .infinity)
            }
            .background(Color(red: 0.045, green: 0.055, blue: 0.075))
            .refreshable { await store.refresh() }
        }
    }
    private func categoryChip(_ name: String, id: String?) -> some View {
        Button { category = id } label: {
            Text(name).font(.subheadline.weight(.semibold))
                .padding(.horizontal, 16).padding(.vertical, 11)
                .background(category == id ? Color.blue : Color.white.opacity(0.08), in: Capsule())
        }.buttonStyle(.plain).accessibilityAddTraits(category == id ? .isSelected : [])
    }
}

struct CameraMark: View {
    var body: some View {
        Image(systemName: "video.fill").font(.system(size: 21, weight: .semibold)).foregroundStyle(.white)
            .frame(width: 42, height: 42)
            .background(Color(red: 0.145, green: 0.388, blue: 0.922), in: RoundedRectangle(cornerRadius: 12))
            .accessibilityHidden(true)
    }
}
private struct Notice: View {
    let message: String
    var body: some View {
        Label(message, systemImage: "info.circle").font(.callout).foregroundStyle(.secondary)
            .accessibilityElement(children: .combine)
    }
}
private struct VideoCard: View {
    let video: LibraryVideo
    let thumbnails: Bool
    let saved: Bool
    let open: () -> Void
    let toggle: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Button(action: open) {
                VStack(alignment: .leading, spacing: 12) {
                    VideoArtwork(video: video, thumbnails: thumbnails)
                    Text(video.title).font(.headline).foregroundStyle(.primary)
                        .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                }.contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityLabel("Open \(video.title)")
            HStack(alignment: .top) {
                Text(video.channel.name).font(.subheadline).foregroundStyle(.secondary)
                Spacer()
                Button(action: toggle) {
                    Image(systemName: saved ? "heart.fill" : "heart").font(.title3)
                        .foregroundStyle(saved ? Color.blue : Color.secondary)
                        .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
                }.buttonStyle(.plain)
                    .accessibilityLabel(saved ? "Remove \(video.title) from favourites" : "Favourite \(video.title)")
                    .accessibilityValue(saved ? "Saved" : "Not saved")
            }
        }
    }
}
struct VideoArtwork: View {
    let video: LibraryVideo
    let thumbnails: Bool
    var body: some View {
        RoundedRectangle(cornerRadius: 18)
            .fill(LinearGradient(colors: [.blue.opacity(0.65), .blue.opacity(0.15)], startPoint: .topLeading, endPoint: .bottomTrailing))
            .aspectRatio(16.0 / 9.0, contentMode: .fit)
            .overlay {
                if thumbnails, let url = video.safeThumbnail {
                    AsyncImage(url: url) { phase in
                        if let image = phase.image { image.resizable().scaledToFill() }
                        else { placeholder }
                    }
                } else { placeholder }
            }
            .clipShape(RoundedRectangle(cornerRadius: 18))
            .overlay(alignment: .bottomTrailing) {
                Text(video.duration).font(.caption.weight(.semibold).monospacedDigit())
                    .padding(.horizontal, 8).padding(.vertical, 5)
                    .background(.black.opacity(0.65), in: RoundedRectangle(cornerRadius: 6)).padding(10)
            }
            .accessibilityHidden(true)
    }
    private var placeholder: some View {
        Image(systemName: video.symbol).font(.system(size: 64, weight: .light)).foregroundStyle(.white.opacity(0.9))
    }
}
private struct AccountView: View {
    @ObservedObject var store: SammyTVStore
    let viewer: Viewer
    var body: some View {
        NavigationStack {
            Form {
                Section("Your account") {
                    Text(viewer.nickname).font(.headline)
                    Text(viewer.role == "parent" ? "Parent" : "Viewer")
                    Text(viewer.brandName)
                }
                Section("Favourites") {
                    Text("Favourites are saved on this device for your profile. Only videos still available in your approved collection appear.")
                }
                if viewer.role == "parent" {
                    Section("Parent tools") {
                        Link("Manage family and videos on the website", destination: SammyTVAPI.origin.appendingPathComponent("sammytv/admin"))
                        Text("Your browser uses its own sign-in. You may need to sign in there too.").font(.footnote)
                    }
                }
                Section {
                    Button("Sign out", role: .destructive) { Task { await store.signOut() } }.disabled(store.busy)
                }
            }.navigationTitle("Account")
        }
    }
}
