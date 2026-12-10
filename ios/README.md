# SammyTV Apple app prototype

Open `SammyTV/SammyTV.xcodeproj` in Xcode. The project was created with Xcode 27.2 and uses its JSON-based `project.xcproj` format.

Choose an iPhone or iPad simulator in the run-destination menu and press Run (Command-R). If no iOS simulator is available, install the iOS platform/runtime in Xcode's Components settings. The starter project also supports My Mac, which can be used to explore the layout while setting up iOS. A simulator build does not require paid membership or a signing team.

`SammyTV/SammyTV/ContentView.swift` contains the first SwiftUI home screen: adaptive cards, search, categories, favourites and sample-detail sheets. The six catalogue entries are synthetic; no provider content, family data, account login or live player is connected. Favourites persist only for these sample IDs in this app's local preferences and are separate from website favourites. No photos, videos or credentials are uploaded or stored.

The saved project uses Xcode's default deployment targets and temporary bundle identifier for now. Review the real target-device OS versions and replace the temporary identifier before device signing or distribution. Keep the actual backend session/approval checks when connecting the app; do not put Supabase service keys or the YouTube API key in the bundle.

Xcode user state and build folders are excluded from Git. The `ios` folder is excluded from Heroku slugs so native build output does not enter web deployments. Do not select a new nested Git repository in Xcode.

See `../docs/sammytv-ios-sprint.md` for the sprint, adult beta-testing plan and deferred personal-media feature.
