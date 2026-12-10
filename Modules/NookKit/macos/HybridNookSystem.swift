internal import AppKit
internal import Foundation
internal import NitroModules

/// macOS's semantic colours, resolved for light or dark, so the JS theme follows the system's
/// accent colour and contrast settings instead of hard-coded values.
final class HybridNookSystem: HybridNookSystemSpec {
  nonisolated(unsafe) private static var listener: (any Callback<(), Void>)?
  nonisolated(unsafe) private static var observers: [NSObjectProtocol] = []

  static func bundleIdentifier() throws -> String { Bundle.main.bundleIdentifier ?? "" }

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

  nonisolated(unsafe) private static weak var mainWindow: NSWindow?

  /// The host's main window: `NitroUIAppDelegate.window`, read by reflection because this module
  /// doesn't link the runtime. Falls back to the first ordinary window that isn't a DesktopWindow.
  private static func findMainWindow() -> NSWindow? {
    if let mainWindow { return mainWindow }
    if let delegate = NSApp.delegate {
      var mirror: Mirror? = Mirror(reflecting: delegate)
      while let m = mirror {
        for child in m.children where child.label == "window" {
          if let w = child.value as? NSWindow { mainWindow = w; return w }
        }
        mirror = m.superclassMirror
      }
    }
    let found = NSApp.windows.first { w in
      !(w is NSPanel) && !String(describing: type(of: w)).contains("DesktopManagedWindow") && w.contentViewController != nil
    }
    mainWindow = found
    return found
  }

  static func setMainWindowVisible(visible: Bool) throws {
    NookKitSupport.onMainThread {
      guard let window = findMainWindow() else { return }
      if visible {
        // No activate: after a sign-in the app is already active, and an app opened in the
        // background (`open -g`, a login item) shouldn't take the focus from what is in front.
        window.makeKeyAndOrderFront(nil)
      } else {
        window.orderOut(nil)
      }
    }
  }

  static func enableSubmenus() throws {
    NookKitSupport.onMainThread {
      // The app has one main window, so AppKit's Show Tab Bar and Show All Tabs items in the
      // View menu would do nothing useful; turning off automatic tabbing removes them.
      NSWindow.allowsAutomaticWindowTabbing = false
      guard let menu = NSApp.mainMenu else { return }
      for top in menu.items { top.submenu.map(enable) }
    }
  }

  /// Gives each nested submenu's parent item a target that answers its action, so auto-enabling
  /// keeps it (and so its items) enabled. Choosing a submenu's parent never sends the action.
  private static func enable(_ menu: NSMenu) {
    for item in menu.items {
      guard let sub = item.submenu else { continue }
      if item.action == nil {
        item.target = SubmenuTarget.shared
        item.action = #selector(SubmenuTarget.openSubmenu(_:))
      }
      enable(sub)
    }
  }
}

extension HybridNookSystem {
  nonisolated(unsafe) private static var bareKeyMonitor: Any?

  static func routeBareKeyEquivalents() throws {
    NookKitSupport.onMainThread {
      guard bareKeyMonitor == nil else { return }
      bareKeyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { event in
        let flags = event.modifierFlags.intersection([.command, .control, .option, .shift])
        guard flags.isEmpty, event.charactersIgnoringModifiers == " " else { return event }
        // A text field or text view being edited keeps its Space.
        if event.window?.firstResponder is NSText { return event }
        if let menu = NSApp.mainMenu, menu.performKeyEquivalent(with: event) { return nil }
        return event
      }
    }
  }
}

extension HybridNookSystem {
  static func focusToolbarSearch() throws {
    DispatchQueue.main.async { focusSearch(attempt: 0) }
  }

  /// React commits before the toolbar applies new items, and a change of items replaces every
  /// item, so this waits until the search field on screen is the current item's, then focuses it.
  private static func focusSearch(attempt: Int) {
    let window = NSApp.keyWindow ?? NSApp.mainWindow
    let item = window?.toolbar?.items.first(where: { $0 is NSSearchToolbarItem }) as? NSSearchToolbarItem
    guard let window, let item, item.searchField.window === window else {
      if attempt < 20 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { focusSearch(attempt: attempt + 1) } }
      return
    }
    item.beginSearchInteraction()
    // Put the caret after the text rather than selecting it, so typing carries on where it was.
    window.makeFirstResponder(item.searchField)
    if let editor = item.searchField.currentEditor() {
      editor.selectedRange = NSRange(location: (item.searchField.stringValue as NSString).length, length: 0)
    }
  }

}

private final class SubmenuTarget: NSObject {
  static let shared = SubmenuTarget()
  @objc func openSubmenu(_ sender: Any?) {}
}
