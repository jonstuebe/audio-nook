internal import AppKit
internal import Foundation
internal import NitroModules

/// The Downloads popover (an NSPopover under a toolbar button, as Safari's) and the progress ring
/// drawn on that button. nitro-ui-desktop has neither a popover nor a way to draw on a toolbar item.
extension HybridNookSystem {
  static func toggleDownloadsPopover(toolbarItemId: String, rows: [NookDownloadRow], onAction: any Callback<(String, String), Void>) throws {
    let send: (String, String) -> Void = { id, action in
      do { try onAction.callSync(id, action) } catch { NookKitSupport.report(error) }
    }
    NookKitSupport.onMainThread { DownloadsPopover.shared.toggle(itemId: toolbarItemId, rows: rows, onAction: send) }
  }
  static func updateDownloadsPopover(rows: [NookDownloadRow]) throws {
    NookKitSupport.onMainThread { DownloadsPopover.shared.update(rows) }
  }
  static func closeDownloadsPopover() throws {
    NookKitSupport.onMainThread { DownloadsPopover.shared.popover.performClose(nil) }
  }
  static func setToolbarItemProgress(toolbarItemId: String, progress: Double) throws {
    NookKitSupport.onMainThread { ToolbarRing.shared.set(itemId: toolbarItemId, progress: progress) }
  }

  /// A WindowToolbar item by its id, in the key or main window.
  fileprivate static func toolbarItem(_ id: String) -> NSToolbarItem? {
    let ident = "NitroToolbarItem.\(id)"
    for window in [NSApp.keyWindow, NSApp.mainWindow] + NSApp.windows {
      if let item = window?.toolbar?.items.first(where: { $0.itemIdentifier.rawValue == ident }) { return item }
    }
    return nil
  }
}

// MARK: - Popover

private final class DownloadsPopover: NSObject, NSPopoverDelegate {
  static let shared = DownloadsPopover()

  let popover = NSPopover()
  private let content = DownloadsContent()
  private var onAction: ((String, String) -> Void)?

  override init() {
    super.init()
    popover.behavior = .transient
    popover.animates = true
    popover.delegate = self
    let controller = NSViewController()
    controller.view = content
    popover.contentViewController = controller
    content.onAction = { [weak self] id, action in self?.onAction?(id, action) }
  }

  func toggle(itemId: String, rows: [NookDownloadRow], onAction: @escaping (String, String) -> Void) {
    if popover.isShown { popover.performClose(nil); return }
    self.onAction = onAction
    content.rows = rows
    popover.contentSize = content.fittingSize
    guard let item = HybridNookSystem.toolbarItem(itemId) else { return }
    if #available(macOS 14.0, *) {
      popover.show(relativeTo: item)
    } else if let view = item.view {
      popover.show(relativeTo: view.bounds, of: view, preferredEdge: .minY)
    } else if let content = (NSApp.keyWindow ?? NSApp.mainWindow)?.contentView {
      // macOS 13 can't anchor to an image item: under the toolbar's trailing end instead.
      popover.show(relativeTo: NSRect(x: content.bounds.maxX - 120, y: content.bounds.maxY - 1, width: 1, height: 1), of: content, preferredEdge: .minY)
    }
  }

  func update(_ rows: [NookDownloadRow]) {
    guard popover.isShown else { return }
    content.rows = rows
    popover.contentSize = content.fittingSize
  }
}

/// A view filled with the window background colour, re-resolved when the appearance changes.
private final class SolidBackdrop: NSView {
  override var wantsUpdateLayer: Bool { true }
  override func updateLayer() {
    wantsLayer = true
    layer?.backgroundColor = NSColor.windowBackgroundColor.cgColor
  }
  override func viewDidChangeEffectiveAppearance() { needsDisplay = true }
}

/// The popover's content: a header with Clear, then a row per download in a scroll view.
private final class DownloadsContent: NSView {
  var onAction: ((String, String) -> Void)?
  var rows: [NookDownloadRow] = [] { didSet { apply() } }

  private static let width: CGFloat = 380
  private static let rowHeight: CGFloat = 62
  private static let maxRows = 6

  private let title = NSTextField(labelWithString: "Downloads")
  private let clear = NSButton(title: "Clear", target: nil, action: nil)
  private let empty = NSTextField(labelWithString: "No Downloads")
  private let scroll = NSScrollView()
  private let stack = FlippedStack()
  private var rowViews: [String: DownloadRowView] = [:]
  private var height: NSLayoutConstraint!

  /// An opaque backdrop in the window background colour, so the rows sit on a plain surface: the
  /// popover's own material blurs what is behind it, and over the cover grid that smeared the
  /// covers' colours across the list. (A within-window NSVisualEffectView still shows the blur,
  /// since the popover's window is itself translucent.)
  private let backdrop = SolidBackdrop()

  init() {
    super.init(frame: NSRect(x: 0, y: 0, width: Self.width, height: 120))
    backdrop.wantsLayer = true
    backdrop.frame = bounds
    backdrop.autoresizingMask = [.width, .height]
    addSubview(backdrop)
    title.font = .boldSystemFont(ofSize: NSFont.systemFontSize)
    clear.bezelStyle = .push
    clear.controlSize = .small
    clear.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
    clear.target = self
    clear.action = #selector(clearPressed)
    clear.toolTip = "Remove finished downloads from this list"
    clear.setAccessibilityLabel("Clear finished downloads")
    empty.textColor = .secondaryLabelColor
    empty.alignment = .center

    stack.orientation = .vertical
    stack.spacing = 0
    stack.alignment = .leading
    stack.translatesAutoresizingMaskIntoConstraints = false
    scroll.documentView = stack
    scroll.hasVerticalScroller = true
    scroll.autohidesScrollers = true
    scroll.drawsBackground = false
    scroll.borderType = .noBorder
    scroll.setAccessibilityLabel("Downloads")

    let separator = NSBox()
    separator.boxType = .separator
    for v in [title, clear, separator, scroll, empty] as [NSView] {
      v.translatesAutoresizingMaskIntoConstraints = false
      addSubview(v)
    }
    height = scroll.heightAnchor.constraint(equalToConstant: Self.rowHeight)
    NSLayoutConstraint.activate([
      widthAnchor.constraint(equalToConstant: Self.width),
      title.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 14),
      title.topAnchor.constraint(equalTo: topAnchor, constant: 12),
      clear.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -12),
      clear.centerYAnchor.constraint(equalTo: title.centerYAnchor),
      separator.leadingAnchor.constraint(equalTo: leadingAnchor),
      separator.trailingAnchor.constraint(equalTo: trailingAnchor),
      separator.topAnchor.constraint(equalTo: title.bottomAnchor, constant: 10),
      scroll.leadingAnchor.constraint(equalTo: leadingAnchor),
      scroll.trailingAnchor.constraint(equalTo: trailingAnchor),
      scroll.topAnchor.constraint(equalTo: separator.bottomAnchor),
      scroll.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -6),
      height,
      stack.leadingAnchor.constraint(equalTo: scroll.contentView.leadingAnchor),
      stack.trailingAnchor.constraint(equalTo: scroll.contentView.trailingAnchor),
      stack.topAnchor.constraint(equalTo: scroll.contentView.topAnchor),
      empty.centerXAnchor.constraint(equalTo: scroll.centerXAnchor),
      empty.centerYAnchor.constraint(equalTo: scroll.centerYAnchor),
    ])
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

  @objc private func clearPressed() { onAction?("", "clear") }

  private func apply() {
    // Rows are kept by id and updated in place, so covers and buttons don't flicker as bytes arrive.
    var keep: [String: DownloadRowView] = [:]
    var ordered: [DownloadRowView] = []
    for row in rows {
      let view = rowViews[row.id] ?? DownloadRowView()
      view.onAction = { [weak self] id, action in self?.onAction?(id, action) }
      view.apply(row)
      keep[row.id] = view
      ordered.append(view)
    }
    for (id, view) in rowViews where keep[id] == nil { view.removeFromSuperview() }
    rowViews = keep
    if stack.arrangedSubviews != ordered {
      for v in stack.arrangedSubviews { stack.removeArrangedSubview(v); v.removeFromSuperview() }
      for v in ordered {
        stack.addArrangedSubview(v)
        // As wide as the clip view, not the popover: a legacy (always shown) scroller narrows it.
        v.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
      }
    }
    for (i, v) in ordered.enumerated() { v.showsSeparator = i < ordered.count - 1 }
    empty.isHidden = !rows.isEmpty
    clear.isEnabled = rows.contains { $0.state == "done" || $0.state == "failed" }
    height.constant = CGFloat(max(1, min(rows.count, Self.maxRows))) * Self.rowHeight
    // A scroller only once the rows overflow, so a short list keeps the full width.
    scroll.hasVerticalScroller = rows.count > Self.maxRows
    layoutSubtreeIfNeeded()
  }

  override var fittingSize: NSSize {
    NSSize(width: Self.width, height: 12 + title.intrinsicContentSize.height + 10 + 1 + height.constant + 6)
  }
}

private final class FlippedStack: NSStackView {
  override var isFlipped: Bool { true }
}

/// One download: cover, title, a bar, the status line, and its buttons.
private final class DownloadRowView: NSView {
  var onAction: ((String, String) -> Void)?
  var showsSeparator = true { didSet { separator.isHidden = !showsSeparator } }

  private var id = ""
  private var coverSrc = ""
  private let cover = NSImageView()
  private let title = NSTextField(labelWithString: "")
  private let bar = NSProgressIndicator()
  private let status = NSTextField(labelWithString: "")
  private let primary = NSButton()
  private let cancel = NSButton()
  private let separator = NSBox()

  init() {
    super.init(frame: NSRect(x: 0, y: 0, width: 380, height: 62))
    translatesAutoresizingMaskIntoConstraints = false
    cover.imageScaling = .scaleProportionallyUpOrDown
    cover.wantsLayer = true
    cover.layer?.cornerRadius = 4
    cover.layer?.masksToBounds = true
    title.font = .systemFont(ofSize: NSFont.systemFontSize, weight: .medium)
    title.lineBreakMode = .byTruncatingTail
    title.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    status.font = .monospacedDigitSystemFont(ofSize: NSFont.smallSystemFontSize, weight: .regular)
    status.textColor = .secondaryLabelColor
    status.lineBreakMode = .byTruncatingTail
    status.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    bar.style = .bar
    bar.controlSize = .small
    bar.minValue = 0
    bar.maxValue = 1
    for b in [primary, cancel] {
      b.bezelStyle = .regularSquare
      b.isBordered = false
      b.imagePosition = .imageOnly
      b.target = self
      b.action = #selector(pressed(_:))
      b.contentTintColor = .secondaryLabelColor
    }
    separator.boxType = .separator
    for v in [cover, title, bar, status, primary, cancel, separator] as [NSView] {
      v.translatesAutoresizingMaskIntoConstraints = false
      addSubview(v)
    }
    NSLayoutConstraint.activate([
      heightAnchor.constraint(equalToConstant: 62),
      cover.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 14),
      cover.centerYAnchor.constraint(equalTo: centerYAnchor),
      cover.widthAnchor.constraint(equalToConstant: 40),
      cover.heightAnchor.constraint(equalToConstant: 40),
      title.leadingAnchor.constraint(equalTo: cover.trailingAnchor, constant: 10),
      title.topAnchor.constraint(equalTo: topAnchor, constant: 9),
      title.trailingAnchor.constraint(lessThanOrEqualTo: primary.leadingAnchor, constant: -8),
      bar.leadingAnchor.constraint(equalTo: title.leadingAnchor),
      bar.trailingAnchor.constraint(equalTo: primary.leadingAnchor, constant: -10),
      bar.topAnchor.constraint(equalTo: title.bottomAnchor, constant: 3),
      status.leadingAnchor.constraint(equalTo: title.leadingAnchor),
      status.trailingAnchor.constraint(lessThanOrEqualTo: primary.leadingAnchor, constant: -8),
      status.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -8),
      cancel.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -14),
      cancel.centerYAnchor.constraint(equalTo: centerYAnchor),
      cancel.widthAnchor.constraint(equalToConstant: 20),
      cancel.heightAnchor.constraint(equalToConstant: 20),
      primary.trailingAnchor.constraint(equalTo: cancel.leadingAnchor, constant: -6),
      primary.centerYAnchor.constraint(equalTo: centerYAnchor),
      primary.widthAnchor.constraint(equalToConstant: 20),
      primary.heightAnchor.constraint(equalToConstant: 20),
      separator.leadingAnchor.constraint(equalTo: title.leadingAnchor),
      separator.trailingAnchor.constraint(equalTo: trailingAnchor),
      separator.bottomAnchor.constraint(equalTo: bottomAnchor),
    ])
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

  private static func symbol(_ name: String, _ label: String) -> NSImage? {
    NSImage(systemSymbolName: name, accessibilityDescription: label)?
      .withSymbolConfiguration(.init(pointSize: 15, weight: .regular))
  }

  private func setButton(_ b: NSButton, symbol: String?, label: String, action: String) {
    b.isHidden = symbol == nil
    guard let symbol else { return }
    b.image = Self.symbol(symbol, label)
    b.toolTip = label
    b.setAccessibilityLabel(label)
    b.identifier = NSUserInterfaceItemIdentifier(action)
  }

  func apply(_ row: NookDownloadRow) {
    id = row.id
    title.stringValue = row.title
    status.stringValue = row.status
    status.textColor = row.state == "failed" ? .systemRed : .secondaryLabelColor
    setAccessibilityElement(true)
    setAccessibilityRole(.group)
    setAccessibilityLabel("\(row.title), \(row.status)")
    if row.progress <= -2 {
      bar.isHidden = true
      bar.stopAnimation(nil)
    } else if row.progress < 0 {
      bar.isHidden = false
      bar.isIndeterminate = true
      bar.startAnimation(nil)
    } else {
      bar.isHidden = false
      bar.isIndeterminate = false
      bar.stopAnimation(nil)
      bar.doubleValue = row.progress
    }
    switch row.state {
    case "paused":
      setButton(primary, symbol: "play.circle.fill", label: "Resume", action: "resume")
      setButton(cancel, symbol: "xmark.circle.fill", label: "Cancel", action: "cancel")
    case "failed":
      setButton(primary, symbol: "arrow.clockwise.circle.fill", label: "Retry", action: "resume")
      setButton(cancel, symbol: "xmark.circle.fill", label: "Remove", action: "cancel")
    case "done":
      setButton(primary, symbol: nil, label: "", action: "")
      setButton(cancel, symbol: "magnifyingglass.circle.fill", label: "Show in Finder", action: "show")
    default: // downloading, queued
      setButton(primary, symbol: "pause.circle.fill", label: "Pause", action: "pause")
      setButton(cancel, symbol: "xmark.circle.fill", label: "Cancel", action: "cancel")
    }
    if row.cover != coverSrc {
      coverSrc = row.cover
      cover.image = NookImages.shared.cached(row.cover) ?? NSImage(systemSymbolName: "book.closed", accessibilityDescription: nil)
      let src = row.cover
      NookImages.shared.load(src) { [weak self] image in
        guard let self, self.coverSrc == src, let image else { return }
        self.cover.image = image
      }
    }
  }

  @objc private func pressed(_ sender: NSButton) {
    guard let action = sender.identifier?.rawValue, !action.isEmpty else { return }
    onAction?(id, action)
  }

  // Double-click a finished row to open the book, as Safari opens a download.
  override func mouseDown(with event: NSEvent) {
    if event.clickCount == 2 { onAction?(id, "open") } else { super.mouseDown(with: event) }
  }
}

// MARK: - Toolbar ring

/// Overall download progress drawn on a toolbar button: a down arrow inside a ring that fills in
/// the accent colour. WindowToolbar re-sets each item's image when its items change, so the ring
/// is put back on a short timer while it shows.
private final class RingImage: NSImage {}

private final class ToolbarRing {
  static let shared = ToolbarRing()
  private var progress: [String: Double] = [:]
  private var drawn: [String: NSImage] = [:]
  private var plain: [String: NSImage] = [:]
  private var timer: Timer?

  func set(itemId: String, progress value: Double) {
    if value < 0 {
      progress[itemId] = nil
      drawn[itemId] = nil
      if let item = HybridNookSystem.toolbarItem(itemId), let image = plain.removeValue(forKey: itemId) { item.image = image }
    } else {
      let stepped = (value * 50).rounded() / 50 // redraw at 2% steps
      if progress[itemId] != stepped { progress[itemId] = stepped; drawn[itemId] = Self.ring(stepped) }
    }
    apply()
    if progress.isEmpty { timer?.invalidate(); timer = nil }
    else if timer == nil {
      timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in self?.apply() }
    }
  }

  private func apply() {
    for (id, image) in drawn {
      guard let item = HybridNookSystem.toolbarItem(id) else { continue }
      if item.image !== image {
        if !(item.image is RingImage) { plain[id] = item.image }
        item.image = image
      }
    }
  }

  private static func ring(_ value: Double) -> NSImage {
    let size = NSSize(width: 18, height: 18)
    let image = RingImage(size: size, flipped: false) { rect in
      let inset = rect.insetBy(dx: 1.25, dy: 1.25)
      let center = NSPoint(x: rect.midX, y: rect.midY), radius = inset.width / 2
      let track = NSBezierPath(ovalIn: inset)
      track.lineWidth = 2
      NSColor.tertiaryLabelColor.setStroke()
      track.stroke()
      if value > 0 {
        let arc = NSBezierPath()
        arc.appendArc(withCenter: center, radius: radius, startAngle: 90, endAngle: 90 - 360 * CGFloat(min(1, value)), clockwise: true)
        arc.lineWidth = 2
        arc.lineCapStyle = .round
        NSColor.controlAccentColor.setStroke()
        arc.stroke()
      }
      if let arrow = NSImage(systemSymbolName: "arrow.down", accessibilityDescription: nil)?
        .withSymbolConfiguration(.init(pointSize: 9, weight: .bold)) {
        let a = arrow.size
        let tinted = NSImage(size: a, flipped: false) { r in
          arrow.draw(in: r)
          NSColor.secondaryLabelColor.set()
          r.fill(using: .sourceAtop)
          return true
        }
        tinted.draw(in: NSRect(x: center.x - a.width / 2, y: center.y - a.height / 2, width: a.width, height: a.height))
      }
      return true
    }
    image.accessibilityDescription = "Downloads, \(Int((value * 100).rounded()))% done"
    return image
  }
}
