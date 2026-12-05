# MCP icon source

`mcp-icon.png` (256×256) is the light-red p2 Gerstner Flumen mark kept as a local reference copy of `docs/assets/mcp-icon-light-256.png`.

`FlumenMCPIcons.swift` exposes themed (`light` / `dark`) `serverInfo.icons` and `serverInfo.websiteUrl` in the MCP `initialize` response per the 2025-11-25 specification:

- Hosted GitHub Pages PNGs (`256x256`) and SVGs (`any`) under `https://saranshbarua.github.io/flumen/assets/`
- Embedded 64×64 base64 `data:image/png` fallbacks so clients can render the mark offline or before `docs/` is deployed from `main`

Tools, resources, and prompts omit optional icon fields to keep list payloads compact and compatible.
