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
  func scene(parked: Bool) -> String {
    switch self {
    case .clear, .partly, .overcast, .fog: return (parked ? "parked-" : "ride-") + rawValue
    default: return "ride-" + rawValue
    }
  }

  func color(for scheme: ColorScheme) -> Color {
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
struct SceneBackdrop: View {
  let sky: SceneSky
  let parked: Bool
  let scheme: ColorScheme
  let fraction: CGFloat
  var topClearance: CGFloat = 0

  var body: some View {
    GeometryReader { proxy in
      let size = proxy.size
      let scale = min(size.width * fraction / 336, max(0, size.height - topClearance) / 202)
      sky.color(for: scheme)
        .overlay(alignment: .bottomTrailing) {
          Image(sky.scene(parked: parked))
            .resizable()
            .interpolation(.high)
            .frame(width: 1280 * scale, height: 202 * scale)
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
