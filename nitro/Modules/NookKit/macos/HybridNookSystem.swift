internal import AppKit
internal import Foundation
internal import NitroModules

/// macOS's semantic colours, resolved for light or dark, so the JS theme follows the system's
/// accent colour and contrast settings instead of hard-coded values.
final class HybridNookSystem: HybridNookSystemSpec {
  nonisolated(unsafe) private static var listener: (any Callback<(), Void>)?
  nonisolated(unsafe) private static var observers: [NSObjectProtocol] = []

  static func colors(dark: Bool) throws -> NookColors {
    let appearance = NSAppearance(named: dark ? .darkAqua : .aqua) ?? NSAppearance.currentDrawing()
    var result: NookColors?
    appearance.performAsCurrentDrawingAppearance {
      func hex(_ color: NSColor) -> String {
        guard let c = color.usingColorSpace(.sRGB) else { return "#00000000" }
        let r = Int((c.redComponent * 255).rounded()), g = Int((c.greenComponent * 255).rounded())
        let b = Int((c.blueComponent * 255).rounded()), a = Int((c.alphaComponent * 255).rounded())
        return String(format: "#%02x%02x%02x%02x", r, g, b, a)
      }
      let fill: NSColor, secondaryFill: NSColor
      if #available(macOS 14.0, *) {
        fill = .quaternarySystemFill
        secondaryFill = .tertiarySystemFill
      } else {
        fill = NSColor.labelColor.withAlphaComponent(0.05)
        secondaryFill = NSColor.labelColor.withAlphaComponent(0.1)
      }
      result = NookColors(
        label: hex(.labelColor),
        secondaryLabel: hex(.secondaryLabelColor),
        tertiaryLabel: hex(.tertiaryLabelColor),
        quaternaryLabel: hex(.quaternaryLabelColor),
        accent: hex(.controlAccentColor),
        windowBackground: hex(.windowBackgroundColor),
        controlBackground: hex(.controlBackgroundColor),
        underPageBackground: hex(.underPageBackgroundColor),
        separator: hex(.separatorColor),
        grid: hex(.gridColor),
        red: hex(.systemRed),
        fill: hex(fill),
        secondaryFill: hex(secondaryFill),
        selectedContentBackground: hex(.selectedContentBackgroundColor),
        unemphasizedSelectedContentBackground: hex(.unemphasizedSelectedContentBackgroundColor),
        shadow: hex(.shadowColor)
      )
    }
    return result!
  }

  static func setOnColorsChange(listener: (any Callback<(), Void>)?) throws {
    self.listener = listener
    guard observers.isEmpty else { return }
    let center = NotificationCenter.default
    let fire: (Notification) -> Void = { _ in
      do { try HybridNookSystem.listener?.callSync() } catch { NookKitSupport.report(error) }
    }
    observers.append(center.addObserver(forName: NSColor.systemColorsDidChangeNotification, object: nil, queue: .main, using: fire))
    observers.append(NSWorkspace.shared.notificationCenter.addObserver(
      forName: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification, object: nil, queue: .main, using: fire))
  }
}
