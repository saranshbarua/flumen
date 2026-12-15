import Foundation
import MCP

/// MCP 2025-11-25 `serverInfo` brand metadata for Flumen (p2 Gerstner mark).
///
/// Places compact 64x64 base64 `data:image/png` icons first so MCP clients
/// (including Cursor and offline clients) render the mark immediately without
/// hitting network errors or 404s before GitHub Pages deploys `docs/`, followed
/// by hosted GitHub Pages HTTPS PNGs (256x256) and SVGs ("any").
enum FlumenMCPIcons {
    static let title = "Flumen"
    static let websiteUrl = "https://saranshbarua.github.io/flumen/"

    static let serverIcons: [Icon] = [
        Icon(
            src: "data:image/png;base64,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",
            mimeType: "image/png",
            sizes: ["64x64"],
            theme: .light
        ),
        Icon(
            src: "data:image/png;base64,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",
            mimeType: "image/png",
            sizes: ["64x64"],
            theme: .dark
        ),
        Icon(
            src: "https://saranshbarua.github.io/flumen/assets/mcp-icon-light-256.png",
            mimeType: "image/png",
            sizes: ["256x256"],
            theme: .light
        ),
        Icon(
            src: "https://saranshbarua.github.io/flumen/assets/mcp-icon-dark-256.png",
            mimeType: "image/png",
            sizes: ["256x256"],
            theme: .dark
        ),
        Icon(
            src: "https://saranshbarua.github.io/flumen/assets/flumen-mark-light-red.svg",
            mimeType: "image/svg+xml",
            sizes: ["any"],
            theme: .light
        ),
        Icon(
            src: "https://saranshbarua.github.io/flumen/assets/flumen-mark-dark-red.svg",
            mimeType: "image/svg+xml",
            sizes: ["any"],
            theme: .dark
        )
    ]

    static func jsonObjects(for icons: [Icon] = serverIcons) -> [[String: Any]] {
        icons.map { icon in
            var object: [String: Any] = ["src": icon.src]
            if let mimeType = icon.mimeType {
                object["mimeType"] = mimeType
            }
            if let sizes = icon.sizes {
                object["sizes"] = sizes
            }
            if let theme = icon.theme {
                object["theme"] = theme.rawValue
            }
            return object
        }
    }
}
