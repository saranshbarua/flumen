import Foundation
#if os(macOS)
import Darwin
#endif

/// Describes where the Flumen app bundle is running from.
public enum AppInstallStatus: String, Equatable, Sendable {
    /// Installed in `/Applications` or `~/Applications` on a writable volume.
    case inApplications = "in_applications"
    /// Running from a macOS App Translocation randomized read-only path.
    case translocated = "translocated"
    /// Running from a read-only volume such as a mounted DMG.
    case readOnlyVolume = "read_only_volume"
    /// Running from a writable location outside Applications (e.g. Downloads or Desktop).
    case outsideApplications = "outside_applications"

    public var isTranslocated: Bool {
        self == .translocated
    }

    public var needsMoveToApplications: Bool {
        self != .inApplications
    }
}

/// Outcome of creating or refreshing the space-free helper symlink under `~/.flumen/bin/`.
public enum HelperSymlinkOutcome: Equatable, Sendable {
    case ready(String)
    case nonSymlinkConflict(String)
    case failed(String)

    public var path: String? {
        if case let .ready(path) = self { return path }
        return nil
    }
}

/// Command + args pair for MCP client configs, falling back to `/bin/sh -c` if the path contains whitespace.
public struct MCPLaunchCommand: Equatable, Sendable {
    public let command: String
    public let args: [String]

    public init(command: String, args: [String]) {
        self.command = command
        self.args = args
    }
}

public enum AppInstallLocation {
    private static let translocationPathMarker = "/AppTranslocation/"
    public static let productionBundleID = "com.saranshbarua.flumen"
    public static let stagingBundleID = "com.saranshbarua.flumen.staging"

    /// Returns true if the URL points to a `.app` bundle (false for `swift run` or test runners).
    public static func isAppBundle(_ url: URL) -> Bool {
        url.pathExtension.lowercased() == "app"
    }

    /// Fallback string check for macOS App Translocation paths.
    public static func isTranslocatedPath(_ path: String) -> Bool {
        path.contains(translocationPathMarker)
    }

    /// Returns true if the path contains any whitespace or newline characters.
    /// Cursor splits MCP `command` strings on whitespace, so paths with spaces fail to spawn.
    public static func containsWhitespace(_ path: String) -> Bool {
        path.rangeOfCharacter(from: .whitespacesAndNewlines) != nil
    }

    /// Derives a space-free, special-character-free symlink filename from the bundle identifier.
    public static func helperSymlinkName(bundleID: String?) -> String {
        guard let raw = bundleID?.trimmingCharacters(in: .whitespacesAndNewlines),
              !raw.isEmpty,
              raw != productionBundleID else {
            return "flumen-mcp"
        }
        if raw == stagingBundleID {
            return "flumen-mcp-staging"
        }
        let rawSuffix = raw.split(separator: ".").last.map(String.init) ?? raw
        let sanitized = rawSuffix
            .lowercased()
            .unicodeScalars
            .filter { CharacterSet.alphanumerics.contains($0) || $0 == "-" }
            .map(String.init)
            .joined()
        return sanitized.isEmpty ? "flumen-mcp" : "flumen-mcp-\(sanitized)"
    }

    /// Returns the absolute expanded symlink URL (`<home>/.flumen/bin/<name>`), never containing `~`.
    public static func helperSymlinkURL(
        bundleID: String?,
        homeDirectory: URL = FileManager.default.homeDirectoryForCurrentUser
    ) -> URL {
        homeDirectory
            .appendingPathComponent(".flumen", isDirectory: true)
            .appendingPathComponent("bin", isDirectory: true)
            .appendingPathComponent(helperSymlinkName(bundleID: bundleID))
            .standardizedFileURL
    }

    /// Creates or atomically refreshes the space-free symlink pointing to `targetPath`.
    /// Never overwrites a non-symlink file or directory at the symlink path.
    @discardableResult
    public static func ensureHelperSymlink(
        targetPath: String,
        bundleID: String?,
        homeDirectory: URL = FileManager.default.homeDirectoryForCurrentUser,
        isExecutable: (String) -> Bool = { FileManager.default.isExecutableFile(atPath: $0) }
    ) -> HelperSymlinkOutcome {
        guard !targetPath.isEmpty,
              !isTranslocatedPath(targetPath),
              isExecutable(targetPath) else {
            return .failed("Target helper is missing, non-executable, or translocated.")
        }

        let fm = FileManager.default
        let linkURL = helperSymlinkURL(bundleID: bundleID, homeDirectory: homeDirectory)
        let binDir = linkURL.deletingLastPathComponent()

        do {
            try fm.createDirectory(at: binDir, withIntermediateDirectories: true)
        } catch {
            return .failed("Could not create \(binDir.path): \(error.localizedDescription)")
        }

        // attributesOfItem does not follow symlinks, so it detects broken symlinks and distinguishes
        // symlinks from regular files/directories.
        if let attrs = try? fm.attributesOfItem(atPath: linkURL.path) {
            let fileType = attrs[.type] as? FileAttributeType
            if fileType != .typeSymbolicLink {
                return .nonSymlinkConflict(linkURL.path)
            }
            if let existingDest = try? fm.destinationOfSymbolicLink(atPath: linkURL.path),
               existingDest == targetPath {
                return .ready(linkURL.path)
            }
        }

        let tempLinkURL = binDir.appendingPathComponent(".\(linkURL.lastPathComponent).tmp.\(UUID().uuidString)")
        do {
            try fm.createSymbolicLink(atPath: tempLinkURL.path, withDestinationPath: targetPath)
        } catch {
            return .failed("Could not create temporary symlink: \(error.localizedDescription)")
        }

        #if os(macOS) || os(Linux)
        if rename(tempLinkURL.path, linkURL.path) != 0 {
            let errCode = errno
            try? fm.removeItem(at: tempLinkURL)
            return .failed("Could not atomically replace symlink (errno \(errCode)).")
        }
        return .ready(linkURL.path)
        #else
        try? fm.removeItem(at: tempLinkURL)
        return .failed("Unsupported platform.")
        #endif
    }

    /// Returns the symlink path if it exists as a symlink and resolves to `targetPath`.
    public static func validHelperSymlinkPath(
        targetPath: String,
        bundleID: String?,
        homeDirectory: URL = FileManager.default.homeDirectoryForCurrentUser
    ) -> String? {
        let fm = FileManager.default
        let linkURL = helperSymlinkURL(bundleID: bundleID, homeDirectory: homeDirectory)
        guard let attrs = try? fm.attributesOfItem(atPath: linkURL.path),
              (attrs[.type] as? FileAttributeType) == .typeSymbolicLink,
              let dest = try? fm.destinationOfSymbolicLink(atPath: linkURL.path) else {
            return nil
        }

        let resolvedDest = URL(fileURLWithPath: dest).standardizedFileURL.path
        let resolvedTarget = URL(fileURLWithPath: targetPath).standardizedFileURL.path
        guard resolvedDest == resolvedTarget else {
            return nil
        }
        return linkURL.path
    }

    /// Builds the MCP `command` and `args`. When `preferredPath` contains whitespace (for instance,
    /// if symlink creation failed or `$HOME` contains spaces), wraps it in `/bin/sh -c "exec '...'"`
    /// so clients that split `command` on whitespace still launch the helper cleanly.
    public static func mcpLaunchCommand(preferredPath: String) -> MCPLaunchCommand {
        guard containsWhitespace(preferredPath) else {
            return MCPLaunchCommand(command: preferredPath, args: [])
        }
        let escaped = preferredPath.replacingOccurrences(of: "'", with: "'\\''")
        return MCPLaunchCommand(command: "/bin/sh", args: ["-c", "exec '\(escaped)'"])
    }

    /// Pure classification helper so install-location detection can be unit tested deterministically.
    public static func classify(
        bundleURL: URL,
        homeDirectory: URL,
        isSecTranslocated: Bool,
        isVolumeReadOnly: Bool
    ) -> AppInstallStatus {
        let rawPath = bundleURL.path
        let standardizedPath = bundleURL.standardizedFileURL.path
        if isSecTranslocated || isTranslocatedPath(rawPath) || isTranslocatedPath(standardizedPath) {
            return .translocated
        }

        let systemAppsPrefix = "/Applications/"
        let userAppsDir = homeDirectory
            .appendingPathComponent("Applications", isDirectory: true)
            .standardizedFileURL
            .path
        let userAppsPrefix = userAppsDir.hasSuffix("/") ? userAppsDir : userAppsDir + "/"

        let inApplicationsFolder =
            standardizedPath.hasPrefix(systemAppsPrefix) ||
            standardizedPath.hasPrefix(userAppsPrefix)

        if inApplicationsFolder && !isVolumeReadOnly {
            return .inApplications
        }
        if isVolumeReadOnly {
            return .readOnlyVolume
        }
        return .outsideApplications
    }

    /// Inspects the running process's bundle URL using `SecTranslocateIsTranslocatedURL`
    /// (loaded via `dlsym` from `Security.framework`), path fallback, and volume writability.
    public static func currentStatus(
        bundleURL: URL = Bundle.main.bundleURL,
        homeDirectory: URL = FileManager.default.homeDirectoryForCurrentUser
    ) -> AppInstallStatus {
        let secTranslocated = querySecTranslocate(bundleURL)
        let readOnly = (try? bundleURL.resourceValues(forKeys: [.volumeIsReadOnlyKey]).volumeIsReadOnly) ?? false
        return classify(
            bundleURL: bundleURL,
            homeDirectory: homeDirectory,
            isSecTranslocated: secTranslocated,
            isVolumeReadOnly: readOnly
        )
    }

    /// Returns a stable, non-translocated path to `flumen-mcp`, or `nil` when translocated.
    public static func stableHelperPath(
        bundleURL: URL = Bundle.main.bundleURL,
        status: AppInstallStatus? = nil,
        isExecutable: (String) -> Bool = { FileManager.default.isExecutableFile(atPath: $0) }
    ) -> String? {
        let resolvedStatus = status ?? currentStatus(bundleURL: bundleURL)
        if resolvedStatus.isTranslocated || isTranslocatedPath(bundleURL.path) {
            return nil
        }

        let bundleHelper = bundleURL
            .appendingPathComponent("Contents/Helpers/flumen-mcp")
            .standardizedFileURL
            .path
        if !isTranslocatedPath(bundleHelper) && isExecutable(bundleHelper) {
            return bundleHelper
        }

        let fallback = "/Applications/Flumen.app/Contents/Helpers/flumen-mcp"
        return fallback
    }

    /// Calls Apple's `SecTranslocateIsTranslocatedURL` SPI dynamically from Security.framework.
    private static func querySecTranslocate(_ url: URL) -> Bool {
        #if os(macOS)
        let frameworkPath = "/System/Library/Frameworks/Security.framework/Security"
        guard let handle = dlopen(frameworkPath, RTLD_LAZY) else {
            return false
        }
        defer { dlclose(handle) }

        guard let symbol = dlsym(handle, "SecTranslocateIsTranslocatedURL") else {
            return false
        }

        typealias SecTranslocateFn = @convention(c) (
            CFURL,
            UnsafeMutablePointer<Bool>,
            UnsafeMutablePointer<Unmanaged<CFError>?>?
        ) -> Bool

        let fn = unsafeBitCast(symbol, to: SecTranslocateFn.self)
        var isTranslocated = false
        var cfError: Unmanaged<CFError>?
        let ok = fn(url as CFURL, &isTranslocated, &cfError)
        _ = cfError?.takeRetainedValue()
        return ok && isTranslocated
        #else
        return false
        #endif
    }
}
