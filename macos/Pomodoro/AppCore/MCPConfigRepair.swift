import Foundation

public struct MCPConfigRepairResult: Equatable, Sendable {
    public let repairedKeys: [String]
    public let backupURL: URL?
    public let skippedReason: String?

    public var didRepair: Bool { !repairedKeys.isEmpty }

    public init(repairedKeys: [String], backupURL: URL? = nil, skippedReason: String? = nil) {
        self.repairedKeys = repairedKeys
        self.backupURL = backupURL
        self.skippedReason = skippedReason
    }
}

/// Surgically repairs broken, whitespace-containing, or translocated Flumen MCP entries
/// in known client configs (e.g. `~/.cursor/mcp.json`) when Flumen launches from a stable location.
public enum MCPConfigRepair {
    public static func defaultCursorConfigURL(
        homeDirectory: URL = FileManager.default.homeDirectoryForCurrentUser
    ) -> URL {
        homeDirectory
            .appendingPathComponent(".cursor", isDirectory: true)
            .appendingPathComponent("mcp.json")
    }

    /// Repairs `~/.cursor/mcp.json` if it exists and contains broken/translocated/whitespace Flumen entries.
    @discardableResult
    public static func repairDefaultCursorConfig(
        currentHelperPath: String,
        currentBundleID: String?,
        homeDirectory: URL = FileManager.default.homeDirectoryForCurrentUser
    ) -> MCPConfigRepairResult {
        let configURL = defaultCursorConfigURL(homeDirectory: homeDirectory)
        return repair(
            configURL: configURL,
            currentHelperPath: currentHelperPath,
            currentBundleID: currentBundleID
        )
    }

    /// Inspects `configURL` and updates ONLY Flumen server entries (matched by `env.FLUMEN_BUNDLE_ID`
    /// or helper path, regardless of server key name) whose `command` is translocated, contains
    /// whitespace, or no longer exists on disk. Never modifies other MCP servers or unrelated top-level
    /// keys. Creates a `.flumen-backup` copy before atomically replacing `configURL`.
    @discardableResult
    public static func repair(
        configURL: URL,
        currentHelperPath: String,
        currentBundleID: String?,
        fileExists: (String) -> Bool = { FileManager.default.fileExists(atPath: $0) }
    ) -> MCPConfigRepairResult {
        guard !currentHelperPath.isEmpty,
              !AppInstallLocation.isTranslocatedPath(currentHelperPath) else {
            return MCPConfigRepairResult(repairedKeys: [], skippedReason: "unstable_target_path")
        }

        let fm = FileManager.default
        guard fm.fileExists(atPath: configURL.path) else {
            return MCPConfigRepairResult(repairedKeys: [], skippedReason: "config_missing")
        }

        guard let rawData = try? Data(contentsOf: configURL),
              var root = (try? JSONSerialization.jsonObject(with: rawData, options: [])) as? [String: Any],
              var servers = root["mcpServers"] as? [String: Any] else {
            return MCPConfigRepairResult(repairedKeys: [], skippedReason: "invalid_or_missing_mcpServers")
        }

        let targetLaunch = AppInstallLocation.mcpLaunchCommand(preferredPath: currentHelperPath)
        var repairedKeys: [String] = []

        for (key, value) in servers {
            guard var entry = value as? [String: Any],
                  let command = entry["command"] as? String else {
                continue
            }

            let env = entry["env"] as? [String: Any]
            let entryBundleID = env?["FLUMEN_BUNDLE_ID"] as? String
            let existingArgs = entry["args"] as? [String] ?? []

            guard isFlumenEntry(command: command, args: existingArgs, entryBundleID: entryBundleID) else {
                continue
            }

            // Respect entries explicitly bound to a different Flumen bundle ID (e.g. prod vs staging).
            if let entryBundleID,
               let currentBundleID,
               !entryBundleID.isEmpty,
               entryBundleID != currentBundleID {
                continue
            }

            let needsRepair =
                AppInstallLocation.isTranslocatedPath(command) ||
                AppInstallLocation.containsWhitespace(command) ||
                !fileExists(command)

            let alreadyMatches = (command == targetLaunch.command && existingArgs == targetLaunch.args)
            guard needsRepair, !alreadyMatches else {
                continue
            }

            entry["command"] = targetLaunch.command
            if entry["args"] != nil || !targetLaunch.args.isEmpty {
                entry["args"] = targetLaunch.args
            }
            servers[key] = entry
            repairedKeys.append(key)
        }

        guard !repairedKeys.isEmpty else {
            return MCPConfigRepairResult(repairedKeys: [], skippedReason: "no_broken_flumen_entries")
        }

        repairedKeys.sort()
        root["mcpServers"] = servers

        guard let encoded = try? JSONSerialization.data(
            withJSONObject: root,
            options: [.prettyPrinted, .sortedKeys]
        ) else {
            return MCPConfigRepairResult(repairedKeys: [], skippedReason: "encode_failed")
        }

        let backupURL = configURL.appendingPathExtension("flumen-backup")
        do {
            try rawData.write(to: backupURL, options: .atomic)
            try encoded.write(to: configURL, options: .atomic)
            return MCPConfigRepairResult(repairedKeys: repairedKeys, backupURL: backupURL)
        } catch {
            return MCPConfigRepairResult(repairedKeys: [], skippedReason: "write_failed")
        }
    }

    private static func isFlumenEntry(command: String, args: [String], entryBundleID: String?) -> Bool {
        if let entryBundleID, entryBundleID.hasPrefix("com.saranshbarua.flumen") {
            return true
        }
        if command.hasSuffix("/Contents/Helpers/flumen-mcp") ||
            command.hasSuffix("/Contents/MacOS/Flumen") ||
            command.hasSuffix("/flumen-mcp") ||
            command.hasSuffix("/flumen-mcp-staging") {
            return true
        }
        if command == "/bin/sh" && args.contains(where: { $0.contains("flumen-mcp") }) {
            return true
        }
        return false
    }
}
