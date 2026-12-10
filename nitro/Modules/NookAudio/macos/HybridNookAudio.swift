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

  static func download(job: String, url: String, headerNames: [String], headerValues: [String], to: String, resumeFrom: String) throws -> any Promise<NookDownloadResult> {
    guard let remote = URL(string: url) else { throw RuntimeError("Not a URL: '\(url)'.") }
    var request = URLRequest(url: remote, timeoutInterval: 600)
    for (name, value) in zip(headerNames, headerValues) { request.setValue(value, forHTTPHeaderField: name) }
    let target = URL(fileURLWithPath: to)
    // Resume data is used once: read and deleted before the task starts.
    var resumeData: Data?
    if !resumeFrom.isEmpty, FileManager.default.fileExists(atPath: resumeFrom) {
      resumeData = try? Data(contentsOf: URL(fileURLWithPath: resumeFrom))
      try? FileManager.default.removeItem(atPath: resumeFrom)
    }
    return .async {
      try await withCheckedThrowingContinuation { (done: CheckedContinuation<NookDownloadResult, Error>) in
        @Sendable func handle(_ temp: URL?, _ response: URLResponse?, _ error: Error?, resumed: Bool) {
          if let error {
            // Resume data the server or the system can no longer honour (the partial file was
            // cleaned up, the file changed): start the track over, unless this was a cancel.
            let ns = error as NSError
            if resumed, !(ns.domain == NSURLErrorDomain && ns.code == NSURLErrorCancelled), !Downloads.shared.wasStopped(job) {
              let fresh = URLSession.shared.downloadTask(with: request) { t, r, e in handle(t, r, e, resumed: false) }
              Downloads.shared.start(job, fresh)
              return
            }
            Downloads.shared.finish(job)
            return done.resume(throwing: error)
          }
          Downloads.shared.finish(job)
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
        let task: URLSessionDownloadTask
        if let resumeData {
          task = URLSession.shared.downloadTask(withResumeData: resumeData) { t, r, e in handle(t, r, e, resumed: true) }
        } else {
          task = URLSession.shared.downloadTask(with: request) { t, r, e in handle(t, r, e, resumed: false) }
        }
        Downloads.shared.start(job, task)
      }
    }
  }

  static func cancelDownload(job: String) throws { Downloads.shared.cancel(job) }

  static func pauseDownload(job: String, resumeTo: String) throws -> any Promise<Bool> {
    return .async {
      guard let data = await Downloads.shared.pause(job) else { return false }
      let url = URL(fileURLWithPath: resumeTo)
      try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
      try data.write(to: url, options: .atomic)
      return true
    }
  }

  static func downloadProgress(job: String) throws -> NookDownloadProgress {
    Downloads.shared.progress(job)
  }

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
    // Replace rather than update: a new item's access list trusts the build that wrote it, so a
    // sign-in saved by an older (differently signed) build stops prompting once it is saved again.
    let removed = SecItemDelete(query(service, account) as CFDictionary)
    guard removed == errSecSuccess || removed == errSecItemNotFound else { throw RuntimeError("Keychain write failed (\(removed))") }
    var q = query(service, account)
    q[kSecValueData as String] = Data(value.utf8)
    let added = SecItemAdd(q as CFDictionary, nil)
    guard added == errSecSuccess else { throw RuntimeError("Keychain write failed (\(added))") }
  }
  static func keychainDelete(service: String, account: String) throws {
    let status = SecItemDelete(query(service, account) as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { throw RuntimeError("Keychain delete failed (\(status))") }
  }

  // MARK: The place at quit

  static func setQuitPlace(json: String) throws { QuitPlace.shared.set(json) }

  static func takeText(path: String) throws -> String {
    guard let data = FileManager.default.contents(atPath: path) else { return "" }
    try? FileManager.default.removeItem(atPath: path)
    return String(data: data, encoding: .utf8) ?? ""
  }
}

/// What to do with the listener's place when the app quits: JS keeps it current, and on
/// NSApplication.willTerminate it is sent (a streamed book's session closed, waiting at most 2 s
/// so quitting can't hang) or written to a file the next launch queues for the server.
private final class QuitPlace: @unchecked Sendable {
  static let shared = QuitPlace()
  private struct Place: Decodable {
    let file: String
    let sessionId: String
    let itemId: String
    let local: Bool
    let position: Double
    let timeListened: Double
    let duration: Double
    let server: String
    let token: String
  }
  private var place: Place?
  private var observer: NSObjectProtocol?

  func set(_ json: String) {
    place = json.isEmpty ? nil : try? JSONDecoder().decode(Place.self, from: Data(json.utf8))
    if observer == nil {
      observer = NotificationCenter.default.addObserver(forName: NSApplication.willTerminateNotification, object: nil, queue: nil) { [weak self] _ in
        self?.quit()
      }
    }
  }

  func quit() {
    guard let p = place else { return }
    place = nil
    // The player's own position is the freshest (JS reads it four times a second).
    let at = Player.shared.isLoaded ? Player.shared.position() : p.position
    let now = (Date().timeIntervalSince1970 * 1000).rounded()
    if !p.local && close(p, at) { return }
    let kept: [String: Any] = ["libraryItemId": p.itemId, "currentTime": at, "duration": p.duration, "at": now, "local": p.local]
    guard let data = try? JSONSerialization.data(withJSONObject: kept) else { return }
    let url = URL(fileURLWithPath: p.file)
    try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    try? data.write(to: url, options: .atomic)
  }

  /// Closes the session; true when the server took it within 2 s.
  private func close(_ p: Place, _ at: Double) -> Bool {
    guard let url = URL(string: "\(p.server)/api/session/\(p.sessionId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? p.sessionId)/close") else { return false }
    var req = URLRequest(url: url, timeoutInterval: 2)
    req.httpMethod = "POST"
    req.setValue("application/json", forHTTPHeaderField: "content-type")
    req.setValue("Bearer \(p.token)", forHTTPHeaderField: "authorization")
    req.httpBody = try? JSONSerialization.data(withJSONObject: ["currentTime": at, "timeListened": p.timeListened, "duration": p.duration])
    let done = DispatchSemaphore(value: 0)
    final class Box: @unchecked Sendable { var ok = false }
    let box = Box()
    let task = URLSession.shared.dataTask(with: req) { _, response, error in
      if error == nil, let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) { box.ok = true }
      done.signal()
    }
    task.resume()
    if done.wait(timeout: .now() + 2) == .timedOut { task.cancel(); return false }
    return box.ok
  }
}

/// Running downloads by job, so a cancel, a pause or a progress read can find its task.
private final class Downloads: @unchecked Sendable {
  static let shared = Downloads()
  private let lock = NSLock()
  private var tasks: [String: URLSessionDownloadTask] = [:]
  private var stopped: Set<String> = []

  func start(_ job: String, _ task: URLSessionDownloadTask) {
    lock.lock(); tasks[job] = task; stopped.remove(job); lock.unlock()
    task.resume()
  }
  func finish(_ job: String) { lock.lock(); tasks[job] = nil; stopped.remove(job); lock.unlock() }
  /// Whether the job was cancelled or paused on purpose (so a failed resume isn't retried).
  func wasStopped(_ job: String) -> Bool { lock.lock(); defer { lock.unlock() }; return stopped.contains(job) }
  func cancel(_ job: String) {
    lock.lock(); let task = tasks.removeValue(forKey: job); if task != nil { stopped.insert(job) }; lock.unlock()
    task?.cancel()
  }
  func pause(_ job: String) async -> Data? {
    lock.lock(); let task = tasks[job]; if task != nil { stopped.insert(job) }; lock.unlock()
    guard let task else { return nil }
    return await withCheckedContinuation { (done: CheckedContinuation<Data?, Never>) in
      task.cancel(byProducingResumeData: { data in done.resume(returning: data) })
    }
  }
  func progress(_ job: String) -> NookDownloadProgress {
    lock.lock(); let task = tasks[job]; lock.unlock()
    guard let task else { return NookDownloadProgress(received: 0, expected: 0) }
    // The task's NSProgress counts what a resumed download already had; the byte counters don't.
    let p = task.progress
    let expected = p.totalUnitCount > 0 ? Double(p.totalUnitCount) : max(0, Double(task.countOfBytesExpectedToReceive))
    return NookDownloadProgress(received: Double(max(p.completedUnitCount, task.countOfBytesReceived)), expected: expected)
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
  /// Where a seek is going until AVPlayer gets there, so a read straight after it isn't stale.
  private var seekingTo: Double?
  var isLoaded: Bool { !urls.isEmpty }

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
    seekingTo = nil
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
      player.seek(to: CMTime(seconds: seconds, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero, completionHandler: landed(seekingTo))
    } else {
      seekingTo = nil
    }
  }

  /// Clears `seekingTo` once the seek to `target` has landed (or was replaced by a later one).
  private func landed(_ target: Double?) -> @Sendable (Bool) -> Void {
    { [weak self] _ in DispatchQueue.main.async { if self?.seekingTo == target { self?.seekingTo = nil } } }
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
    seekingTo = max(0, position)
    if index != current || player.currentItem == nil {
      use(track: index, at: inTrack)
    } else {
      player.seek(to: CMTime(seconds: inTrack, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero, completionHandler: landed(max(0, position)))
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
    if let seekingTo { return seekingTo }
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
