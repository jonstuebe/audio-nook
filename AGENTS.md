# Audio Nook

A macOS Audiobookshelf client built with React on nitro-ui-macos. Read [README.md](README.md) for
install, run, test, build and release, and [docs/architecture.md](docs/architecture.md) for how the
code fits together.

- Bun is pinned in `mise.toml`. `bun install` generates the native modules' bindings and runs
  `nitro-ui prepare`.
- Check changes with `bun run typecheck` and `bun test test` (the data layer against
  `test/mock.ts`). Run the app against the mock server (`bun run mock`) with
  `bun run macos:start` and `bun run macos:dev`; drive the window with agent-desktop.
- Debug builds are **Audio Nook Dev** (`com.audionook.app.dev`) and run beside an installed
  **Audio Nook** (`com.audionook.app`) without sharing its state. Don't launch a Release build
  while the installed app is running: they share a bundle ID and single-instance lock.

## NitroUI

Before working on this app, run `bun run nitro-ui upgrade --json` to check whether an SDK upgrade needs native project changes. When migrations are pending, read the skill and guides returned by that command. Apply them within the user's requested scope, or report the pending work. Do not mark migrations complete until their native changes have been validated.

Use the [nitro-ui skill](.agents/skills/nitro-ui/SKILL.md) to find and read the SDK package documentation relevant to the task.

Use [nitro-ui-migrate-react-native](.agents/skills/nitro-ui-migrate-react-native/SKILL.md) when porting an existing React Native or Expo app from source.

Use [nitro-ui-performance](.agents/skills/nitro-ui-performance/SKILL.md) when adding remote images, reviewing a feature for performance, or profiling the app.

This app is macOS-only: the `ios/` and `android/` projects `create` made were removed. Local Nitro modules live in `Modules/`, with their specs, Swift and Kotlin implementations, and native build manifests. `.nitro/` contains disposable build metadata and links to those sources. Run `bun run nitro-ui prepare` after changing module configuration or specs; do not edit generated files in `.nitro/`.

When NitroUI seems to be missing a feature, prop, or API, start with [nitro-ui-missing-api](.agents/skills/nitro-ui-missing-api/SKILL.md). For app-specific native functionality, use [nitro-ui-native-code](.agents/skills/nitro-ui-native-code/SKILL.md) to create or extend an app-local module or native view. The CLI scaffolds modules with `bun run nitro-ui module FeatureName`.

## macOS

Use the [nitro-ui-macos skill](.agents/skills/nitro-ui-macos/SKILL.md) when adding, running, building, or debugging macOS support, writing macOS-only code, or using `nitro-ui-desktop`.

`macos/` is a permanent, user-owned native project (`macos/config.json`, `macos/Package.swift`, `macos/Sources/`, `macos/Info.plist`, `macos/Entitlements.plist`). `.nitro/macos/` contains disposable staged packages and build output. Run `bun run macos:prepare` after changing native module configuration or specs; do not edit generated files in `.nitro/`.
