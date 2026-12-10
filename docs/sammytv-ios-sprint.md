# SammyTV: first iPhone and iPad sprint

Proposal prepared 10 December 2026. No Apple account has been enrolled, membership purchased, native app created or build distributed by this plan.

## Goal

Produce an installable iPhone/iPad development build and prepare an adult-parent beta. Keep Sammy's current website available throughout. The sprint establishes the mobile foundation; public App Store release is a separate milestone subject to review. Reuse the working family catalogue and approval rules rather than rebuilding the backend.

Sammy uses an iPad and Android phone and is receiving an iPhone for Christmas. Prioritise iPhone and iPad together, and evaluate the cost of retaining an Android route before committing to the client technology. Reuse the resulting development/signing knowledge for Dash, while keeping Dash's implementation and publisher ownership separate.

## Enrolment decision

- Apple Developer Program membership costs USD 99 per year, with the actual local price shown during enrolment. Paid membership supports distribution and beta tooling; it is not required merely to begin development or run an app on a personal test device through Xcode.
- Apple's published rule requires sole proprietors to enrol as individuals. For Caspar Ritchie EI, the expected App Store seller is **Caspar Ritchie**, not the trading name **Benson Sinclair**. The app can still have its own product name and branding. Do not select organisation status solely to obtain a trade-name seller listing; establish eligibility with Apple first if that listing matters.
- Business purchase and French VAT recovery are separate questions. Under franchise en base de TVA, input VAT is not recoverable. Where the business has a right to deduct VAT, the purchase must qualify and the invoice must support the deduction. Confirm the current VAT regime and billing details before paying; do not infer VAT status from the EI label or an intra-community VAT number alone.
- The owner completes identity verification, agreement acceptance and purchase using accurate details. No financial or tax benefit is assumed in the development budget.

## Sprint work

1. **Technical proof.** Compare a native SwiftUI client with an appropriately scoped cross-platform option using two actual flows: sign-in to a family, and opening an approved video/camera. Decide on device support, maintainability, accessibility and Android implications. Do not commit to a website-only wrapper as the finished app.
2. **Secure backend connection.** Existing JSON endpoints cover catalogue, categories, channels, video details and playback. Authentication currently uses server-issued HttpOnly cookies and CSRF-protected HTML forms, so native sign-in and session handling need a deliberate design. Preserve family isolation, revocation and server-side approvals. Never embed Supabase service keys or the YouTube API key in the app.
3. **First app experience.** Branded launch and navigation, child/parent entry points, thumbnail browsing, categories, search, watch screen, fullscreen/rotation and clear offline/unavailable states. Use native layouts and accessible controls. Retain the current parent web management tools initially if that reduces scope without weakening access control.
4. **App-specific value.** Implement locally saved favourites scoped to the signed-in profile and appropriate device navigation. Assess the result against Apple's minimum-functionality rule; neither native code alone nor a particular feature guarantees acceptance. Finalise privacy/support information and identify any account-deletion requirements before public submission.
5. **Adult beta.** Validate on Caspar's devices and prepare TestFlight for Caspar and a small adult parent group. External beta distribution may require Apple review. Capture concrete feedback on sign-in, browsing and playback before adding more features.

## Testing and release limits

TestFlight's terms prohibit use by children under 13 or the applicable equivalent minimum age. The developer agreement additionally requires adult beta testers for apps primarily intended for children. Do not invite Sammy to TestFlight or propose changing his account age or borrowing an adult identity. Establish an Apple-permitted device-development testing route separately if needed; retain the working web app until a suitable child-accessible release is ready. TestFlight builds also expire after 90 days and are not permanent production distribution.

Apple requires more than a repackaged website for App Store approval. Verify the actual client against guideline 4.2 and the relevant child/privacy rules before submission. A native app also does not remove YouTube's player terms, outbound-link limitations or future UK access restrictions. The [provider transition plan](sammytv-provider-transition.md) remains relevant.

The [personal videos/photos feature](sammytv-personal-media.md) stays in the next milestone, following the owner's decision to defer it until the main app is polished. On-device media remains the preferred direction, without uploading Sammy's long recordings or duplicating them into hosted storage.

## Completion criteria

- The first client runs on an actual iPhone and iPad and reaches only the correct family's approved catalogue.
- Signed-out, expired/revoked-session, hidden-video and unavailable-camera cases behave correctly.
- Playback and rotation are tested without claiming a closed environment inside the YouTube player.
- No production credentials are bundled and the current website continues working.
- Parent testers have a documented beta route; Sammy's testing/release route respects Apple's age and distribution rules.
- Public release prerequisites and the next milestone are recorded, with no promise of App Store approval or a specific approval date.

## Sources checked

- [Apple enrolment, sole-trader status and local membership pricing](https://developer.apple.com/help/account/membership/program-enrollment/).
- [Apple account and free Xcode device testing](https://developer.apple.com/help/account/basics/about-your-developer-account).
- [French tax authority: deducting VAT on purchases](https://www.impots.gouv.fr/professionnel/questions/comment-deduire-la-tva-sur-mes-achats).
- [App Review Guidelines, including 4.2](https://developer.apple.com/app-store/review/guidelines/).
- [TestFlight terms and minimum age](https://www.apple.com/legal/internet-services/itunes/testflight/).
- [Developer agreement, section 7.3 and child-directed beta testing](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/).
- [TestFlight overview, review and build expiry](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview/).
