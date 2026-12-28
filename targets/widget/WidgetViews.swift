import SwiftUI
import WidgetKit

// The home screen and Lock Screen widget layouts: the home screen's top in
// miniature. The place and temperature sit on the painted sky, and the verdict
// sits on outlined paper with a vivid status beacon bar, matching colored
// star-rating pill, and optional hour strip / kit.

/// What a widget shows at one moment, worked out from the snapshot.
struct VerdictDisplay {
  struct Hour {
    let at: Date
    /// The hour's own rating, which colors its strip block.
    let condition: String?
    /// True when this hour sits inside the verdict's recommended ride window.
    let inWindow: Bool
  }

  struct KitItem {
    let label: String
    let symbol: String
    /// The app's drawn icon, as an asset name.
    let icon: String?
    let kind: String
    let note: String?
  }

  let headline: String
  /// Full single-line reasoning for medium, large, and rectangular Lock Screen widgets.
  let detail: String
  /// Concise reasoning for the narrow small widget so numbers don't truncate.
  let shortDetail: String
  /// 0–5 star rating (in 0.5 steps) matching the app's verdict sticker.
  let stars: Double?
  let temperature: String
  /// Says which way the verdict leans where the widget can't use color.
  let statusSymbol: String
  /// Current weather SF Symbol, shown subtly when there is no painted sky.
  let weatherSymbol: String
  let placeName: String
  let isCurrentLocation: Bool
  let updatedAt: Date
  /// Past the last projected verdict: dims the card and prompts a refresh.
  let isStale: Bool
  /// Forecast is hours old: shows an "As of" timestamp alongside the city.
  let isOldForecast: Bool
  /// The card's rating color; nil once stale, which shows a plain card.
  let fill: Color?
  /// The painted sky; nil for the plain page once stale.
  let sky: SceneSky?
  /// The scene is after dark: the night drawing, with light lettering on it.
  let night: Bool
  /// Not a time to ride: the cat stands beside its bike, as at home.
  let parked: Bool
  /// Human-readable ride window ("2 PM–5 PM") for the large widget's kit header.
  let windowSpan: String?
  /// The place's own time zone, which the hour strip's times are in.
  let timeZone: TimeZone
  /// The next hours, for the medium and large widgets.
  let hours: [Hour]
  /// Compact kit list for the large widget.
  let kit: [KitItem]
}

/// How the widget is drawn, from WidgetKit's environment.
struct WidgetLook {
  /// Full color; false on Tinted and Clear home screens.
  let fullColor: Bool
  /// The sky shows; false where the system drops the background (StandBy).
  let showsBackground: Bool
  let scheme: ColorScheme

  var palette: Palette { .of(scheme) }

  func onSky(_ display: VerdictDisplay) -> Bool {
    display.sky != nil && fullColor && showsBackground
  }

  /// The lettering over the scene, light on a night sky even in light mode.
  func skyInk(_ display: VerdictDisplay) -> Color {
    onSky(display) && display.night ? Palette.dark.ink : palette.ink
  }
}

// ─── Layouts ─────────────────────────────────────────────────────────────────

/// The gap between a card and the widget's edges; the card's corners stay
/// concentric with the widget's.
private let cardInset: CGFloat = 10

/// How far the scene runs down behind the card below it, so the trail has no gap.
private let sceneOverlap: CGFloat = 8
/// Less on the small widget, whose star pill would cover the wheels.
private let closeOverlap: CGFloat = 4

struct SmallVerdictView: View {
  let display: VerdictDisplay
  let look: WidgetLook

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      VStack(alignment: .leading, spacing: 0) {
        Group {
          if look.onSky(display) {
            VStack(alignment: .leading, spacing: 0) {
              // Stops short of the cat's ears and umbrella.
              ScenePlaceView(display: display, size: 10.5)
                .frame(maxWidth: 86, alignment: .leading)
              Text(display.temperature)
                .font(WidgetType.posterLight(26))
                .padding(.vertical, -4)
            }
            .foregroundStyle(look.skyInk(display))
            .lineLimit(1)
          } else {
            StackedSkyHeader(display: display, look: look)
          }
        }
        .padding(.horizontal, cardInset + 2)
        // Higher on the scene, so the location arrow clears the snow cat's beanie.
        .padding(.top, look.onSky(display) ? 7 : 9)
        .fixedSize(horizontal: false, vertical: true)
        Spacer(minLength: 4)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .backgroundPreferenceValue(TwoLinePlaceKey.self) { twoLines in
        if look.onSky(display), let sky = display.sky {
          SceneBackdrop(
            sky: sky, parked: display.parked, night: display.night, scheme: look.scheme,
            fraction: 1.04, close: true, shrink: twoLines ? 0.82 : 1
          )
          .padding(.bottom, -closeOverlap)
        }
      }
      VerdictCard(display: display, look: look, compact: true)
        .padding([.horizontal, .bottom], cardInset)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

struct MediumVerdictView: View {
  let display: VerdictDisplay
  let look: WidgetLook

  var body: some View {
    Group {
      if look.onSky(display) {
        SceneMediumView(display: display, look: look)
      } else {
        PlainMediumView(display: display, look: look)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

/// The verdict on the left and the cat on the right, as tall as everything above
/// the hour strip.
private struct SceneMediumView: View {
  let display: VerdictDisplay
  let look: WidgetLook

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      VStack(alignment: .leading, spacing: 0) {
        HStack(alignment: .firstTextBaseline, spacing: 7) {
          Text(display.temperature)
            .font(WidgetType.posterLight(28))
            .padding(.vertical, -5)
          ScenePlaceView(display: display, size: 11)
        }
        .foregroundStyle(look.skyInk(display))
        .lineLimit(1)
        // Stops short of the sun, moon or cloud.
        .frame(maxWidth: headerWidth, alignment: .leading)
        .padding(.leading, 4)
        .padding(.top, 7)
        .fixedSize(horizontal: false, vertical: true)
        Spacer(minLength: 7)
        VerdictCard(display: display, look: look, narrow: true)
      }
      .frame(width: 192, alignment: .leading)
      .padding(.leading, cardInset)
      .padding(.bottom, display.hours.isEmpty ? cardInset : 8)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background {
        if let sky = display.sky {
          SceneBackdrop(
            sky: sky, parked: display.parked, night: display.night, scheme: look.scheme,
            fraction: 0.55,
            nudge: nudge(for: sky)
          )
          .padding(.bottom, display.hours.isEmpty ? 0 : -sceneOverlap)
        }
      }
      if !display.hours.isEmpty {
        HourStrip(hours: display.hours, timeZone: display.timeZone, look: look)
          .padding(.horizontal, 10)
          .padding(.top, 5)
          .padding(.bottom, 8)
          .background(CardSurface(fill: look.palette.paper, look: look))
          .padding([.horizontal, .bottom], cardInset)
      }
    }
  }

  /// The gray cloud starts further left than the sun, moon and snow cloud.
  private var headerWidth: CGFloat {
    switch display.sky {
    case .overcast, .fog, .drizzle, .rain, .storm, .sleet: return 146
    case .heat, .snow: return 164
    default: return 157
    }
  }

  /// Brings the cat, the sun and the snow cat out from behind the card.
  private func nudge(for sky: SceneSky) -> CGFloat {
    switch sky {
    case .snow: return 54
    case .heat: return 30
    default: return 10
    }
  }
}

/// Without the scene (Tinted, Clear, StandBy or a stale forecast), one full-width card.
private struct PlainMediumView: View {
  let display: VerdictDisplay
  let look: WidgetLook

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      MediumSkyHeader(display: display, look: look)
        .padding(.horizontal, cardInset + 4)
        .padding(.top, 6)
        .fixedSize(horizontal: false, vertical: true)
      Spacer(minLength: 4)
      Group {
        // Past the last verdict there are no hours left to show.
        if display.hours.isEmpty || display.isStale {
          VerdictCard(display: display, look: look)
        } else {
          TicketCard(display: display, look: look)
        }
      }
      .padding([.horizontal, .bottom], cardInset)
    }
  }
}

struct LargeVerdictView: View {
  let display: VerdictDisplay
  let look: WidgetLook

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      VStack(alignment: .leading, spacing: 0) {
        StackedSkyHeader(display: display, look: look, large: true)
          .padding(.horizontal, cardInset + 4)
          .padding(.top, 12)
          .fixedSize(horizontal: false, vertical: true)
        Spacer(minLength: 8)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .backgroundPreferenceValue(TwoLinePlaceKey.self) { twoLines in
        if look.onSky(display), let sky = display.sky {
          SceneBackdrop(
            sky: sky, parked: display.parked, night: display.night, scheme: look.scheme,
            fraction: 0.64, shrink: twoLines ? 0.92 : 1
          )
          .padding(.bottom, -sceneOverlap)
        }
      }
      VStack(alignment: .leading, spacing: 10) {
        if display.hours.isEmpty || display.isStale {
          VerdictCard(display: display, look: look)
        } else {
          TicketCard(display: display, look: look, roomy: true)
        }
        KitSummaryCard(display: display, look: look)
      }
      .padding([.horizontal, .bottom], cardInset)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

/// Shown before the app has written a verdict (or for a pinned place not yet loaded).
struct EmptyVerdictView: View {
  let look: WidgetLook
  var placeName: String? = nil

  var body: some View {
    let palette = look.palette
    VStack(alignment: .leading, spacing: 0) {
      Image(systemName: "bicycle")
        .font(.system(size: 26, weight: .semibold))
        .foregroundStyle(palette.ink)
        .padding(.horizontal, cardInset + 4)
        .padding(.top, 14)
      Spacer(minLength: 4)
      VStack(alignment: .leading, spacing: 2) {
        Text(placeName ?? "Wheely Weather")
          .font(WidgetType.poster(18))
          .textCase(.uppercase)
          .lineLimit(1)
          .minimumScaleFactor(0.7)
        Text(
          placeName == nil
            ? "Open the app to load today’s ride verdict."
            : "Open the app to load this forecast."
        )
        .font(WidgetType.body(12))
        .lineLimit(2)
      }
      .foregroundStyle(palette.ink)
      .cardPadding()
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(CardSurface(fill: palette.paper, look: look))
      .padding([.horizontal, .bottom], cardInset)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

// ─── Lock Screen Layouts ─────────────────────────────────────────────────────

struct RectangularVerdictView: View {
  let display: VerdictDisplay

  var body: some View {
    // The largest headline that shows every word. One too long for a line takes
    // two, and the longest get the temperature's space as well, before any
    // shrinks. Only the height is tested: a headline that wraps to a third line
    // is too tall, so there's no line limit until the last resort.
    ViewThatFits(in: .vertical) {
      layout(size: 17)
      layout(size: 16)
      layout(size: 15)
      layout(size: 15, temperatureBelow: true)
      layout(size: 14, temperatureBelow: true)
      layout(size: 13, temperatureBelow: true)
      layout(size: 13, temperatureBelow: true, lines: 2)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
  }

  private func layout(size: CGFloat, temperatureBelow: Bool = false, lines: Int? = nil) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .firstTextBaseline, spacing: 4) {
        Image(systemName: display.isStale ? "arrow.clockwise" : display.statusSymbol)
          .font(.system(size: 13, weight: .bold))
          .accessibilityHidden(true)
        Text(display.headline)
          .font(WidgetType.poster(size))
          .textCase(.uppercase)
          .lineLimit(lines)
          .minimumScaleFactor(lines == nil ? 1 : 0.7)
        if !temperatureBelow {
          Spacer(minLength: 0)
          Text(display.temperature)
            .font(WidgetType.posterLight(17))
            .fixedSize()
        }
      }
      .opacity(display.isStale ? 0.65 : 1)
      .widgetAccentable()
      Text(display.isStale ? "Tap to refresh forecast" : display.detail)
        .font(.caption)
        .foregroundStyle(display.isStale ? .secondary : .primary)
        .lineLimit(1)
      HStack(spacing: 4) {
        PlaceLineView(display: display, plain: true)
          .foregroundStyle(.secondary)
        if temperatureBelow {
          Spacer(minLength: 0)
          Text(display.temperature)
            .fontWeight(.semibold)
            .fixedSize()
        }
      }
      .font(.caption2)
      .lineLimit(1)
    }
  }
}

struct CircularVerdictView: View {
  let display: VerdictDisplay

  var body: some View {
    ZStack {
      AccessoryWidgetBackground()
      VStack(spacing: 0) {
        Image(systemName: display.isStale ? "arrow.clockwise" : display.statusSymbol)
          .font(.caption.weight(.bold))
          .widgetAccentable()
        Text(display.temperature)
          .font(WidgetType.posterLight(20))
          .padding(.vertical, -4)
          .minimumScaleFactor(0.7)
        Image(systemName: display.weatherSymbol)
          .font(.caption2)
      }
      .opacity(display.isStale ? 0.65 : 1)
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(spokenLabel)
  }

  private var spokenLabel: String {
    if display.isStale {
      return "\(display.placeName), \(display.temperature), forecast stale, tap to refresh"
    }
    return "\(display.placeName), \(display.headline), \(display.temperature)"
  }
}
