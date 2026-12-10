import AppKit
import Foundation
import NitroUIApp

@MainActor
final class AppDelegate: NitroUIAppDelegate {
  override var windowTitle: String { "Audio Nook" }
  override var defaultContentSize: CGSize { CGSize(width: 1180, height: 780) }

  override func registerAppModules() {
    nitroUIRegisterAppModules()
  }

  override func applicationDidFinishLaunching(_ notification: Notification) {
    #if DEBUG
      registerDevLoader()
    #endif
    // No NSApp.activate here: a launch from the Finder or the Dock is activated by macOS anyway,
    // and one opened in the background (`open -g`, a login item) should stay behind.
    super.applicationDidFinishLaunching(notification)
  }
}

@main
struct AudioNookMain {
  @MainActor
  static func main() {
    let app = NSApplication.shared
    app.setActivationPolicy(.regular)
    let delegate = AppDelegate()
    app.delegate = delegate
    withExtendedLifetime(delegate) {
      app.run()
    }
  }
}
