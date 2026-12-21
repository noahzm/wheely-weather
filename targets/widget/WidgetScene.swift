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
  var color: Color {
    switch self {
    case .clear: return Color(hex: 0x3255A4)
    case .partly: return Color(hex: 0x9D7AD2)
    case .heat: return Color(hex: 0xFF6C2F)
    case .storm: return Color(hex: 0xF15060)
    default: return Color(hex: 0x3D5588)
    }
  }
}

enum SceneInk {
  static let ink = Palette.light.paper
  static func primary(for sky: SceneSky?) -> Color {
    sky == .heat || sky == .partly || sky == .storm ? Palette.light.ink : ink
  }
  static func secondary(for sky: SceneSky?) -> Color { primary(for: sky) }
}

/// The illustration follows the actual header height. Anchor the rightmost
/// 336 pixels (rider and weather) and crop the landscape on the left.
struct SceneBackdrop: View {
  let sky: SceneSky
  let fraction: CGFloat
  let clearance: CGFloat

  var body: some View {
    GeometryReader { proxy in
      let available = max(0, proxy.size.height - clearance)
      let scale = min(proxy.size.width * fraction / 336, available / 202)
      sky.color
      Image("ride-" + sky.rawValue)
        .resizable().interpolation(.none)
        .frame(width: 1280 * scale, height: 202 * scale)
        .frame(width: proxy.size.width, height: available, alignment: .bottomTrailing)
        .clipped()
      LinearGradient(colors: [.clear, Palette.light.background], startPoint: .top, endPoint: .bottom)
        .frame(height: 22 * scale + clearance)
        .offset(y: available - 22 * scale)
    }
    .accessibilityHidden(true)
  }
}
