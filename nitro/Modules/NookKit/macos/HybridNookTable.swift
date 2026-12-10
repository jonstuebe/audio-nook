internal import AppKit
internal import Foundation
internal import NitroModules
internal import NitroUIRenderer

/// A scroll view that, when its table is sized to fit its rows, hands scrolling to the page.
final class NookPassThroughScrollView: NSScrollView {
  var passesScrolling = false
  override func scrollWheel(with event: NSEvent) {
    if passesScrolling { nextResponder?.scrollWheel(with: event) } else { super.scrollWheel(with: event) }
  }
}

/// A row that accessibility clients can open (Press, as double-click does) and right-click
/// (Show Menu), so VoiceOver users reach the same commands.
final class NookTableRowView: NSTableRowView {
  private var table: NookTableView? {
    var v: NSView? = superview
    while let s = v, !(s is NookTableView) { v = s.superview }
    return v as? NookTableView
  }
  private var row: Int { table?.row(for: self) ?? -1 }

  override func accessibilityPerformPress() -> Bool {
    guard let table, row >= 0 else { return false }
    let row = self.row
    DispatchQueue.main.async { table.onActivateRow?(row) }
    return true
  }

  override func accessibilityPerformShowMenu() -> Bool {
    guard let table, row >= 0 else { return false }
    if !table.selectedRowIndexes.contains(row) {
      table.selectRowIndexes(IndexSet(integer: row), byExtendingSelection: false)
    }
    let row = self.row, point = NSPoint(x: frame.minX + 20, y: frame.midY)
    DispatchQueue.main.async { table.onMenu?(row, point) }
    return true
  }

  override func isAccessibilitySelectorAllowed(_ selector: Selector) -> Bool {
    if selector == #selector(accessibilityPerformShowMenu) || selector == #selector(accessibilityPerformPress) { return true }
    return super.isAccessibilitySelectorAllowed(selector)
  }
}

final class NookTableView: NSTableView {
  var onMenu: ((Int, NSPoint) -> Void)?
  var onReturn: (() -> Void)?
  var onActivateRow: ((Int) -> Void)?

  override func menu(for event: NSEvent) -> NSMenu? {
    let point = convert(event.locationInWindow, from: nil)
    let row = self.row(at: point)
    guard row >= 0 else { return nil }
    if !selectedRowIndexes.contains(row) {
      selectRowIndexes(IndexSet(integer: row), byExtendingSelection: false)
    }
    onMenu?(row, point)
    return nil
  }

  override func keyDown(with event: NSEvent) {
    if event.keyCode == 36 || event.keyCode == 76 { onReturn?() } else { super.keyDown(with: event) }
  }
}

private final class TableProxy: NSObject, NSTableViewDataSource, NSTableViewDelegate {
  weak var owner: HybridNookTable?

  func numberOfRows(in tableView: NSTableView) -> Int { owner?.rows.count ?? 0 }

  func tableView(_ tableView: NSTableView, viewFor tableColumn: NSTableColumn?, row: Int) -> NSView? {
    guard let owner, let tableColumn else { return nil }
    return owner.cell(tableView, column: tableColumn, row: row)
  }

  func tableViewSelectionDidChange(_ notification: Notification) { owner?.selectionChanged() }

  func tableView(_ tableView: NSTableView, rowViewForRow row: Int) -> NSTableRowView? { NookTableRowView() }
}

/// NSTableView with text, image and progress columns, inside an NSScrollView.
final class HybridNookTable: HybridNookTableSpec {
  typealias AllowedChildrenType = Never

  let view = NookHostView(frame: .zero)
  let layoutNode: LayoutNode
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private let scroll = NookPassThroughScrollView()
  private let table = NookTableView()
  private let proxy = TableProxy()
  private let actionProxy = NookActionProxy()
  private var applying = false
  private var onSelectListener: (any Callback<String, Void>)?
  private var onActivateListener: (any Callback<String, Void>)?
  private var onMenuListener: (any Callback<(String, Double, Double), Void>)?
  private var onNearEndListener: (any Callback<(), Void>)?
  private lazy var nearEnd: NookNearEndWatcher = {
    let w = NookNearEndWatcher(scroll)
    w.onNearEnd = { [weak self] in
      do { try self?.onNearEndListener?.callSync() } catch { NookKitSupport.report(error) }
    }
    return w
  }()

  var columns: [NookTableColumn] = [] { didSet { rebuildColumns() } }
  var rows: [NookTableRow] = [] {
    didSet {
      applying = true
      table.reloadData()
      applySelection()
      applying = false
      layoutNode.markDirty()
      if onNearEndListener != nil { nearEnd.contentChanged() }
    }
  }
  var selectedId: String? = nil { didSet { applying = true; applySelection(); applying = false } }
  var headerVisible: Bool = true {
    didSet {
      table.headerView = headerVisible ? NSTableHeaderView() : nil
      layoutNode.markDirty()
    }
  }
  var rowHeight: Double = 24 {
    didSet { table.rowHeight = CGFloat(rowHeight); layoutNode.markDirty() }
  }
  var scrollable: Bool = true {
    didSet {
      scroll.passesScrolling = !scrollable
      scroll.hasVerticalScroller = scrollable
      layoutNode.markDirty()
    }
  }
  var alternatingRows: Bool = false {
    didSet { table.usesAlternatingRowBackgroundColors = alternatingRows }
  }
  var accessibilityLabel: String? = nil {
    didSet { table.setAccessibilityLabel(accessibilityLabel) }
  }

  override init() throws {
    let tableRef = table
    let scrollRef = scroll
    layoutNode = NookKitSupport.measuredNode {
      guard scrollRef.passesScrolling else { return CGSize(width: 200, height: 120) }
      let header = tableRef.headerView?.frame.height ?? 0
      let height = CGFloat(tableRef.numberOfRows) * (tableRef.rowHeight + tableRef.intercellSpacing.height)
      return CGSize(width: 200, height: header + height + 8)
    }
    try super.init()

    scroll.documentView = table
    scroll.hasVerticalScroller = true
    scroll.hasHorizontalScroller = false
    scroll.autohidesScrollers = true
    scroll.drawsBackground = false
    scroll.borderType = .noBorder

    table.style = .inset
    table.rowHeight = 24
    table.allowsMultipleSelection = false
    table.allowsEmptySelection = true
    table.allowsTypeSelect = true
    table.columnAutoresizingStyle = .uniformColumnAutoresizingStyle
    table.backgroundColor = .clear
    table.dataSource = proxy
    table.delegate = proxy
    proxy.owner = self
    actionProxy.onAction = { [weak self] _ in self?.activate(row: self?.table.clickedRow ?? -1) }
    table.target = actionProxy
    table.doubleAction = #selector(NookActionProxy.handleAction(_:))
    table.onReturn = { [weak self] in self?.activate(row: self?.table.selectedRow ?? -1) }
    table.onActivateRow = { [weak self] row in self?.activate(row: row) }
    table.onMenu = { [weak self] row, point in
      guard let self, row < self.rows.count else { return }
      let local = self.view.convert(point, from: self.table)
      do { try self.onMenuListener?.callSync(self.rows[row].id, Double(local.x), Double(local.y)) } catch { NookKitSupport.report(error) }
    }
    view.content = scroll
    // Fit the columns to the visible width whenever the table's frame changes, so a narrow
    // panel (the player's chapters) never clips its last column.
    scroll.contentView.postsFrameChangedNotifications = true
    frameObserver = NotificationCenter.default.addObserver(forName: NSView.frameDidChangeNotification, object: scroll.contentView, queue: .main) { [weak tableRef] _ in
      tableRef?.sizeToFit()
    }
  }

  private var frameObserver: NSObjectProtocol?

  private func rebuildColumns() {
    for column in table.tableColumns { table.removeTableColumn(column) }
    for spec in columns {
      let column = NSTableColumn(identifier: NSUserInterfaceItemIdentifier(spec.id))
      column.title = spec.title
      column.width = CGFloat(spec.width)
      column.minWidth = CGFloat(spec.minWidth ?? min(spec.width, 40))
      column.isEditable = false
      column.resizingMask = spec.grows == true ? [.autoresizingMask, .userResizingMask] : [.userResizingMask]
      if spec.grows != true { column.maxWidth = max(CGFloat(spec.width) * 3, column.minWidth) }
      switch spec.align {
      case "right": column.headerCell.alignment = .right
      case "center": column.headerCell.alignment = .center
      default: break
      }
      table.addTableColumn(column)
    }
    table.sizeToFit()
    table.reloadData()
  }

  fileprivate func cell(_ tableView: NSTableView, column: NSTableColumn, row: Int) -> NSView? {
    guard row < rows.count, let index = columns.firstIndex(where: { $0.id == column.identifier.rawValue }) else { return nil }
    let spec = columns[index]
    let model = rows[row]
    let value = index < model.cells.count ? model.cells[index] : ""
    switch spec.kind {
    case "image":
      let id = NSUserInterfaceItemIdentifier("image")
      let imageView = (tableView.makeView(withIdentifier: id, owner: nil) as? NSImageView) ?? {
        let v = NSImageView()
        v.identifier = id
        v.imageScaling = .scaleProportionallyUpOrDown
        v.wantsLayer = true
        v.layer?.cornerRadius = 3
        v.layer?.masksToBounds = true
        return v
      }()
      imageView.image = NookImages.shared.cached(value)
      if imageView.image == nil {
        let expected = value
        imageView.toolTip = expected
        NookImages.shared.load(value) { [weak imageView] image in
          guard let imageView, imageView.toolTip == expected else { return }
          imageView.image = image
        }
      }
      imageView.toolTip = value
      imageView.setAccessibilityElement(false)
      return imageView
    case "progress":
      let id = NSUserInterfaceItemIdentifier("progress")
      let bar = (tableView.makeView(withIdentifier: id, owner: nil) as? NSProgressIndicator) ?? {
        let p = NSProgressIndicator()
        p.identifier = id
        p.style = .bar
        p.isIndeterminate = false
        p.controlSize = .small
        p.minValue = 0
        p.maxValue = 1
        return p
      }()
      let fraction = Double(value) ?? -1
      bar.isHidden = fraction < 0
      bar.doubleValue = max(0, min(1, fraction))
      return bar
    default:
      let id = NSUserInterfaceItemIdentifier("text")
      let cellView: NSTableCellView
      if let reused = tableView.makeView(withIdentifier: id, owner: nil) as? NSTableCellView {
        cellView = reused
      } else {
        cellView = NSTableCellView()
        cellView.identifier = id
        let label = NSTextField(labelWithString: "")
        label.translatesAutoresizingMaskIntoConstraints = false
        label.lineBreakMode = .byTruncatingTail
        label.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        cellView.addSubview(label)
        cellView.textField = label
        NSLayoutConstraint.activate([
          label.leadingAnchor.constraint(equalTo: cellView.leadingAnchor, constant: 2),
          label.trailingAnchor.constraint(equalTo: cellView.trailingAnchor, constant: -2),
          label.centerYAnchor.constraint(equalTo: cellView.centerYAnchor),
        ])
      }
      guard let label = cellView.textField else { return cellView }
      label.stringValue = value
      let size = NSFont.systemFontSize
      label.font = spec.numeric == true
        ? NSFont.monospacedDigitSystemFont(ofSize: size, weight: model.bold == true ? .semibold : .regular)
        : NSFont.systemFont(ofSize: size, weight: model.bold == true ? .semibold : .regular)
      label.textColor = spec.secondary == true ? .secondaryLabelColor : .labelColor
      label.alignment = spec.align == "right" ? .right : spec.align == "center" ? .center : .left
      return cellView
    }
  }

  private func applySelection() {
    guard let selectedId, let row = rows.firstIndex(where: { $0.id == selectedId }) else {
      table.deselectAll(nil)
      return
    }
    table.selectRowIndexes(IndexSet(integer: row), byExtendingSelection: false)
  }

  fileprivate func selectionChanged() {
    guard !applying else { return }
    let row = table.selectedRow
    guard row >= 0, row < rows.count else { return }
    do { try onSelectListener?.callSync(rows[row].id) } catch { NookKitSupport.report(error) }
  }

  private func activate(row: Int) {
    guard row >= 0, row < rows.count else { return }
    do { try onActivateListener?.callSync(rows[row].id) } catch { NookKitSupport.report(error) }
  }

  func setOnSelect(listener: (any Callback<String, Void>)?) throws { onSelectListener = listener }
  func setOnActivate(listener: (any Callback<String, Void>)?) throws { onActivateListener = listener }
  func setOnContextMenu(listener: (any Callback<(String, Double, Double), Void>)?) throws { onMenuListener = listener }
  func setOnNearEnd(listener: (any Callback<(), Void>)?) throws {
    onNearEndListener = listener
    if listener != nil { nearEnd.contentChanged() }
  }

  deinit {
    if let frameObserver { NotificationCenter.default.removeObserver(frameObserver) }
    onSelectListener = nil
    onActivateListener = nil
    onMenuListener = nil
    onNearEndListener = nil
    NookKitSupport.onMainThread { [table, proxy, actionProxy] in
      withExtendedLifetime((proxy, actionProxy)) {
        table.onMenu = nil
        table.onReturn = nil
        table.onActivateRow = nil
        table.dataSource = nil
        table.delegate = nil
        table.target = nil
      }
    }
  }
}
