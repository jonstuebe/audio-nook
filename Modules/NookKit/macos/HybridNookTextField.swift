internal import AppKit
internal import Foundation
internal import NitroModules
internal import NitroUIRenderer

private final class TextFieldDelegate: NSObject, NSTextFieldDelegate {
  var onChange: ((String) -> Void)?
  var onSubmit: (() -> Void)?
  /// Returns true when JS handles Escape (a Cancel button), so the field doesn't also act on it.
  var onCancel: (() -> Bool)?

  func controlTextDidChange(_ obj: Notification) {
    guard let field = obj.object as? NSTextField else { return }
    onChange?(field.stringValue)
  }

  func control(_ control: NSControl, textView: NSTextView, doCommandBy selector: Selector) -> Bool {
    if selector == #selector(NSResponder.insertNewline(_:)) {
      onSubmit?()
      // Not handled: the window's default button (key equivalent Return) still gets it.
      return false
    }
    if selector == #selector(NSResponder.cancelOperation(_:)) {
      return onCancel?() ?? false
    }
    return false
  }
}

/// Text set through accessibility (VoiceOver, Dictation, automation) skips
/// controlTextDidChange, so these fields report it themselves.
private final class NookPlainField: NSTextField {
  var onAccessibilityValue: ((String) -> Void)?
  override func setAccessibilityValue(_ value: Any?) {
    super.setAccessibilityValue(value)
    if let s = value as? String { stringValue = s; onAccessibilityValue?(s) }
  }
}

private final class NookSecureField: NSSecureTextField {
  var onAccessibilityValue: ((String) -> Void)?
  override func setAccessibilityValue(_ value: Any?) {
    super.setAccessibilityValue(value)
    if let s = value as? String { stringValue = s; onAccessibilityValue?(s) }
  }
}

/// A standard bezeled NSTextField, or an NSSecureTextField when `secure`.
final class HybridNookTextField: HybridNookTextFieldSpec {
  typealias AllowedChildrenType = Never

  let view = NookHostView(frame: .zero)
  let layoutNode: LayoutNode
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  private var field: NSTextField
  private let delegate = TextFieldDelegate()
  private var onChangeListener: (any Callback<String, Void>)?
  private var onSubmitListener: (any Callback<(), Void>)?
  private var onCancelListener: (any Callback<(), Void>)?

  var text: String = "" {
    didSet { if field.stringValue != text { field.stringValue = text } }
  }
  var placeholder: String? = nil {
    didSet { field.placeholderString = placeholder }
  }
  var secure: Bool = false {
    didSet { if secure != oldValue { replaceField() } }
  }
  var disabled: Bool = false {
    didSet { field.isEnabled = !disabled }
  }
  var accessibilityLabel: String? = nil {
    didSet { field.setAccessibilityLabel(accessibilityLabel) }
  }

  override init() throws {
    let made = HybridNookTextField.makeField(secure: false)
    field = made
    layoutNode = NookKitSupport.measuredNode {
      let fit = made.fittingSize
      return CGSize(width: max(fit.width, 200), height: max(fit.height, 22))
    }
    try super.init()
    attach(made)
  }

  private static func makeField(secure: Bool) -> NSTextField {
    let f: NSTextField = secure ? NookSecureField() : NookPlainField()
    f.isBezeled = true
    f.bezelStyle = .squareBezel
    f.isEditable = true
    f.isSelectable = true
    f.usesSingleLineMode = true
    f.lineBreakMode = .byTruncatingTail
    f.cell?.wraps = false
    f.cell?.isScrollable = true
    f.font = NSFont.systemFont(ofSize: NSFont.systemFontSize)
    return f
  }

  private func attach(_ f: NSTextField) {
    f.delegate = delegate
    let fromAccessibility: (String) -> Void = { [weak self] value in self?.delegate.onChange?(value) }
    (f as? NookPlainField)?.onAccessibilityValue = fromAccessibility
    (f as? NookSecureField)?.onAccessibilityValue = fromAccessibility
    delegate.onChange = { [weak self] value in
      guard let self else { return }
      self.text = value
      do { try self.onChangeListener?.callSync(value) } catch { NookKitSupport.report(error) }
    }
    delegate.onSubmit = { [weak self] in
      do { try self?.onSubmitListener?.callSync() } catch { NookKitSupport.report(error) }
    }
    delegate.onCancel = { [weak self] in
      guard let listener = self?.onCancelListener else { return false }
      do { try listener.callSync() } catch { NookKitSupport.report(error) }
      return true
    }
    view.content = f
  }

  private func replaceField() {
    let next = HybridNookTextField.makeField(secure: secure)
    next.stringValue = field.stringValue
    next.placeholderString = placeholder
    next.isEnabled = !disabled
    next.setAccessibilityLabel(accessibilityLabel)
    field.delegate = nil
    field = next
    attach(next)
  }

  func setOnChange(listener: (any Callback<String, Void>)?) throws { onChangeListener = listener }
  func setOnSubmit(listener: (any Callback<(), Void>)?) throws { onSubmitListener = listener }
  func setOnCancel(listener: (any Callback<(), Void>)?) throws { onCancelListener = listener }

  func focus() throws -> Bool {
    guard let window = field.window else { return false }
    return window.makeFirstResponder(field)
  }

  deinit {
    onChangeListener = nil
    onSubmitListener = nil
    onCancelListener = nil
    NookKitSupport.onMainThread { [field, delegate] in
      withExtendedLifetime(delegate) { field.delegate = nil }
    }
  }
}
