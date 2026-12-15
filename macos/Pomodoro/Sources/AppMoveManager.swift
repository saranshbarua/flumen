import AppKit
import FlumenCore
import Foundation

/// Handles prompting and moving the running `.app` bundle into `/Applications`,
/// stripping `com.apple.quarantine`, relaunching from `/Applications`, and quitting
/// the old instance.
final class AppMoveManager {
    static let shared = AppMoveManager()

    private var hasPromptedOnLaunch = false
    private var isMoving = false

    private init() {}

    /// Checks install location at launch. If running from a translocated, read-only,
    /// or non-Applications location, prompts once to move to `/Applications`.
    /// If already running from a stable Applications location, repairs any stale
    /// Flumen MCP entries in `~/.cursor/mcp.json`.
    func checkInstallLocationOnLaunch() {
        let bundleURL = Bundle.main.bundleURL
        guard AppInstallLocation.isAppBundle(bundleURL) else {
            return
        }

        let status = AppInstallLocation.currentStatus(bundleURL: bundleURL)
        if !status.isTranslocated {
            let resolvedHelperPath = ensureStableHelperSymlink(bundleURL: bundleURL, status: status)
            if !status.needsMoveToApplications, let helperPath = resolvedHelperPath {
                repairKnownClientConfigsIfNeeded(helperPath: helperPath)
                return
            }
        }

        if status.needsMoveToApplications {
            guard !hasPromptedOnLaunch else { return }
            hasPromptedOnLaunch = true
            DispatchQueue.main.async {
                self.promptToMoveToApplications(status: status)
            }
        }
    }

    func promptToMoveToApplications(status: AppInstallStatus? = nil) {
        let resolvedStatus = status ?? AppInstallLocation.currentStatus()
        guard resolvedStatus.needsMoveToApplications else { return }

        let appName = appDisplayName()
        NSApp.activate(ignoringOtherApps: true)

        let alert = NSAlert()
        alert.alertStyle = .informational
        alert.messageText = "Move \(appName) to Applications?"
        switch resolvedStatus {
        case .translocated:
            alert.informativeText = "Running from a temporary macOS folder breaks Agent Access and updates."
        case .readOnlyVolume:
            alert.informativeText = "Move the app out of the disk image so Agent Access and updates work."
        case .outsideApplications, .inApplications:
            alert.informativeText = "Move the app to /Applications so Agent Access and updates stay stable."
        }
        alert.addButton(withTitle: "Move to Applications")
        alert.addButton(withTitle: "Not Now")

        if alert.runModal() == .alertFirstButtonReturn {
            moveToApplications()
        }
    }

    func moveToApplications() {
        guard !isMoving else { return }
        let sourceURL = Bundle.main.bundleURL
        guard AppInstallLocation.isAppBundle(sourceURL) else { return }

        let applicationsURL = URL(fileURLWithPath: "/Applications", isDirectory: true)
        let destinationURL = applicationsURL.appendingPathComponent(sourceURL.lastPathComponent)
        let fm = FileManager.default

        guard fm.isWritableFile(atPath: applicationsURL.path) else {
            showFailureAlert(
                message: "\(appDisplayName()) doesn’t have permission to write to /Applications. Drag it into Applications in Finder, then reopen it."
            )
            return
        }

        isMoving = true
        let stagingURL = applicationsURL.appendingPathComponent(".\(sourceURL.lastPathComponent).moving.\(UUID().uuidString)")

        do {
            try fm.copyItem(at: sourceURL, to: stagingURL)
            stripQuarantine(at: stagingURL)

            if fm.fileExists(atPath: destinationURL.path) {
                do {
                    _ = try fm.replaceItemAt(destinationURL, withItemAt: stagingURL, backupItemName: nil, options: [])
                } catch {
                    try fm.removeItem(at: destinationURL)
                    try fm.moveItem(at: stagingURL, to: destinationURL)
                }
            } else {
                try fm.moveItem(at: stagingURL, to: destinationURL)
            }

            relaunch(from: destinationURL)
        } catch {
            try? fm.removeItem(at: stagingURL)
            isMoving = false
            showFailureAlert(
                message: "Couldn’t move \(appDisplayName()) to /Applications (\(error.localizedDescription)). Drag it into Applications in Finder, then reopen it."
            )
        }
    }

    private func ensureStableHelperSymlink(bundleURL: URL, status: AppInstallStatus) -> String? {
        guard let bundleHelper = AppInstallLocation.stableHelperPath(bundleURL: bundleURL, status: status) else {
            return nil
        }
        let outcome = AppInstallLocation.ensureHelperSymlink(
            targetPath: bundleHelper,
            bundleID: Bundle.main.bundleIdentifier
        )
        switch outcome {
        case let .ready(symlinkPath):
            return symlinkPath
        case let .nonSymlinkConflict(path):
            print("AppMoveManager: Refusing to overwrite non-symlink file at \(path); falling back to bundle helper.")
            return bundleHelper
        case let .failed(reason):
            print("AppMoveManager: Could not create helper symlink (\(reason)); falling back to bundle helper.")
            return bundleHelper
        }
    }

    private func repairKnownClientConfigsIfNeeded(helperPath: String) {
        let bundleID = Bundle.main.bundleIdentifier
        DispatchQueue.global(qos: .utility).async {
            let result = MCPConfigRepair.repairDefaultCursorConfig(
                currentHelperPath: helperPath,
                currentBundleID: bundleID
            )
            if result.didRepair {
                print("AppMoveManager: Repaired MCP config entries \(result.repairedKeys.joined(separator: ", ")) -> \(helperPath)")
            }
        }
    }

    private func stripQuarantine(at url: URL) {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/xattr")
        process.arguments = ["-dr", "com.apple.quarantine", url.path]
        process.standardOutput = Pipe()
        process.standardError = Pipe()
        do {
            try process.run()
            process.waitUntilExit()
        } catch {
            print("AppMoveManager: Unable to strip quarantine attribute: \(error.localizedDescription)")
        }
    }

    private func relaunch(from destinationURL: URL) {
        let config = NSWorkspace.OpenConfiguration()
        config.createsNewApplicationInstance = true
        NSWorkspace.shared.openApplication(at: destinationURL, configuration: config) { _, error in
            DispatchQueue.main.async {
                self.isMoving = false
                if let error = error {
                    self.showFailureAlert(
                        message: "\(self.appDisplayName()) was copied to /Applications, but couldn’t relaunch automatically (\(error.localizedDescription)). Open it from Applications."
                    )
                    return
                }
                NSApp.terminate(nil)
            }
        }
    }

    private func showFailureAlert(message: String) {
        NSApp.activate(ignoringOtherApps: true)
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = "Couldn’t move to Applications"
        alert.informativeText = message
        alert.addButton(withTitle: "OK")
        alert.runModal()
    }

    private func appDisplayName() -> String {
        (Bundle.main.object(forInfoDictionaryKey: "CFBundleName") as? String) ?? "Flumen"
    }
}
