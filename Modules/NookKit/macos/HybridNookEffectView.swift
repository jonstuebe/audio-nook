internal import AppKit
internal import NitroModules
internal import NitroUIRenderer

/// Flipped container whose bottom layer is an NSVisualEffectView; children sit on top.
final class NookEffectHostView: FlippedView {
  let effect = NSVisualEffectView(frame: .zero)

  override init(frame frameRect: NSRect) {
    super.init(frame: frameRect)
    effect.autoresizingMask = [.width, .height]
    effect.frame = bounds
    effect.state = .followsWindowActiveState
    addSubview(effect)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError() }

  override func layout() {
    super.layout()
    if effect.frame != bounds { effect.frame = bounds }
  }
}

final class HybridNookEffectView: HybridNookEffectViewSpec {
  typealias AllowedChildrenType = any View

  let view = NookEffectHostView(frame: .zero)
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var material: String = "sidebar" {
    didSet { view.effect.material = HybridNookEffectView.material(material) }
  }
  var behindWindow: Bool = true {
    didSet { view.effect.blendingMode = behindWindow ? .behindWindow : .withinWindow }
  }

  override init() throws {
    try super.init()
    view.effect.material = .sidebar
    view.effect.blendingMode = .behindWindow
  }

  private static func material(_ name: String) -> NSVisualEffectView.Material {
    switch name {
    case "headerView": return .headerView
    case "windowBackground": return .windowBackground
    case "contentBackground": return .contentBackground
    case "underPageBackground": return .underPageBackground
    case "hudWindow": return .hudWindow
    case "popover": return .popover
    case "titlebar": return .titlebar
    default: return .sidebar
    }
  }

  func appendChild(child: any HybridViewSpec) throws {
    view.addSubview(child.view)
    child.parentReference = self
  }

  func insertBefore(child: any HybridViewSpec, beforeChild: any HybridViewSpec) throws {
    if child === beforeChild { return }
    view.addSubview(child.view, positioned: .below, relativeTo: beforeChild.view)
    child.parentReference = self
  }

  func removeChild(child: any HybridViewSpec) throws {
    child.view.removeFromSuperview()
    child.parentReference = nil
  }
}
