import AVFoundation
import Foundation

/// Reads Flumen's persisted sound setting from UserDefaults for native-only paths
/// such as agent proposal notifications and notification banner sound gating.
enum SoundPreferences {
    static func isSoundEnabled() -> Bool {
        guard let stateString = UserDefaults.standard.string(forKey: "pomodoroState"),
              let data = stateString.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            return true
        }

        if let pomodoro = json["pomodoro"] as? [String: Any],
           let config = pomodoro["config"] as? [String: Any],
           let val = config["soundEnabled"] as? Bool {
            return val
        }
        if let config = json["config"] as? [String: Any],
           let val = config["soundEnabled"] as? Bool {
            return val
        }
        return true
    }
}

/// Preloaded, non-overlapping native audio player for the bundled Zen cues.
/// Respects macOS system mute and output volume naturally and plays even when
/// the menu-bar popover is closed or hidden.
final class SoundPlayer {
    static let shared = SoundPlayer()

    static let allCues: [String] = [
        "start",
        "play",
        "pause",
        "complete",
        "wake",
        "skip-next",
        "streak",
        "check",
        "checkpoint",
        "error"
    ]

    private var players: [String: AVAudioPlayer] = [:]
    private var currentPlayer: AVAudioPlayer?

    private init() {
        preloadAll()
    }

    func preloadAll() {
        for cue in Self.allCues {
            guard players[cue] == nil, let url = soundURL(for: cue) else { continue }
            do {
                let player = try AVAudioPlayer(contentsOf: url)
                player.prepareToPlay()
                players[cue] = player
            } catch {
                print("SoundPlayer: Failed to preload '\(cue)': \(error)")
            }
        }
    }

    func play(cue: String, volume: Double) {
        let clampedVolume = Float(min(1.0, max(0.0, volume)))
        guard clampedVolume > 0 else { return }

        if players[cue] == nil, let url = soundURL(for: cue) {
            if let player = try? AVAudioPlayer(contentsOf: url) {
                player.prepareToPlay()
                players[cue] = player
            }
        }

        guard let player = players[cue] else {
            print("SoundPlayer: Missing audio asset for cue '\(cue)'")
            return
        }

        // Prevent overlapping/layering: stop any active cue and restart cleanly.
        if let active = currentPlayer, active.isPlaying {
            active.stop()
            active.currentTime = 0
        }
        if player.isPlaying {
            player.stop()
        }
        player.currentTime = 0
        player.volume = clampedVolume
        player.play()
        currentPlayer = player
    }

    private func soundURL(for cue: String) -> URL? {
        if let url = Bundle.main.url(forResource: cue, withExtension: "mp3", subdirectory: "Sounds") {
            return url
        }
        return Bundle.main.url(forResource: cue, withExtension: "mp3")
    }
}
