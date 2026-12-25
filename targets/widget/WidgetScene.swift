import SwiftUI

/// The home scene's sky (`Sky` in src/domain/weather-codes.ts).
enum SceneSky: String {
  case heat, clear, partly, overcast, fog, drizzle, rain, storm, snow, sleet

  /// The sky for a payload without one: the home screen's fallback by verdict.
  static func fallback(status: String) -> SceneSky {
    switch status {
    case "yes": return .clear
    case "maybe": return .partly
    default: return .rain
    }
  }
}

extension SceneSky {
  /// The scene's asset. Only the dry skies ride, so only they have a second,
  /// parked drawing; the rest never leave the bike's side.
  func scene(parked: Bool, night: Bool, close: Bool) -> String {
    let rides = [.clear, .partly, .overcast, .fog].contains(self)
    let pose = parked && rides ? "parked-" : "ride-"
    return (night ? "night-" : "") + pose + rawValue + (close ? "-close" : "")
  }

  /// By day the sky follows the color scheme; after dark it's the home scene's
  /// night sky in both (`night*Sky` in theme.ts).
  func color(for scheme: ColorScheme, night: Bool) -> Color {
    if night {
      switch self {
      case .clear: return Color(hex: 0x2C3270)
      case .partly: return Color(hex: 0x4B3B7C)
      case .heat: return Color(hex: 0x7A3036)
      case .storm: return Color(hex: 0x6B2A45)
      case .snow, .sleet: return Color(hex: 0x34466F)
      default: return Color(hex: 0x2F3C62)
      }
    }
    let dark = scheme == .dark
    switch self {
    case .clear: return Color(hex: dark ? 0x294887 : 0x93C9F5)
    case .partly: return Color(hex: dark ? 0x594480 : 0xCDB2F0)
    case .heat: return Color(hex: dark ? 0x923C25 : 0xFF9356)
    case .storm: return Color(hex: dark ? 0x852F50 : 0xFF8790)
    default: return Color(hex: dark ? 0x35476A : 0xAFC6DB)
    }
  }
}

/// Anchor the rider and weather on the right and crop the panorama on the left.
/// The cat is as tall as the space allows, up to `fraction` of the width.
struct SceneBackdrop: View {
  let sky: SceneSky
  let parked: Bool
  let night: Bool
  let scheme: ColorScheme
  let fraction: CGFloat
  /// The small widget's drawing: no sun or cloud, so the temperature fits beside the cat.
  var close = false
  /// Pushes the scene off the right edge, in the drawing's own points.
  var nudge: CGFloat = 0
  /// Below 1, draws the scene smaller, toward the bottom right corner.
  var shrink: CGFloat = 1

  var body: some View {
    GeometryReader { proxy in
      let size = proxy.size
      let scale = min(size.width * fraction / 336, size.height / 202) * shrink
      sky.color(for: scheme, night: night)
        .overlay(alignment: .bottomTrailing) {
          Image(sky.scene(parked: parked, night: night, close: close))
            .resizable()
            .interpolation(.high)
            .frame(width: (close ? 640 : 1280) * scale, height: 202 * scale)
            .offset(x: nudge * scale)
        }
        .clipped()
        // Fade only the trail below the wheels into the widget container.
        .mask {
          VStack(spacing: 0) {
            Color.white
            LinearGradient(colors: [.white, .clear], startPoint: .top, endPoint: .bottom)
              .frame(height: 20 * scale)
          }
        }
    }
    .accessibilityHidden(true)
  }
}
