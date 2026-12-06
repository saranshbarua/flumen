import XCTest
@testable import FlumenCore

final class AppInstallLocationTests: XCTestCase {
    private let home = URL(fileURLWithPath: "/Users/saransh", isDirectory: true)
    private var tempDir: URL!

    override func setUpWithError() throws {
        tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("flumen-install-tests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        if let tempDir {
            try? FileManager.default.removeItem(at: tempDir)
        }
    }

    func testClassifiesSystemAndUserApplicationsAsInApplications() {
        let systemApp = URL(fileURLWithPath: "/Applications/Flumen.app")
        XCTAssertEqual(
            AppInstallLocation.classify(bundleURL: systemApp, homeDirectory: home, isSecTranslocated: false, isVolumeReadOnly: false),
            .inApplications
        )
        XCTAssertFalse(AppInstallStatus.inApplications.needsMoveToApplications)
        XCTAssertFalse(AppInstallStatus.inApplications.isTranslocated)

        let userApp = URL(fileURLWithPath: "/Users/saransh/Applications/Flumen.app")
        XCTAssertEqual(
            AppInstallLocation.classify(bundleURL: userApp, homeDirectory: home, isSecTranslocated: false, isVolumeReadOnly: false),
            .inApplications
        )
    }

    func testClassifiesSecTranslocateOrTranslocationPathAsTranslocated() {
        let translocatedURL = URL(
            fileURLWithPath: "/private/var/folders/ab/cd/T/AppTranslocation/11111111-2222-3333-4444-555555555555/d/Flumen.app"
        )
        XCTAssertEqual(
            AppInstallLocation.classify(bundleURL: translocatedURL, homeDirectory: home, isSecTranslocated: false, isVolumeReadOnly: true),
            .translocated
        )

        let flaggedBySec = URL(fileURLWithPath: "/Users/saransh/Downloads/Flumen.app")
        XCTAssertEqual(
            AppInstallLocation.classify(bundleURL: flaggedBySec, homeDirectory: home, isSecTranslocated: true, isVolumeReadOnly: false),
            .translocated
        )
        XCTAssertTrue(AppInstallStatus.translocated.isTranslocated)
        XCTAssertTrue(AppInstallStatus.translocated.needsMoveToApplications)
    }

    func testClassifiesReadOnlyVolumeAndDownloadsSensibly() {
        let dmgURL = URL(fileURLWithPath: "/Volumes/Flumen/Flumen.app")
        XCTAssertEqual(
            AppInstallLocation.classify(bundleURL: dmgURL, homeDirectory: home, isSecTranslocated: false, isVolumeReadOnly: true),
            .readOnlyVolume
        )

        let downloadsURL = URL(fileURLWithPath: "/Users/saransh/Downloads/Flumen.app")
        XCTAssertEqual(
            AppInstallLocation.classify(bundleURL: downloadsURL, homeDirectory: home, isSecTranslocated: false, isVolumeReadOnly: false),
            .outsideApplications
        )
    }

    func testStableHelperPathRefusesTranslocatedBundle() {
        let translocatedURL = URL(
            fileURLWithPath: "/private/var/folders/ab/cd/T/AppTranslocation/UUID/d/Flumen.app"
        )
        XCTAssertNil(
            AppInstallLocation.stableHelperPath(
                bundleURL: translocatedURL,
                status: .translocated,
                isExecutable: { _ in true }
            )
        )

        let appsURL = URL(fileURLWithPath: "/Applications/Flumen.app")
        XCTAssertEqual(
            AppInstallLocation.stableHelperPath(
                bundleURL: appsURL,
                status: .inApplications,
                isExecutable: { $0 == "/Applications/Flumen.app/Contents/Helpers/flumen-mcp" }
            ),
            "/Applications/Flumen.app/Contents/Helpers/flumen-mcp"
        )
    }

    func testIsAppBundleDetectsAppExtension() {
        XCTAssertTrue(AppInstallLocation.isAppBundle(URL(fileURLWithPath: "/Applications/Flumen.app")))
        XCTAssertFalse(AppInstallLocation.isAppBundle(URL(fileURLWithPath: "/usr/local/bin/flumen")))
    }

    func testHelperSymlinkNamingAndAbsoluteURL() {
        XCTAssertEqual(AppInstallLocation.helperSymlinkName(bundleID: "com.saranshbarua.flumen"), "flumen-mcp")
        XCTAssertEqual(AppInstallLocation.helperSymlinkName(bundleID: nil), "flumen-mcp")
        XCTAssertEqual(AppInstallLocation.helperSymlinkName(bundleID: "com.saranshbarua.flumen.staging"), "flumen-mcp-staging")
        XCTAssertEqual(AppInstallLocation.helperSymlinkName(bundleID: "com.saranshbarua.flumen.Beta 2!"), "flumen-mcp-beta2")

        let url = AppInstallLocation.helperSymlinkURL(
            bundleID: "com.saranshbarua.flumen.staging",
            homeDirectory: home
        )
        XCTAssertEqual(url.path, "/Users/saransh/.flumen/bin/flumen-mcp-staging")
        XCTAssertFalse(url.path.contains("~"))
        XCTAssertFalse(AppInstallLocation.containsWhitespace(url.path))
    }

    func testEnsureHelperSymlinkCreatesRefreshesAndNeverOverwritesRegularFile() throws {
        let fakeHome = tempDir.appendingPathComponent("home", isDirectory: true)
        let helperA = tempDir.appendingPathComponent("Flumen Staging.app/Contents/Helpers/flumen-mcp")
        let helperB = tempDir.appendingPathComponent("Flumen Staging 2.app/Contents/Helpers/flumen-mcp")
        try FileManager.default.createDirectory(at: helperA.deletingLastPathComponent(), withIntermediateDirectories: true)
        try FileManager.default.createDirectory(at: helperB.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data("#!/bin/sh\necho A\n".utf8).write(to: helperA)
        try Data("#!/bin/sh\necho B\n".utf8).write(to: helperB)
        try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: helperA.path)
        try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: helperB.path)

        // 1. Creates ~/.flumen/bin and symlink
        let created = AppInstallLocation.ensureHelperSymlink(
            targetPath: helperA.path,
            bundleID: "com.saranshbarua.flumen.staging",
            homeDirectory: fakeHome
        )
        let expectedLink = fakeHome.appendingPathComponent(".flumen/bin/flumen-mcp-staging").standardizedFileURL.path
        XCTAssertEqual(created, .ready(expectedLink))
        XCTAssertEqual(
            AppInstallLocation.validHelperSymlinkPath(
                targetPath: helperA.path,
                bundleID: "com.saranshbarua.flumen.staging",
                homeDirectory: fakeHome
            ),
            expectedLink
        )
        XCTAssertNil(
            AppInstallLocation.validHelperSymlinkPath(
                targetPath: helperB.path,
                bundleID: "com.saranshbarua.flumen.staging",
                homeDirectory: fakeHome
            )
        )

        // 2. Atomically replaces stale/broken symlink
        try FileManager.default.removeItem(at: helperA)
        let refreshed = AppInstallLocation.ensureHelperSymlink(
            targetPath: helperB.path,
            bundleID: "com.saranshbarua.flumen.staging",
            homeDirectory: fakeHome
        )
        XCTAssertEqual(refreshed, .ready(expectedLink))
        XCTAssertEqual(try FileManager.default.destinationOfSymbolicLink(atPath: expectedLink), helperB.path)

        // 3. Never overwrites a regular file at the symlink path
        let prodLinkURL = AppInstallLocation.helperSymlinkURL(
            bundleID: "com.saranshbarua.flumen",
            homeDirectory: fakeHome
        )
        let sentinel = Data("do-not-overwrite".utf8)
        try sentinel.write(to: prodLinkURL)
        let conflict = AppInstallLocation.ensureHelperSymlink(
            targetPath: helperB.path,
            bundleID: "com.saranshbarua.flumen",
            homeDirectory: fakeHome
        )
        XCTAssertEqual(conflict, .nonSymlinkConflict(prodLinkURL.path))
        XCTAssertEqual(try Data(contentsOf: prodLinkURL), sentinel)
    }

    func testWhitespaceDetectionAndShellFallbackExecution() throws {
        let cleanPath = "/Users/saransh/.flumen/bin/flumen-mcp-staging"
        XCTAssertFalse(AppInstallLocation.containsWhitespace(cleanPath))
        XCTAssertEqual(
            AppInstallLocation.mcpLaunchCommand(preferredPath: cleanPath),
            MCPLaunchCommand(command: cleanPath, args: [])
        )

        let spacedPath = "/Applications/Flumen Staging.app/Contents/Helpers/flumen-mcp"
        XCTAssertTrue(AppInstallLocation.containsWhitespace(spacedPath))
        XCTAssertEqual(
            AppInstallLocation.mcpLaunchCommand(preferredPath: spacedPath),
            MCPLaunchCommand(command: "/bin/sh", args: ["-c", "exec '\(spacedPath)'"])
        )

        // Verify /bin/sh fallback actually spawns a helper located at a path with spaces and a single quote.
        let helperURL = tempDir.appendingPathComponent("Flumen 'Staging' App/flumen-mcp")
        try FileManager.default.createDirectory(at: helperURL.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data("#!/bin/sh\nprintf 'flumen-ok'\n".utf8).write(to: helperURL)
        try FileManager.default.setAttributes([.posixPermissions: 0o755], ofItemAtPath: helperURL.path)

        let launch = AppInstallLocation.mcpLaunchCommand(preferredPath: helperURL.path)
        XCTAssertEqual(launch.command, "/bin/sh")

        let process = Process()
        process.executableURL = URL(fileURLWithPath: launch.command)
        process.arguments = launch.args
        let pipe = Pipe()
        process.standardOutput = pipe
        try process.run()
        process.waitUntilExit()

        XCTAssertEqual(process.terminationStatus, 0)
        let output = String(data: pipe.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8)
        XCTAssertEqual(output, "flumen-ok")
    }
}

final class MCPConfigRepairTests: XCTestCase {
    private var tempDir: URL!

    override func setUpWithError() throws {
        tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("flumen-mcp-repair-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        if let tempDir {
            try? FileManager.default.removeItem(at: tempDir)
        }
    }

    func testRepairsTranslocatedFlumenEntryPreservingOtherServersAndCreatingBackup() throws {
        let configURL = tempDir.appendingPathComponent("mcp.json")
        let original: [String: Any] = [
            "otherTopLevel": true,
            "mcpServers": [
                "flumen": [
                    "command": "/private/var/folders/xx/yy/T/AppTranslocation/ABCD/d/Flumen.app/Contents/Helpers/flumen-mcp",
                    "args": [] as [String],
                    "env": ["FLUMEN_BUNDLE_ID": "com.saranshbarua.flumen.staging"]
                ],
                "linear": [
                    "command": "/usr/local/bin/linear-mcp",
                    "args": ["--stdio"]
                ]
            ]
        ]
        let originalData = try JSONSerialization.data(withJSONObject: original, options: [.prettyPrinted, .sortedKeys])
        try originalData.write(to: configURL)

        let symlinkHelper = "/Users/saransh/.flumen/bin/flumen-mcp-staging"
        let result = MCPConfigRepair.repair(
            configURL: configURL,
            currentHelperPath: symlinkHelper,
            currentBundleID: "com.saranshbarua.flumen.staging",
            fileExists: { _ in false }
        )

        XCTAssertTrue(result.didRepair)
        XCTAssertEqual(result.repairedKeys, ["flumen"])
        XCTAssertNotNil(result.backupURL)
        XCTAssertEqual(try Data(contentsOf: XCTUnwrap(result.backupURL)), originalData)

        let updatedData = try Data(contentsOf: configURL)
        let updated = try XCTUnwrap(JSONSerialization.jsonObject(with: updatedData) as? [String: Any])
        XCTAssertEqual(updated["otherTopLevel"] as? Bool, true)

        let servers = try XCTUnwrap(updated["mcpServers"] as? [String: Any])
        let flumen = try XCTUnwrap(servers["flumen"] as? [String: Any])
        XCTAssertEqual(flumen["command"] as? String, symlinkHelper)
        let flumenEnv = try XCTUnwrap(flumen["env"] as? [String: String])
        XCTAssertEqual(flumenEnv["FLUMEN_BUNDLE_ID"], "com.saranshbarua.flumen.staging")

        let linear = try XCTUnwrap(servers["linear"] as? [String: Any])
        XCTAssertEqual(linear["command"] as? String, "/usr/local/bin/linear-mcp")
        XCTAssertEqual(linear["args"] as? [String], ["--stdio"])
    }

    func testRepairsWhitespaceCommandMatchedByEnvOrPathRegardlessOfKeyName() throws {
        let configURL = tempDir.appendingPathComponent("mcp.json")
        let spacedCommand = "/Applications/Flumen Staging.app/Contents/Helpers/flumen-mcp"
        let symlinkHelper = "/Users/saransh/.flumen/bin/flumen-mcp-staging"
        let original: [String: Any] = [
            "mcpServers": [
                "flumen staging fix": [
                    "command": spacedCommand,
                    "args": [] as [String],
                    "env": ["FLUMEN_BUNDLE_ID": "com.saranshbarua.flumen.staging"]
                ],
                "other": [
                    "command": "/Applications/Some Other App/bin/tool",
                    "args": [] as [String]
                ]
            ]
        ]
        try JSONSerialization.data(withJSONObject: original, options: [.prettyPrinted, .sortedKeys]).write(to: configURL)

        // Even though the spaced path exists on disk, whitespace in command triggers repair.
        let result = MCPConfigRepair.repair(
            configURL: configURL,
            currentHelperPath: symlinkHelper,
            currentBundleID: "com.saranshbarua.flumen.staging",
            fileExists: { _ in true }
        )

        XCTAssertEqual(result.repairedKeys, ["flumen staging fix"])
        XCTAssertNotNil(result.backupURL)

        let updatedData = try Data(contentsOf: configURL)
        let updated = try XCTUnwrap(JSONSerialization.jsonObject(with: updatedData) as? [String: Any])
        let servers = try XCTUnwrap(updated["mcpServers"] as? [String: Any])

        let flumenEntry = try XCTUnwrap(servers["flumen staging fix"] as? [String: Any])
        XCTAssertEqual(flumenEntry["command"] as? String, symlinkHelper)
        XCTAssertEqual(flumenEntry["args"] as? [String], [])

        let otherEntry = try XCTUnwrap(servers["other"] as? [String: Any])
        XCTAssertEqual(otherEntry["command"] as? String, "/Applications/Some Other App/bin/tool")
    }

    func testRepairsMissingFlumenPathAndSkipsValidExistingPath() throws {
        let configURL = tempDir.appendingPathComponent("mcp.json")
        let symlinkHelper = "/Users/saransh/.flumen/bin/flumen-mcp"

        let broken: [String: Any] = [
            "mcpServers": [
                "custom-key": [
                    "command": "/Users/saransh/Downloads/Flumen.app/Contents/Helpers/flumen-mcp",
                    "args": [] as [String]
                ]
            ]
        ]
        try JSONSerialization.data(withJSONObject: broken).write(to: configURL)

        let first = MCPConfigRepair.repair(
            configURL: configURL,
            currentHelperPath: symlinkHelper,
            currentBundleID: "com.saranshbarua.flumen",
            fileExists: { $0 == symlinkHelper }
        )
        XCTAssertEqual(first.repairedKeys, ["custom-key"])

        // Running again when the entry now points to an existing space-free path is a no-op.
        let second = MCPConfigRepair.repair(
            configURL: configURL,
            currentHelperPath: symlinkHelper,
            currentBundleID: "com.saranshbarua.flumen",
            fileExists: { $0 == symlinkHelper }
        )
        XCTAssertFalse(second.didRepair)
        XCTAssertEqual(second.skippedReason, "no_broken_flumen_entries")
    }

    func testDoesNotModifyDifferentBundleIDOrRunWithTranslocatedTarget() throws {
        let configURL = tempDir.appendingPathComponent("mcp.json")
        let stagingEntry: [String: Any] = [
            "mcpServers": [
                "flumen": [
                    "command": "/private/var/folders/xx/T/AppTranslocation/1234/d/Flumen.app/Contents/Helpers/flumen-mcp",
                    "env": ["FLUMEN_BUNDLE_ID": "com.saranshbarua.flumen.staging"]
                ]
            ]
        ]
        try JSONSerialization.data(withJSONObject: stagingEntry).write(to: configURL)

        let mismatched = MCPConfigRepair.repair(
            configURL: configURL,
            currentHelperPath: "/Users/saransh/.flumen/bin/flumen-mcp",
            currentBundleID: "com.saranshbarua.flumen",
            fileExists: { _ in false }
        )
        XCTAssertFalse(mismatched.didRepair)

        let unstableTarget = MCPConfigRepair.repair(
            configURL: configURL,
            currentHelperPath: "/private/var/folders/xx/T/AppTranslocation/9999/d/Flumen.app/Contents/Helpers/flumen-mcp",
            currentBundleID: "com.saranshbarua.flumen.staging",
            fileExists: { _ in false }
        )
        XCTAssertFalse(unstableTarget.didRepair)
        XCTAssertEqual(unstableTarget.skippedReason, "unstable_target_path")
    }

    func testSkipsMissingOrMalformedConfigGracefully() throws {
        let missingURL = tempDir.appendingPathComponent("does-not-exist.json")
        let missing = MCPConfigRepair.repair(
            configURL: missingURL,
            currentHelperPath: "/Users/saransh/.flumen/bin/flumen-mcp",
            currentBundleID: "com.saranshbarua.flumen"
        )
        XCTAssertEqual(missing.skippedReason, "config_missing")

        let badURL = tempDir.appendingPathComponent("bad.json")
        try Data("{not valid json".utf8).write(to: badURL)
        let bad = MCPConfigRepair.repair(
            configURL: badURL,
            currentHelperPath: "/Users/saransh/.flumen/bin/flumen-mcp",
            currentBundleID: "com.saranshbarua.flumen"
        )
        XCTAssertEqual(bad.skippedReason, "invalid_or_missing_mcpServers")
    }
}
