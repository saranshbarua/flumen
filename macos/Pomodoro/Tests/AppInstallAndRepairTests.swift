import XCTest
@testable import FlumenCore

final class AppInstallLocationTests: XCTestCase {
    private let home = URL(fileURLWithPath: "/Users/saransh", isDirectory: true)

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

        let stableHelper = "/Applications/Flumen.app/Contents/Helpers/flumen-mcp"
        let result = MCPConfigRepair.repair(
            configURL: configURL,
            currentHelperPath: stableHelper,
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
        XCTAssertEqual(flumen["command"] as? String, stableHelper)
        let flumenEnv = try XCTUnwrap(flumen["env"] as? [String: String])
        XCTAssertEqual(flumenEnv["FLUMEN_BUNDLE_ID"], "com.saranshbarua.flumen.staging")

        let linear = try XCTUnwrap(servers["linear"] as? [String: Any])
        XCTAssertEqual(linear["command"] as? String, "/usr/local/bin/linear-mcp")
        XCTAssertEqual(linear["args"] as? [String], ["--stdio"])
    }

    func testRepairsMissingFlumenPathAndSkipsValidExistingPath() throws {
        let configURL = tempDir.appendingPathComponent("mcp.json")
        let stableHelper = "/Applications/Flumen.app/Contents/Helpers/flumen-mcp"

        let broken: [String: Any] = [
            "mcpServers": [
                "flumen": [
                    "command": "/Users/saransh/Downloads/Flumen.app/Contents/Helpers/flumen-mcp",
                    "args": [] as [String]
                ]
            ]
        ]
        try JSONSerialization.data(withJSONObject: broken).write(to: configURL)

        let first = MCPConfigRepair.repair(
            configURL: configURL,
            currentHelperPath: stableHelper,
            currentBundleID: "com.saranshbarua.flumen",
            fileExists: { $0 == stableHelper }
        )
        XCTAssertEqual(first.repairedKeys, ["flumen"])

        // Running again when the entry now points to an existing stable path is a no-op.
        let second = MCPConfigRepair.repair(
            configURL: configURL,
            currentHelperPath: stableHelper,
            currentBundleID: "com.saranshbarua.flumen",
            fileExists: { $0 == stableHelper }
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
            currentHelperPath: "/Applications/Flumen.app/Contents/Helpers/flumen-mcp",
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
            currentHelperPath: "/Applications/Flumen.app/Contents/Helpers/flumen-mcp",
            currentBundleID: "com.saranshbarua.flumen"
        )
        XCTAssertEqual(missing.skippedReason, "config_missing")

        let badURL = tempDir.appendingPathComponent("bad.json")
        try Data("{not valid json".utf8).write(to: badURL)
        let bad = MCPConfigRepair.repair(
            configURL: badURL,
            currentHelperPath: "/Applications/Flumen.app/Contents/Helpers/flumen-mcp",
            currentBundleID: "com.saranshbarua.flumen"
        )
        XCTAssertEqual(bad.skippedReason, "invalid_or_missing_mcpServers")
    }
}
