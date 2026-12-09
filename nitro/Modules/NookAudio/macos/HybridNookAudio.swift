internal import AVFoundation
internal import AppKit
internal import Foundation
internal import MediaPlayer
internal import NitroModules
internal import Security

/// Audio Nook's native side: one AVPlayer for the book playing (its tracks in turn), Now Playing
/// and the media keys, and downloads written straight to disk. Everything NitroUI has no API for.
final class HybridNookAudio: HybridNookAudioSpec {
  // MARK: Playback

  static func load(urls: [String], offsets: [Double], startAt: Double) throws {
    Player.shared.load(urls: urls, offsets: offsets, startAt: startAt)
  }
  static func play() throws { Player.shared.play() }
  static func pause() throws { Player.shared.pause() }
  static func seek(position: Double) throws { Player.shared.seek(position) }
  static func setRate(rate: Double) throws { Player.shared.setRate(Float(rate)) }
  static func setVolume(volume: Double) throws { Player.shared.player.volume = Float(max(0, min(1, volume))) }
  static func unload() throws { Player.shared.unload() }
  static func getState() throws -> NookPlayerState { Player.shared.state() }
  static func setNowPlaying(title: String, artist: String, duration: Double) throws {
    Player.shared.setNowPlaying(title: title, artist: artist, duration: duration)
  }

  // MARK: Files

  static func dataDirectory() throws -> String {
    let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    let dir = base
      .appendingPathComponent(Bundle.main.bundleIdentifier ?? "AudioNook", isDirectory: true)
      .appendingPathComponent("downloads", isDirectory: true)
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    return dir.path
  }

  static func download(job: String, url: String, headerNames: [String], headerValues: [String], to: String) throws -> any Promise<NookDownloadResult> {
    guard let remote = URL(string: url) else { throw RuntimeError("Not a URL: '\(url)'.") }
    var request = URLRequest(url: remote, timeoutInterval: 600)
    for (name, value) in zip(headerNames, headerValues) { request.setValue(value, forHTTPHeaderField: name) }
    let target = URL(fileURLWithPath: to)
    return .async {
      try await withCheckedThrowingContinuation { (done: CheckedContinuation<NookDownloadResult, Error>) in
        let task = URLSession.shared.downloadTask(with: request) { temp, response, error in
          Downloads.shared.finish(job)
          if let error { return done.resume(throwing: error) }
          let status = (response as? HTTPURLResponse)?.statusCode ?? 0
          guard let temp, (200..<300).contains(status) else {
            return done.resume(returning: NookDownloadResult(status: Double(status), bytes: 0))
          }
          do {
            let fm = FileManager.default
            try fm.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
            if fm.fileExists(atPath: target.path) { try fm.removeItem(at: target) }
            try fm.moveItem(at: temp, to: target)
            let bytes = (try fm.attributesOfItem(atPath: target.path)[.size] as? NSNumber)?.doubleValue ?? 0
            done.resume(returning: NookDownloadResult(status: Double(status), bytes: bytes))
          } catch {
            done.resume(throwing: error)
          }
        }
        Downloads.shared.start(job, task)
      }
    }
  }

  static func cancelDownload(job: String) throws { Downloads.shared.cancel(job) }

  static func removePath(path: String) throws -> any Promise<Void> {
    return .async {
      let fm = FileManager.default
      if fm.fileExists(atPath: path) { try fm.removeItem(atPath: path) }
    }
  }

  // MARK: Keychain
  //
  // A generic password in the login keychain, as the Exact app kept the sign-in. nitro-keychain
  // asks for the data-protection keychain, which needs a team-signed keychain-access-groups
  // entitlement that a locally signed build can't have.

  private static func query(_ service: String, _ account: String) -> [String: Any] {
    [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
  }
  static func keychainGet(service: String, account: String) throws -> String? {
    var q = query(service, account)
    q[kSecReturnData as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var out: CFTypeRef?
    let status = SecItemCopyMatching(q as CFDictionary, &out)
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess, let data = out as? Data else { throw RuntimeError("Keychain read failed (\(status))") }
    return String(data: data, encoding: .utf8)
  }
  static func keychainSet(service: String, account: String, value: String) throws {
    let data = Data(value.utf8)
    let status = SecItemUpdate(query(service, account) as CFDictionary, [kSecValueData as String: data] as CFDictionary)
    if status == errSecItemNotFound {
      var q = query(service, account)
      q[kSecValueData as String] = data
      let added = SecItemAdd(q as CFDictionary, nil)
      guard added == errSecSuccess else { throw RuntimeError("Keychain write failed (\(added))") }
    } else if status != errSecSuccess {
      throw RuntimeError("Keychain write failed (\(status))")
    }
  }
  static func keychainDelete(service: String, account: String) throws {
    let status = SecItemDelete(query(service, account) as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { throw RuntimeError("Keychain delete failed (\(status))") }
  }
}

/// Running downloads by job, so a cancel can find its task.
private final class Downloads: @unchecked Sendable {
  static let shared = Downloads()
  private let lock = NSLock()
  private var tasks: [String: URLSessionDownloadTask] = [:]

  func start(_ job: String, _ task: URLSessionDownloadTask) {
    lock.lock(); tasks[job] = task; lock.unlock()
    task.resume()
  }
  func finish(_ job: String) { lock.lock(); tasks[job] = nil; lock.unlock() }
  func cancel(_ job: String) {
    lock.lock(); let task = tasks.removeValue(forKey: job); lock.unlock()
    task?.cancel()
  }
}

/// One book: its tracks played one after another as a single timeline.
private final class Player: NSObject {
  static let shared = Player()

  let player = AVPlayer()
  private var urls: [URL] = []
  private var offsets: [Double] = []
  private var current = 0
  private var wantsPlay = false
  private var rate: Float = 1
  private var ended = false
  private var endObserver: NSObjectProtocol?
  private var nowPlaying: [String: Any] = [:]
  private var commandsReady = false

  override init() {
    super.init()
    player.automaticallyWaitsToMinimizeStalling = true
  }

  func load(urls raw: [String], offsets: [Double], startAt: Double) {
    unload()
    urls = raw.compactMap { s in s.hasPrefix("/") ? URL(fileURLWithPath: s) : URL(string: s) }
    self.offsets = offsets.count == urls.count ? offsets : Array(repeating: 0, count: urls.count)
    guard !urls.isEmpty else { return }
    seek(startAt)
  }

  func unload() {
    player.pause()
    player.replaceCurrentItem(with: nil)
    if let endObserver { NotificationCenter.default.removeObserver(endObserver) }
    endObserver = nil
    urls = []
    offsets = []
    current = 0
    wantsPlay = false
    ended = false
    MPNowPlayingInfoCenter.default().playbackState = .stopped
  }

  private func trackAt(_ position: Double) -> Int {
    var index = 0
    for (i, start) in offsets.enumerated() where start <= position { index = i }
    return index
  }

  /// Puts track `index` in the player, positioned at `seconds` into it.
  private func use(track index: Int, at seconds: Double) {
    current = index
    let item = AVPlayerItem(url: urls[index])
    item.audioTimePitchAlgorithm = .timeDomain // speech stays natural at other speeds
    if let endObserver { NotificationCenter.default.removeObserver(endObserver) }
    endObserver = NotificationCenter.default.addObserver(
      forName: .AVPlayerItemDidPlayToEndTime, object: item, queue: .main
    ) { [weak self] _ in self?.trackEnded() }
    player.replaceCurrentItem(with: item)
    if seconds > 0.05 {
      player.seek(to: CMTime(seconds: seconds, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
    }
  }

  private func trackEnded() {
    if current + 1 < urls.count {
      use(track: current + 1, at: 0)
      if wantsPlay { player.playImmediately(atRate: rate) }
    } else {
      wantsPlay = false
      ended = true
      updateNowPlaying()
    }
  }

  func seek(_ position: Double) {
    guard !urls.isEmpty else { return }
    ended = false
    let index = trackAt(max(0, position))
    let inTrack = max(0, position - offsets[index])
    if index != current || player.currentItem == nil {
      use(track: index, at: inTrack)
    } else {
      player.seek(to: CMTime(seconds: inTrack, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
    }
    if wantsPlay { player.playImmediately(atRate: rate) }
    updateNowPlaying()
  }

  func play() {
    guard !urls.isEmpty else { return }
    if ended { seek(0) }
    wantsPlay = true
    setUpCommands()
    player.playImmediately(atRate: rate)
    updateNowPlaying()
  }

  func pause() {
    wantsPlay = false
    player.pause()
    updateNowPlaying()
  }

  func setRate(_ value: Float) {
    rate = max(0.5, min(3, value))
    if #available(macOS 13.0, *) { player.defaultRate = rate }
    if wantsPlay { player.rate = rate }
    updateNowPlaying()
  }

  func position() -> Double {
    guard !urls.isEmpty else { return 0 }
    let t = player.currentTime().seconds
    return offsets[current] + (t.isFinite ? t : 0)
  }

  func state() -> NookPlayerState {
    let item = player.currentItem
    let failed = item?.status == .failed
    return NookPlayerState(
      position: position(),
      track: Double(current),
      playing: wantsPlay,
      buffering: wantsPlay && player.timeControlStatus == .waitingToPlayAtSpecifiedRate,
      ended: ended,
      error: failed ? (item?.error?.localizedDescription ?? "The audio couldn't load.") : ""
    )
  }

  // MARK: Now Playing and the media keys

  func setNowPlaying(title: String, artist: String, duration: Double) {
    nowPlaying = [
      MPMediaItemPropertyTitle: title,
      MPMediaItemPropertyArtist: artist,
      MPMediaItemPropertyPlaybackDuration: duration,
    ]
    setUpCommands()
    updateNowPlaying()
  }

  private func updateNowPlaying() {
    guard !nowPlaying.isEmpty else { return }
    var info = nowPlaying
    info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = position()
    info[MPNowPlayingInfoPropertyPlaybackRate] = wantsPlay ? Double(rate) : 0
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    MPNowPlayingInfoCenter.default().playbackState = wantsPlay ? .playing : .paused
  }

  private func setUpCommands() {
    guard !commandsReady else { return }
    commandsReady = true
    let center = MPRemoteCommandCenter.shared()
    center.playCommand.addTarget { [weak self] _ in self?.play(); return .success }
    center.pauseCommand.addTarget { [weak self] _ in self?.pause(); return .success }
    center.togglePlayPauseCommand.addTarget { [weak self] _ in
      guard let self else { return .commandFailed }
      if self.wantsPlay { self.pause() } else { self.play() }
      return .success
    }
    center.skipForwardCommand.preferredIntervals = [30]
    center.skipForwardCommand.addTarget { [weak self] _ in
      guard let self else { return .commandFailed }
      self.seek(self.position() + 30)
      return .success
    }
    center.skipBackwardCommand.preferredIntervals = [30]
    center.skipBackwardCommand.addTarget { [weak self] _ in
      guard let self else { return .commandFailed }
      self.seek(max(0, self.position() - 30))
      return .success
    }
    center.changePlaybackPositionCommand.addTarget { [weak self] event in
      guard let self, let event = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
      self.seek(event.positionTime)
      return .success
    }
  }
}
