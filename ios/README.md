# SammyTV Apple app

Open `SammyTV/SammyTV.xcodeproj` in Xcode. This project uses Xcode 27.2's JSON-based `project.xcproj` format. The app connects to the existing family accounts and approved collection at `https://www.cxms.fr`.

Choose a connected iPhone or a specific installed iPhone/iPad simulator, then press Command-R. **My Mac** runs the macOS version. Keep the canvas closed if live previews slow down Xcode. Device signing uses your own Apple account/team; preserve your local signing settings when pulling updates.

## Opening and leaving videos

- Tap a video card in Home or Favourites to push its watch screen and immediately request playback. The existing server endpoint rechecks family access, approval and live-camera availability before the app creates a player.
- The player requests autoplay for that explicitly selected video. Browsing the list and tapping a favourite heart do not create a player or start playback. YouTube/iOS may still require their own Play control if autoplay is blocked.
- Return with the native Back button or, on iPhone, swipe right from the left edge. Home/Favourites remain underneath the watch screen so their search, category and scroll state can be retained. No custom gesture overrides the player controls.
- Failed approval/network checks show an explanation and **Try again**. Each retry performs the server check again; no unreviewed content or cached playback URL is used as a fallback.
- The loading task belongs to the watch screen and is cancelled when that screen is removed. Returning to the list dismantles the nonpersistent WebKit player and clears its page. Backgrounding, sign-out and revoked-session handling still clear the selection through the existing store.

This update changes only the native app. **No Heroku deployment, SQL migration or new API key is needed.** Pull the app changes and rebuild/install from Xcode.

## Device checks for this update

The change was prepared in a Linux cloud workspace, which has no Xcode, Apple SDKs or iPhone connection. Swift source syntax and the patch are checked here; an Apple build and device behaviour still need verification on the Mac.

1. In Home, select a category/search, scroll down, then tap a video. Check that the player opens without **Load player** and attempts to start playback.
2. Swipe back from the left edge. Check that audio/video stop and the list returns to its previous position and filters. Repeat with the Back button and from Favourites.
3. Begin an edge swipe, then cancel it. The watch screen should remain usable. Repeat after rotating and leaving fullscreen.
4. Return immediately while a camera is being checked, then open a different video. No delayed result should open a player on the list or replace the new video.
5. Test an offline device, unavailable camera, paused session and removed video. Playback must fail closed; retry must recheck access.
6. Tap a heart without opening a video. Confirm that it saves/unsaves the favourite without starting playback.

The project still has default deployment targets and a temporary bundle identifier in Git. Review supported OS versions and configure your signing team before device distribution. Do not put Supabase service keys or the YouTube API key in the bundle.

Xcode personal state/build folders are excluded from Git, and `ios` is excluded from Heroku slugs. The personal photos/video feature stays deferred. See `../docs/sammytv-ios-sprint.md` for the wider release plan.
