# Releasing Flumen

Flumen's entire build, test, signing, notarization, and release pipeline runs on GitHub Actions `macos-latest` runners. **You do not need a Mac or any local terminal commands** to cut a staging or production release.

---

## 1. Cut a Staging Pre-Release

Use staging to test a branch on a Mac before shipping it to everyone.

1. Open the repository on GitHub and go to **Actions** -> **Cut Release**.
2. Click **Run workflow**.
3. Leave **Use workflow from** set to `main` (or whichever branch has the latest workflow).
4. Set the inputs:
   - **channel**: `staging`
   - **ref**: the branch you want to test (for example `fix/agent-access-review` or `main`)
   - **increment**: `minor` (default), `patch`, or `major`
5. Click **Run workflow**.

### What happens automatically

- GitHub computes the next staging version from `package.json` on the chosen branch plus the chosen increment (for example, `2.4.0` + `minor` -> `v2.5.0-staging.1`, then `.2`, `.3`, and so on).
- It pushes **only the git tag** — it does **not** add version-bump commits to your feature branch.
- The reusable **Release** workflow builds the universal macOS app (`arm64` + `x86_64`), runs all frontend, Swift, and MCP tests, notarizes the build (if Apple secrets are configured), updates `flumen-appcast-staging.xml` on the `staging` branch, and publishes a **Pre-release** on GitHub Releases with `Flumen_macOS_Universal.zip`.

### How to test a staging build

- **Direct download**: Open **Releases** on GitHub, find the new pre-release (for example `v2.5.0-staging.1`), download `Flumen_macOS_Universal.zip`, unzip, and run `Flumen.app`.
- **In-app updates**: Staging builds are packaged as **Flumen Staging** (`com.saranshbarua.flumen.staging`) so they do not overwrite your production Flumen app or its local SQLite database. Once you have a staging build installed, **Check for Updates** pulls newer staging builds automatically from the staging Sparkle feed (`flumen-appcast-staging.xml` on the `staging` branch).

---

## 2. Cut a Production Release ("Ship It")

Once staging looks good and the PR is merged into `main`:

1. Open **Actions** -> **Cut Release** -> **Run workflow**.
2. Make sure **Use workflow from** is set to **`main`** (the workflow refuses to run production from any other branch).
3. Set the inputs:
   - **channel**: `production`
   - **ref**: leave as `main` (or blank)
   - **increment**: `minor` (default), `patch`, or `major`
4. Click **Run workflow**.

### What happens automatically

1. Runs `release-it` on a macOS runner to bump `package.json`, `package-lock.json`, `macos/Pomodoro/Info.plist`, and `CHANGELOG.md`, then commits `chore: release vX.Y.Z` and pushes the `vX.Y.Z` tag to `main`.
2. Immediately invokes the reusable **Release** workflow to build the universal `.app`, verify `lipo`/`codesign`/MCP tests, notarize (when secrets are present), update `flumen-appcast.xml` on `main`, and publish the GitHub Release.

---

## What the Appcast Files Do

Flumen uses [Sparkle](https://sparkle-project.org/) for in-app auto-updates. Sparkle checks an XML feed ("appcast") hosted on GitHub to see whether a newer version is available and to verify the download's EdDSA signature:

- **Production feed**: `flumen-appcast.xml` on the `main` branch (`https://raw.githubusercontent.com/saranshbarua/flumen/main/flumen-appcast.xml`)
- **Staging feed**: `flumen-appcast-staging.xml` on the `staging` branch (`https://raw.githubusercontent.com/saranshbarua/flumen/staging/flumen-appcast-staging.xml`)

You never need to edit these XML files by hand — the **Release** workflow signs each ZIP with `SPARKLE_PRIVATE_KEY` and commits the updated XML automatically with `[skip ci]`.

---

## What Needs a Mac?

**Nothing.** Every macOS-only step (`plutil`, `swift test`, universal `swift build`, `codesign`, `lipo`, `notarytool`, and Sparkle's `generate_appcast`) runs on GitHub Actions `macos-latest` runners.

---

## Secrets Reference

Configure these under **Settings -> Secrets and variables -> Actions**:

| Secret | Required? | Purpose |
| :--- | :--- | :--- |
| `SPARKLE_PRIVATE_KEY` | **Yes** (for releases) | EdDSA private key used by `generate_appcast` to sign the Sparkle update feed. |
| `FLUMEN_SIGNING_IDENTITY` | Optional | Apple Developer ID Application certificate identity (for signed releases). |
| `APPLE_ID` | Optional | Apple ID email used by `xcrun notarytool`. |
| `APPLE_TEAM_ID` | Optional | Apple Developer Team ID used by `xcrun notarytool`. |
| `APPLE_APP_SPECIFIC_PASSWORD` | Optional | App-specific password for `xcrun notarytool`. |

If any of the four Apple secrets (`FLUMEN_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_SPECIFIC_PASSWORD`) are missing, the workflow automatically falls back to **ad-hoc signing** (`-`) and skips notarization. Users can still run ad-hoc builds via macOS **System Settings -> Privacy & Security -> Open Anyway**.

PR CI (`.github/workflows/ci.yml`) requires **no secrets** and runs on all pull requests, including from forks.

---

## Branch Protection Note

The release workflows push commits to `main` (and `flumen-appcast-staging.xml` to `staging`) using the built-in `GITHUB_TOKEN` as `github-actions[bot]`:

- Production cuts push `chore: release vX.Y.Z` + tag `vX.Y.Z` to `main`, followed by `chore: update flumen-appcast.xml [skip ci]` to `main`.
- Staging cuts push tag `vX.Y.Z-staging.N` and `chore: update flumen-appcast-staging.xml [skip ci]` to `staging`.

If you enable branch protection or a repository ruleset on `main` (or `staging`) that blocks direct pushes or requires pull requests, allow `github-actions[bot]` (or bypass actors) to push, otherwise the release and appcast commit steps will be rejected by GitHub.
