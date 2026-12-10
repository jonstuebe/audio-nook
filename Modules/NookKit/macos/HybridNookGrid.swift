internal import AppKit
internal import Foundation
internal import NitroModules
internal import NitroUIRenderer

private let itemIdentifier = NSUserInterfaceItemIdentifier("NookGridItem")

/// Sizes shared by the layout and the cells, for one grid's items.
struct NookGridMetrics {
  var width: CGFloat = 128
  var hasCaption = false
  var hasProgress = false

  var captionHeight: CGFloat { hasCaption ? 18 : 0 }
  var imageHeight: CGFloat { width }
  var itemHeight: CGFloat { captionHeight + imageHeight + 8 + 18 + 16 + (hasProgress ? 18 : 0) + 2 }
}

/// One cover: an optional caption, the image (square with a shadow, or a circle), the title and
/// subtitle, a progress bar, and a Play button while the pointer is over it. Selected, the image
/// sits on a rounded highlight and the title on an accent-coloured pill, as Finder's icon view.
final class NookGridItemView: NSView {
  let caption = NSTextField(labelWithString: "")
  let imageWell = NSView()
  let imageView = NSImageView()
  let placeholder = NSTextField(wrappingLabelWithString: "")
  let title = NSTextField(labelWithString: "")
  let subtitle = NSTextField(labelWithString: "")
  let progress = NSProgressIndicator()
  let progressText = NSTextField(labelWithString: "")
  let play = NSButton()
  let selection = NSView()

  var metrics = NookGridMetrics() { didSet { needsLayout = true } }
  var circle = false { didSet { needsLayout = true; refreshColors() } }
  var playable = false
  var selected = false { didSet { refreshColors() } }
  var emphasized = false { didSet { refreshColors() } }
  private var tracking: NSTrackingArea?
  private(set) var hovering = false

  override var isFlipped: Bool { true }

  // VoiceOver (and other accessibility clients) open a cover with Press, as double-click or
  // Return do, show its menu with Show Menu, and play it with a custom Play action.
  private func locate() -> (NookGridView, IndexPath)? {
    var v: NSView? = superview
    while let s = v, !(s is NookGridView) { v = s.superview }
    guard let grid = v as? NookGridView,
          let item = grid.visibleItems().first(where: { $0.view === self }),
          let path = grid.indexPath(for: item) else { return nil }
    return (grid, path)
  }

  override func accessibilityPerformPress() -> Bool {
    guard let (grid, path) = locate() else { return false }
    grid.onActivate?(path)
    return true
  }

  override func accessibilityPerformShowMenu() -> Bool {
    guard let (grid, path) = locate() else { return false }
    if !grid.selectionIndexPaths.contains(path) {
      grid.deselectAll(nil)
      grid.selectItems(at: [path], scrollPosition: [])
      grid.delegate?.collectionView?(grid, didSelectItemsAt: [path])
    }
    // The menu runs its own tracking loop; open it after this accessibility call returns.
    let point = grid.convert(NSPoint(x: bounds.midX, y: bounds.midY), from: self)
    DispatchQueue.main.async { grid.onMenu?(path, point) }
    return true
  }

  override func accessibilityCustomActions() -> [NSAccessibilityCustomAction]? {
    guard playable else { return nil }
    return [NSAccessibilityCustomAction(name: "Play") { [weak self] in
      guard let self else { return false }
      self.play.performClick(nil)
      return true
    }]
  }

  override init(frame frameRect: NSRect) {
    super.init(frame: frameRect)
    wantsLayer = true
    selection.wantsLayer = true
    selection.layer?.cornerRadius = 8
    addSubview(selection)

    caption.font = .systemFont(ofSize: 11, weight: .semibold)
    caption.textColor = .secondaryLabelColor
    addSubview(caption)

    imageWell.wantsLayer = true
    imageWell.layer?.shadowOpacity = 0.25
    imageWell.layer?.shadowRadius = 6
    imageWell.layer?.shadowOffset = CGSize(width: 0, height: -3)
    addSubview(imageWell)
    imageView.imageScaling = .scaleProportionallyUpOrDown
    imageView.wantsLayer = true
    imageView.layer?.masksToBounds = true
    imageView.setAccessibilityElement(false)
    imageWell.addSubview(imageView)
    placeholder.alignment = .center
    placeholder.font = .systemFont(ofSize: 12)
    placeholder.textColor = .secondaryLabelColor
    placeholder.maximumNumberOfLines = 3
    imageWell.addSubview(placeholder)

    for label in [title, subtitle, progressText] {
      label.lineBreakMode = .byTruncatingTail
      label.maximumNumberOfLines = 1
      label.wantsLayer = true
      addSubview(label)
    }
    title.font = .systemFont(ofSize: NSFont.systemFontSize, weight: .medium)
    subtitle.font = .systemFont(ofSize: NSFont.smallSystemFontSize)
    subtitle.textColor = .secondaryLabelColor
    progressText.font = .monospacedDigitSystemFont(ofSize: 10, weight: .regular)
    progressText.textColor = .secondaryLabelColor

    progress.style = .bar
    progress.controlSize = .small
    progress.isIndeterminate = false
    progress.minValue = 0
    progress.maxValue = 1
    addSubview(progress)

    play.bezelStyle = .circular
    play.image = NSImage(systemSymbolName: "play.fill", accessibilityDescription: "Play")
    play.imagePosition = .imageOnly
    play.controlSize = .large
    play.setAccessibilityLabel("Play")
    play.isHidden = true
    addSubview(play)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError() }

  override func layout() {
    super.layout()
    let m = metrics
    let w = bounds.width
    var y: CGFloat = 0
    caption.isHidden = !m.hasCaption
    caption.frame = NSRect(x: 0, y: 0, width: w, height: 16)
    y += m.captionHeight
    let image = NSRect(x: 0, y: y, width: w, height: m.imageHeight)
    // A cover that isn't square sits on the square's bottom edge at its own shape, as in Books,
    // so its shadow and corners follow the artwork instead of an empty grey frame.
    var well = image
    if !circle, let size = imageView.image?.size, size.width > 0, size.height > 0 {
      let scale = min(image.width / size.width, image.height / size.height)
      let fit = NSSize(width: (size.width * scale).rounded(), height: (size.height * scale).rounded())
      well = NSRect(x: image.midX - fit.width / 2, y: image.maxY - fit.height, width: fit.width, height: fit.height)
    }
    imageWell.frame = well
    imageView.frame = imageWell.bounds
    if circle {
      // A person without a photo: their initials, large, as Contacts shows them.
      let size = (m.imageHeight * 0.34).rounded()
      placeholder.font = .systemFont(ofSize: size, weight: .medium)
      placeholder.maximumNumberOfLines = 1
      let h = ceil(size * 1.25)
      placeholder.frame = NSRect(x: 0, y: (imageWell.bounds.height - h) / 2, width: imageWell.bounds.width, height: h)
    } else {
      placeholder.font = .systemFont(ofSize: 12)
      placeholder.maximumNumberOfLines = 3
      placeholder.frame = imageWell.bounds.insetBy(dx: 8, dy: m.imageHeight / 2 - 24)
    }
    let radius = circle ? m.imageHeight / 2 : 6
    imageView.layer?.cornerRadius = radius
    imageWell.layer?.cornerRadius = radius
    imageWell.layer?.shadowPath = CGPath(roundedRect: imageWell.bounds, cornerWidth: radius, cornerHeight: radius, transform: nil)
    selection.frame = well.insetBy(dx: -5, dy: -5)
    selection.layer?.cornerRadius = circle ? selection.frame.height / 2 : 9
    play.frame = NSRect(x: well.minX + 8, y: well.maxY - 40, width: 32, height: 32)
    y = image.maxY + 8
    let align: NSTextAlignment = circle ? .center : .left
    // The title's frame hugs its text (plus the selection pill's padding), so centre the text in
    // it: the text then starts where the subtitle's does.
    title.alignment = .center
    subtitle.alignment = align
    let titleWidth = min(w, ceil(title.intrinsicContentSize.width) + 8)
    title.frame = NSRect(x: circle ? (w - titleWidth) / 2 : -4, y: y, width: titleWidth, height: 17)
    y += 18
    subtitle.frame = NSRect(x: 0, y: y, width: w, height: 15)
    y += 16
    progress.frame = NSRect(x: 0, y: y + 3, width: min(48, w), height: 10)
    progressText.frame = NSRect(x: progress.isHidden ? 0 : 54, y: y, width: w - 54, height: 15)
  }

  override func updateTrackingAreas() {
    super.updateTrackingAreas()
    if let tracking { removeTrackingArea(tracking) }
    let area = NSTrackingArea(rect: bounds, options: [.mouseEnteredAndExited, .activeInActiveApp, .inVisibleRect], owner: self)
    addTrackingArea(area)
    tracking = area
  }

  override func mouseEntered(with event: NSEvent) { hovering = true; play.isHidden = !playable }
  override func mouseExited(with event: NSEvent) { hovering = false; play.isHidden = true }

  override func viewDidChangeEffectiveAppearance() {
    super.viewDidChangeEffectiveAppearance()
    refreshColors()
  }

  func refreshColors() {
    effectiveAppearance.performAsCurrentDrawingAppearance {
      selection.layer?.backgroundColor = selected ? NSColor.unemphasizedSelectedContentBackgroundColor.cgColor : NSColor.clear.cgColor
      title.layer?.cornerRadius = 4
      title.layer?.backgroundColor = selected && emphasized ? NSColor.selectedContentBackgroundColor.cgColor : NSColor.clear.cgColor
      title.textColor = selected && emphasized ? .alternateSelectedControlTextColor : .labelColor
      imageWell.layer?.backgroundColor = NSColor.quaternaryLabelColor.cgColor
      imageWell.layer?.shadowColor = NSColor.shadowColor.cgColor
      imageWell.layer?.shadowOpacity = circle ? 0 : 0.25
    }
  }
}

final class NookGridCell: NSCollectionViewItem {
  var grid: NookGridView? { collectionView as? NookGridView }
  var itemView: NookGridItemView { view as! NookGridItemView }

  override func loadView() {
    view = NookGridItemView(frame: .zero)
  }

  override var isSelected: Bool {
    didSet { itemView.selected = isSelected; itemView.emphasized = grid?.isEmphasized ?? false }
  }
}

final class NookGridView: NSCollectionView {
  var onActivate: ((IndexPath) -> Void)?
  var onMenu: ((IndexPath, NSPoint) -> Void)?
  /// Hands vertical scrolling to the page when the grid scrolls sideways.
  var passesVerticalScrolling = false

  var isEmphasized: Bool { window?.isKeyWindow == true && window?.firstResponder === self }

  override func mouseDown(with event: NSEvent) {
    super.mouseDown(with: event)
    if event.clickCount == 2, let path = indexPathForItem(at: convert(event.locationInWindow, from: nil)) {
      onActivate?(path)
    }
  }

  override func keyDown(with event: NSEvent) {
    if event.keyCode == 36 || event.keyCode == 76, let path = selectionIndexPaths.first {
      onActivate?(path)
    } else {
      super.keyDown(with: event)
    }
  }

  override func menu(for event: NSEvent) -> NSMenu? {
    let point = convert(event.locationInWindow, from: nil)
    guard let path = indexPathForItem(at: point) else { return nil }
    if !selectionIndexPaths.contains(path) {
      deselectAll(nil)
      selectItems(at: [path], scrollPosition: [])
      delegate?.collectionView?(self, didSelectItemsAt: [path])
    }
    onMenu?(path, point)
    return nil
  }

  override func becomeFirstResponder() -> Bool { defer { refreshEmphasis() }; return super.becomeFirstResponder() }
  override func resignFirstResponder() -> Bool { defer { refreshEmphasis() }; return super.resignFirstResponder() }

  func refreshEmphasis() {
    for case let item as NookGridCell in visibleItems() { item.itemView.emphasized = isEmphasized }
  }
}

final class NookGridScrollView: NSScrollView {
  var passesVerticalScrolling = false
  override func scrollWheel(with event: NSEvent) {
    if passesVerticalScrolling, abs(event.scrollingDeltaY) > abs(event.scrollingDeltaX) {
      nextResponder?.scrollWheel(with: event)
    } else {
      super.scrollWheel(with: event)
    }
  }
}

private final class GridProxy: NSObject, NSCollectionViewDataSource, NSCollectionViewDelegate {
  weak var owner: HybridNookGrid?

  func collectionView(_ collectionView: NSCollectionView, numberOfItemsInSection section: Int) -> Int {
    owner?.items.count ?? 0
  }

  func collectionView(_ collectionView: NSCollectionView, itemForRepresentedObjectAt indexPath: IndexPath) -> NSCollectionViewItem {
    let item = collectionView.makeItem(withIdentifier: itemIdentifier, for: indexPath)
    if let item = item as? NookGridCell { owner?.configure(item, at: indexPath.item) }
    return item
  }

  func collectionView(_ collectionView: NSCollectionView, didSelectItemsAt indexPaths: Set<IndexPath>) {
    owner?.selectionChanged()
  }
}

/// NSCollectionView of covers: a wrapping grid that scrolls down, or one sideways shelf.
final class HybridNookGrid: HybridNookGridSpec {
  typealias AllowedChildrenType = Never

  let view = NookHostView(frame: .zero)
  let layoutNode: LayoutNode
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private let scroll = NookGridScrollView()
  private let grid = NookGridView()
  private let flow = NSCollectionViewFlowLayout()
  private let proxy = GridProxy()
  private var metrics = NookGridMetrics()
  private var applying = false
  private var onSelectListener: (any Callback<String, Void>)?
  private var onActivateListener: (any Callback<String, Void>)?
  private var onPlayListener: (any Callback<String, Void>)?
  private var onMenuListener: (any Callback<(String, Double, Double), Void>)?
  private var onNearEndListener: (any Callback<(), Void>)?
  private lazy var nearEnd: NookNearEndWatcher = {
    let w = NookNearEndWatcher(scroll)
    w.onNearEnd = { [weak self] in
      do { try self?.onNearEndListener?.callSync() } catch { NookKitSupport.report(error) }
    }
    return w
  }()

  var items: [NookGridItem] = [] {
    didSet {
      metrics.hasCaption = items.contains { !($0.caption ?? "").isEmpty }
      metrics.hasProgress = items.contains { $0.progress >= 0 || !($0.progressText ?? "").isEmpty }
      applyLayout()
      applying = true
      grid.reloadData()
      applySelection()
      applying = false
      if onNearEndListener != nil { nearEnd.contentChanged() }
    }
  }
  var itemWidth: Double = 128 { didSet { metrics.width = CGFloat(itemWidth); applyLayout() } }
  var horizontal: Bool = false { didSet { applyLayout() } }
  var selectedId: String? = nil { didSet { applying = true; applySelection(); applying = false } }
  var accessibilityLabel: String? = nil { didSet { grid.setAccessibilityLabel(accessibilityLabel) } }

  override init() throws {
    let scrollRef = scroll
    var measured = NookGridMetrics()
    var isHorizontal = false
    layoutNode = NookKitSupport.measuredNode {
      _ = scrollRef
      return isHorizontal ? CGSize(width: 200, height: measured.itemHeight + 12) : CGSize(width: 200, height: 200)
    }
    try super.init()
    sizeForMeasure = { m, h in measured = m; isHorizontal = h }

    flow.minimumInteritemSpacing = 20
    flow.minimumLineSpacing = 22
    grid.collectionViewLayout = flow
    grid.isSelectable = true
    grid.allowsMultipleSelection = false
    grid.allowsEmptySelection = true
    grid.backgroundColors = [.clear]
    grid.register(NookGridCell.self, forItemWithIdentifier: itemIdentifier)
    grid.dataSource = proxy
    grid.delegate = proxy
    proxy.owner = self
    grid.onActivate = { [weak self] path in self?.send(self?.onActivateListener, path.item) }
    grid.onMenu = { [weak self] path, point in
      guard let self, path.item < self.items.count else { return }
      let local = self.view.convert(point, from: self.grid)
      do { try self.onMenuListener?.callSync(self.items[path.item].id, Double(local.x), Double(local.y)) } catch { NookKitSupport.report(error) }
    }

    scroll.documentView = grid
    scroll.drawsBackground = false
    scroll.borderType = .noBorder
    scroll.autohidesScrollers = true
    view.content = scroll
    applyLayout()
  }

  private var sizeForMeasure: ((NookGridMetrics, Bool) -> Void)?

  private func applyLayout() {
    flow.scrollDirection = horizontal ? .horizontal : .vertical
    flow.itemSize = NSSize(width: metrics.width, height: metrics.itemHeight)
    flow.sectionInset = horizontal ? NSEdgeInsets(top: 4, left: 0, bottom: 8, right: 0) : NSEdgeInsets(top: 8, left: 28, bottom: 28, right: 28)
    flow.minimumInteritemSpacing = horizontal ? 20 : 24
    flow.minimumLineSpacing = horizontal ? 20 : 22
    scroll.hasHorizontalScroller = horizontal
    scroll.hasVerticalScroller = !horizontal
    scroll.passesVerticalScrolling = horizontal
    flow.invalidateLayout()
    sizeForMeasure?(metrics, horizontal)
    layoutNode.markDirty()
  }

  fileprivate func configure(_ item: NookGridCell, at index: Int) {
    guard index < items.count else { return }
    let model = items[index]
    let v = item.itemView
    v.metrics = metrics
    v.circle = model.shape == "circle"
    v.playable = model.playable == true
    v.play.isHidden = !(v.playable && v.hovering)
    v.caption.stringValue = model.caption ?? ""
    v.title.stringValue = model.title
    v.subtitle.stringValue = model.subtitle
    let placeholderText = model.shape == "circle" ? NookGridInitials.of(model.title) : model.title
    v.placeholder.stringValue = model.image.isEmpty ? placeholderText : ""
    v.placeholder.isHidden = !model.image.isEmpty
    v.progress.isHidden = model.progress < 0
    v.progress.doubleValue = max(0, min(1, model.progress))
    v.progressText.stringValue = model.progressText ?? ""
    v.setAccessibilityElement(true)
    v.setAccessibilityRole(.group)
    v.setAccessibilityLabel([model.caption ?? "", model.title, model.subtitle, model.progressText ?? ""].filter { !$0.isEmpty }.joined(separator: ", "))
    v.toolTip = model.subtitle.isEmpty ? model.title : "\(model.title) — \(model.subtitle)"
    let id = model.id
    v.play.target = playTarget(for: id)
    v.play.action = #selector(NookActionProxy.handleAction(_:))
    v.imageView.image = NookImages.shared.cached(model.image)
    if v.imageView.image == nil, !model.image.isEmpty {
      let src = model.image
      v.imageView.identifier = NSUserInterfaceItemIdentifier(src)
      NookImages.shared.load(src) { [weak v] image in
        guard let v, v.imageView.identifier?.rawValue == src else { return }
        v.imageView.image = image
        v.placeholder.isHidden = image != nil
        if image == nil { v.placeholder.stringValue = placeholderText }
        v.needsLayout = true
      }
    } else {
      v.imageView.identifier = NSUserInterfaceItemIdentifier(model.image)
    }
    v.refreshColors()
    v.needsLayout = true
  }

  private var playTargets: [String: NookActionProxy] = [:]
  private func playTarget(for id: String) -> NookActionProxy {
    if let existing = playTargets[id] { return existing }
    let target = NookActionProxy()
    target.onAction = { [weak self] _ in
      guard let self, let index = self.items.firstIndex(where: { $0.id == id }) else { return }
      self.send(self.onPlayListener, index)
    }
    playTargets[id] = target
    return target
  }

  private func send(_ listener: (any Callback<String, Void>)?, _ index: Int) {
    guard index >= 0, index < items.count else { return }
    do { try listener?.callSync(items[index].id) } catch { NookKitSupport.report(error) }
  }

  private func applySelection() {
    grid.deselectAll(nil)
    if let selectedId, let index = items.firstIndex(where: { $0.id == selectedId }) {
      grid.selectItems(at: [IndexPath(item: index, section: 0)], scrollPosition: [])
    }
  }

  fileprivate func selectionChanged() {
    guard !applying, let path = grid.selectionIndexPaths.first else { return }
    send(onSelectListener, path.item)
  }

  func setOnSelect(listener: (any Callback<String, Void>)?) throws { onSelectListener = listener }
  func setOnActivate(listener: (any Callback<String, Void>)?) throws { onActivateListener = listener }
  func setOnPlay(listener: (any Callback<String, Void>)?) throws { onPlayListener = listener }
  func setOnContextMenu(listener: (any Callback<(String, Double, Double), Void>)?) throws { onMenuListener = listener }
  func setOnNearEnd(listener: (any Callback<(), Void>)?) throws {
    onNearEndListener = listener
    if listener != nil { nearEnd.contentChanged() }
  }

  deinit {
    onSelectListener = nil
    onActivateListener = nil
    onPlayListener = nil
    onMenuListener = nil
    onNearEndListener = nil
    NookKitSupport.onMainThread { [grid, proxy, playTargets] in
      withExtendedLifetime((proxy, playTargets)) {
        grid.onActivate = nil
        grid.onMenu = nil
        grid.dataSource = nil
        grid.delegate = nil
      }
    }
  }
}

enum NookGridInitials {
  /// "J. R. R. Tolkien" → "JT", "Andy Weir" → "AW".
  static func of(_ name: String) -> String {
    let words = name.split(whereSeparator: { $0 == " " || $0 == "." }).filter { !$0.isEmpty }
    guard let first = words.first?.first else { return "" }
    guard words.count > 1, let last = words.last?.first else { return String(first).uppercased() }
    return (String(first) + String(last)).uppercased()
  }
}
