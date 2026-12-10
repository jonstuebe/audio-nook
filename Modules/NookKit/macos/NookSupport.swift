public import AppKit
internal import Foundation
internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer

/// Flipped container hosting one AppKit view inside NitroUI's layout tree. It is not an
/// accessibility element itself, so AppKit exposes the hosted control's own role and value.
final class NookHostView: FlippedView {
  var content: NSView? {
    didSet {
      oldValue?.removeFromSuperview()
      if let content {
        content.frame = bounds
        content.autoresizingMask = [.width, .height]
        addSubview(content)
      }
    }
  }

  override func isAccessibilityElement() -> Bool { false }

  override func layout() {
    super.layout()
    if let content, content.frame != bounds { content.frame = bounds }
  }
}

/// Objective-C target for AppKit actions, so controls never target a Swift HybridObject directly.
final class NookActionProxy: NSObject {
  var onAction: ((Any?) -> Void)?
  @objc func handleAction(_ sender: Any?) { onAction?(sender) }
}

enum NookKitSupport {
  static func report(_ error: any Error) {
    UIErrorHandler.report(error)
  }

  /// Runs AppKit teardown on the main thread; `deinit` can run on the JS garbage collector's thread.
  static func onMainThread(_ body: @escaping () -> Void) {
    if Thread.isMainThread { body() } else { DispatchQueue.main.async(execute: body) }
  }

  /// A layout node sized by `measure`, within whatever the parent allows.
  static func measuredNode(_ measure: @escaping () -> CGSize) -> LayoutNode {
    LayoutNode(measure: { width, widthMode, height, heightMode in
      let size = measure()
      var w = Float(max(0, ceil(size.width)))
      var h = Float(max(0, ceil(size.height)))
      if widthMode == NLMeasureExactly { w = width } else if widthMode == NLMeasureAtMost { w = min(w, width) }
      if heightMode == NLMeasureExactly { h = height } else if heightMode == NLMeasureAtMost { h = min(h, height) }
      return NLSize(width: w, height: h)
    })
  }
}

/// Covers and author photos, loaded once per address and kept in memory. ABS serves them without
/// auth; a downloaded book's cover is a file path.
final class NookImages {
  static let shared = NookImages()
  private let cache = NSCache<NSString, NSImage>()
  private var waiting: [String: [(NSImage?) -> Void]] = [:]

  init() {
    cache.countLimit = 600
  }

  func cached(_ src: String) -> NSImage? {
    cache.object(forKey: src as NSString)
  }

  func load(_ src: String, _ done: @escaping (NSImage?) -> Void) {
    guard !src.isEmpty else { return done(nil) }
    if let image = cache.object(forKey: src as NSString) { return done(image) }
    if src.hasPrefix("/") {
      let image = NSImage(contentsOfFile: src)
      if let image { cache.setObject(image, forKey: src as NSString) }
      return done(image)
    }
    if waiting[src] != nil {
      waiting[src]?.append(done)
      return
    }
    waiting[src] = [done]
    guard let url = URL(string: src) else {
      waiting[src] = nil
      return done(nil)
    }
    URLSession.shared.dataTask(with: url) { [weak self] data, response, _ in
      let ok = (response as? HTTPURLResponse).map { (200..<300).contains($0.statusCode) } ?? false
      let image = ok ? data.flatMap { NSImage(data: $0) } : nil
      DispatchQueue.main.async {
        guard let self else { return }
        if let image { self.cache.setObject(image, forKey: src as NSString) }
        let callbacks = self.waiting.removeValue(forKey: src) ?? []
        callbacks.forEach { $0(image) }
      }
    }.resume()
  }
}

/// Watches a scroll view and calls `onNearEnd` once the visible part comes within one screen of
/// the bottom of its content (or the content doesn't fill it), for infinite scrolling. It calls
/// once per content height: new rows (taller content) arm it again.
final class NookNearEndWatcher {
  var onNearEnd: (() -> Void)?
  private weak var scroll: NSScrollView?
  private var observers: [NSObjectProtocol] = []
  private var firedAtHeight: CGFloat = -1

  init(_ scroll: NSScrollView) {
    self.scroll = scroll
    scroll.contentView.postsBoundsChangedNotifications = true
    scroll.contentView.postsFrameChangedNotifications = true
    let check: (Notification) -> Void = { [weak self] _ in self?.check() }
    observers.append(NotificationCenter.default.addObserver(forName: NSView.boundsDidChangeNotification, object: scroll.contentView, queue: .main, using: check))
    observers.append(NotificationCenter.default.addObserver(forName: NSView.frameDidChangeNotification, object: scroll.contentView, queue: .main, using: check))
  }

  /// Checks again on the next turn, after the new content has laid out.
  func contentChanged() {
    DispatchQueue.main.async { [weak self] in self?.check() }
  }

  func check() {
    guard let onNearEnd, let scroll, let doc = scroll.documentView else { return }
    let visible = scroll.contentView.bounds
    guard visible.height > 0 else { return }
    let height = doc.frame.height
    let left = height - visible.maxY
    guard left <= visible.height, height != firedAtHeight else { return }
    firedAtHeight = height
    onNearEnd()
  }

  deinit {
    for o in observers { NotificationCenter.default.removeObserver(o) }
  }
}
