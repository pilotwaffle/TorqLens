#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────
# TorqLens — one-shot Mac setup to archive & upload the version/build that is
# committed in ios/App/App.xcodeproj (MARKETING_VERSION / CURRENT_PROJECT_VERSION).
# The preferred path is Codemagic (codemagic.yaml, Xcode 27.2); this script is
# the manual Mac fallback. It never changes the version or build number: bump
# them in the project (and codemagic.yaml MIN_BUILD_NUMBER) in a reviewed PR.
# Run from the project root on the Mac:
#
#     bash scripts/mac-setup.sh
#
# It will:
#   1. Bake NEXT_PUBLIC_API_BASE_URL=https://torqlens.vercel.app into
#      .env.production (gitignored; the iOS bundle bakes it at build time).
#   2. Read and print the committed version + build number (no bump).
#   3. npm install
#   4. npm run cap:sync   (next build + cap sync ios; guard verifies the https URL)
#   5. GREP GUARDRAIL — verify the backend URL is baked into the iOS web bundle.
#   6. bash scripts/configure-ios.sh   (iPhone-only + version)
#   7. npm run icons
#   8. pod install
#   9. Opens the Xcode workspace so you can Archive -> upload -> resubmit.
#
# Safe to re-run. Stops immediately on any hard failure.
# ─────────────────────────────────────────────────────────────────────────
set -uo pipefail

say()  { printf '\n\033[1;36m==> %s\033[0m\n' "$1"; }
ok()   { printf '\033[1;32m    OK: %s\033[0m\n' "$1"; }
die()  { printf '\n\033[1;31m✗ STOP: %s\033[0m\n' "$1" >&2; exit 1; }

[ -f package.json ] || die "Run this from the TorqLens folder (package.json not found here)."
[ -d ios/App ]      || die "ios/App not found — wrong folder or incomplete download."

BACKEND="https://torqlens.vercel.app"
PBXPROJ="ios/App/App.xcodeproj/project.pbxproj"

# ── 1. Backend URL ───────────────────────────────────────────────────────
say "Step 1/9 — backend URL (.env.production)"
printf 'NEXT_PUBLIC_API_BASE_URL=%s\n' "$BACKEND" > .env.production
ok "Wrote .env.production -> $BACKEND"

# ── 2. Version + build number (read only) ────────────────────────────────
say "Step 2/9 — read version + build number from the Xcode project"
[ -f "$PBXPROJ" ] || die "$PBXPROJ not found."
BUILD=$(grep -m1 'CURRENT_PROJECT_VERSION = ' "$PBXPROJ" | grep -oE '[0-9]+' | head -1)
VERSION=$(grep -m1 'MARKETING_VERSION = ' "$PBXPROJ" | sed -E 's/.*MARKETING_VERSION = ([^;]+);.*/\1/')
[ -n "$BUILD" ] && [ -n "$VERSION" ] || die "Could not read MARKETING_VERSION / CURRENT_PROJECT_VERSION from $PBXPROJ."
[ "$(grep -c "CURRENT_PROJECT_VERSION = $BUILD;" "$PBXPROJ")" = "$(grep -c 'CURRENT_PROJECT_VERSION = ' "$PBXPROJ")" ] \
  || die "Build configurations disagree on CURRENT_PROJECT_VERSION; fix the project before archiving."
ok "Will archive $VERSION ($BUILD) as committed. If App Store Connect already has build $BUILD, bump it in a reviewed PR first."

# ── 3. npm install ───────────────────────────────────────────────────────
say "Step 3/9 — npm install (a minute or two)"
npm install || die "npm install failed."
ok "Dependencies installed."

# ── 4. cap sync (next build + copy into ios) ─────────────────────────────
say "Step 4/9 — npm run cap:sync (builds web + syncs into ios/)"
npm run cap:sync || die "cap:sync failed (check the NEXT_PUBLIC_API_BASE_URL guard message above)."
ok "Web bundle built + synced into ios/."

# ── 5. Grep guardrail ────────────────────────────────────────────────────
say "Step 5/9 — verifying the backend URL is baked into the iOS bundle"
if grep -rlq "torqlens.vercel.app" ios/App/App/public/ 2>/dev/null; then
  ok "Backend URL is baked into the iOS bundle (the fix the rejection needed)."
else
  die "Backend URL NOT found in ios/App/App/public — the app would fail on device again. Do NOT archive."
fi

# ── 6. configure-ios ─────────────────────────────────────────────────────
say "Step 6/9 — configure-ios.sh (iPhone-only + version)"
bash scripts/configure-ios.sh || die "configure-ios.sh failed."
ok "iOS project configured."

# ── 7. icons ─────────────────────────────────────────────────────────────
say "Step 7/9 — regenerating app icons"
if npm run | grep -q '  icons'; then
  npm run icons || die "icon generation failed."
  ok "AppIcon set regenerated."
else
  ok "No icons script — skipping."
fi

# ── 8. pod install ───────────────────────────────────────────────────────
say "Step 8/9 — pod install"
( cd ios/App && pod install ) || die "pod install failed. Try 'sudo gem install cocoapods' then re-run."
ok "CocoaPods installed."

# ── 9. open Xcode ────────────────────────────────────────────────────────
say "Step 9/9 — opening the Xcode workspace"
open ios/App/App.xcworkspace || die "Could not open workspace. Open ios/App/App.xcworkspace manually."

printf '\n\033[1;32m════════════════════════════════════════════════════════════\n'
printf ' ALL AUTOMATED STEPS DONE (%s (%s)). In Xcode now:\n' "$VERSION" "$BUILD"
printf '   1. App target -> Signing & Capabilities -> Team = Barry Flowers,\n'
printf '      "Automatically manage signing" on (TorqLens App Store profile exists).\n'
printf '   2. Top bar: destination = "Any iOS Device (arm64)".\n'
printf '   3. Product -> Archive.  (10-20 min)\n'
printf '   4. Organizer -> Distribute App -> App Store Connect -> Upload.\n'
printf '   5. In App Store Connect: TorqLens -> version %s -> Build -> select\n' "$VERSION"
printf '      build %s once it has processed. Submitting for review is a separate,\n' "$BUILD"
printf '      explicit step for Barry.\n'
printf '════════════════════════════════════════════════════════════\033[0m\n'
