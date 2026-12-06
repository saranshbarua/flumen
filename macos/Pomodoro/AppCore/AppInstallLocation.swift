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

public enum AppInstallLocation {
    private static let translocationPathMarker = "/AppTranslocation/"

    /// Returns true if the URL points to a `.app` bundle (false for `swift run` or test runners).
    public static func isAppBundle(_ url: URL) -> Bool {
        url.pathExtension.lowercased() == "app"
    }

    /// Fallback string check for macOS App Translocation paths.
    public static func isTranslocatedPath(_ path: String) -> Bool {
        path.contains(translocationPathMarker)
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
