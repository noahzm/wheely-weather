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

// ─── Sky Headers ─────────────────────────────────────────────────────────────

/// The city gets the full width above the rider on small widgets.
private struct StackedSkyHeader: View {
  let display: VerdictDisplay
  let look: WidgetLook
  var large = false

  var body: some View {
    let onSky = look.onSky(display)
    let primary = look.skyInk(display)
    let secondary = onSky ? primary : look.palette.mutedInk
    HStack(alignment: .top, spacing: 4) {
      VStack(alignment: .leading, spacing: 0) {
        Group {
          if onSky {
            ScenePlaceView(display: display, size: large ? 12 : 10.5)
          } else {
            PlaceLineView(
              display: display, size: large ? 12 : 10.5,
              showTimestampInline: large || !display.isStale
            )
            .minimumScaleFactor(0.72)
          }
        }
        .foregroundStyle(secondary)
        .lineLimit(1)
        Text(display.temperature)
          .font(WidgetType.posterLight(large ? 40 : 34))
          .foregroundStyle(primary.opacity(display.isStale ? 0.45 : 1))
          .padding(.vertical, -6)
          .lineLimit(1)
          .minimumScaleFactor(0.65)
      }
      .padding(.trailing, onSky && large ? 196 : 0)
      if !onSky {
        Spacer(minLength: 4)
        VStack(alignment: .trailing, spacing: 2) {
          PlainBackdropGlyph(display: display, look: look)
          if display.isStale && !large {
            Text(display.updatedAt, style: .time)
              .labelText(8)
              .foregroundStyle(look.fullColor ? look.palette.mutedInk : .secondary)
              .lineLimit(1)
          }
        }
        .padding(.top, 2)
      }
    }
  }
}

/// The medium widget's header without the scene: one compact row (`64° SAN
/// FRANCISCO`), with any staleness cue tucked on the right.
private struct MediumSkyHeader: View {
  let display: VerdictDisplay
  let look: WidgetLook

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 7) {
      Text(display.temperature)
        .font(WidgetType.posterLight(28))
        .foregroundStyle(look.palette.ink.opacity(display.isStale ? 0.45 : 1))
        .padding(.vertical, -5)
      PlaceLineView(display: display, size: 11, showTimestampInline: false)
        .foregroundStyle(look.palette.mutedInk)
        .lineLimit(1)
        .minimumScaleFactor(0.78)
      Spacer(minLength: 6)
      if display.isStale || display.isOldForecast {
        TimestampBadge(date: display.updatedAt, stale: display.isStale, look: look)
      } else {
        PlainBackdropGlyph(display: display, look: look)
      }
    }
  }
}

/// Subtle weather or refresh symbol in the upper right when there is no painted
/// sky, so the plain page doesn't feel empty.
private struct PlainBackdropGlyph: View {
  let display: VerdictDisplay
  let look: WidgetLook

  var body: some View {
    let symbol = display.isStale ? "arrow.clockwise" : display.weatherSymbol
    Image(systemName: symbol)
      .font(.system(size: display.isStale ? 15 : 20, weight: .semibold))
      .foregroundStyle(look.fullColor ? look.palette.mutedInk.opacity(0.65) : .secondary)
      .accessibilityHidden(true)
  }
}

/// Compact timestamp for old or stale forecasts, avoiding verbose SwiftUI `.relative` strings.
private struct TimestampBadge: View {
  let date: Date
  let stale: Bool
  let look: WidgetLook

  var body: some View {
    HStack(spacing: 3) {
      if stale {
        Image(systemName: "arrow.clockwise")
          .font(.system(size: 8, weight: .bold))
      }
      Text(stale ? "Updated \(date, style: .time)" : "As of \(date, style: .time)")
        .labelText(9)
    }
    .foregroundStyle(look.fullColor ? look.palette.mutedInk : .secondary)
    .lineLimit(1)
  }
}

/// Whether the place takes two lines, so the scene can make room below them.
private struct TwoLinePlaceKey: PreferenceKey {
  static let defaultValue = false
  static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}

/// The place name beside the cat, where there's little width. Drops the state, then
/// a little size, then goes onto two lines before it would be cut off.
private struct ScenePlaceView: View {
  let display: VerdictDisplay
  let size: CGFloat

  private var city: String {
    display.placeName.split(separator: ",").first.map(String.init) ?? display.placeName
  }

  var body: some View {
    Group {
      if display.isOldForecast {
        VStack(alignment: .leading, spacing: 0) {
          ViewThatFits(in: .horizontal) {
            line(display.placeName, size)
            line(city, size)
            // The name matters more than the arrow, which VoiceOver still reads.
            Text(city).labelText(size)
          }
          Text("As of \(display.updatedAt, style: .time)").labelText(size - 1.5)
        }
        .preference(key: TwoLinePlaceKey.self, value: true)
      } else {
        ViewThatFits(in: .horizontal) {
          line(display.placeName, size)
          line(city, size)
          line(city, size - 1.5)
          if let (first, second) = twoLines {
            VStack(alignment: .leading, spacing: 0) {
              Text(first).labelText(size - 1)
              line(second, size - 1)
            }
            .preference(key: TwoLinePlaceKey.self, value: true)
          } else {
            line(city, size - 1.5)
          }
        }
      }
    }
    .lineLimit(1)
    .minimumScaleFactor(0.65)
    // Beside the temperature, a second line goes above its baseline, not below.
    .alignmentGuide(.firstTextBaseline) { $0[.lastTextBaseline] }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(spokenLabel)
  }

  private func line(_ name: String, _ size: CGFloat) -> some View {
    HStack(spacing: 3) {
      Text(name).labelText(size)
      if display.isCurrentLocation {
        Image(systemName: "location.fill").font(.system(size: 9, weight: .bold))
      }
    }
  }

  /// The city split at the space or hyphen that leaves the shortest lines, so a
  /// word never breaks in the middle.
  private var twoLines: (String, String)? {
    let breaks = city.indices.filter { city[$0] == " " || city[$0] == "-" }
    let splits = breaks.map { index in
      (
        String(city[...index]).trimmingCharacters(in: .whitespaces),
        String(city[city.index(after: index)...])
      )
    }
    return splits.min { max($0.0.count, $0.1.count) < max($1.0.count, $1.1.count) }
  }

  private var spokenLabel: String {
    var parts = [display.placeName]
    if display.isCurrentLocation { parts.append("current location") }
    if display.isOldForecast {
      parts.append("as of " + display.updatedAt.formatted(date: .omitted, time: .shortened))
    }
    return parts.joined(separator: ", ")
  }
}

/// Always keeps the city name visible, appending a compact timestamp when old
/// or stale instead of erasing which place the widget is showing.
struct PlaceLineView: View {
  let display: VerdictDisplay
  var size: CGFloat = 10
  /// Plain text in the surrounding font, for the Lock Screen.
  var plain = false
  /// Without the scene, Medium shows its timestamp in the trailing slot; the rest keep it inline.
  var showTimestampInline = true

  var body: some View {
    HStack(spacing: 3) {
      if showTimestampInline && (display.isStale || display.isOldForecast) {
        styled(Text(display.placeName))
        if display.isCurrentLocation {
          locationArrow
        }
        // On the Lock Screen a crowded line shortens the place name, not the time.
        // The small tinted widget is too narrow for that: the name would vanish.
        styled(Text("· \(display.updatedAt, style: .time)"))
          .layoutPriority(plain ? 1 : 0)
      } else {
        styled(Text(display.placeName))
        if display.isCurrentLocation {
          locationArrow
        }
      }
    }
  }

  private var locationArrow: some View {
    Image(systemName: "location.fill")
      .font(plain ? nil : .system(size: 9, weight: .bold))
      .imageScale(plain ? .small : .medium)
      .accessibilityLabel("Current location")
  }

  @ViewBuilder
  private func styled(_ text: Text) -> some View {
    if plain { text } else { text.labelText(size) }
  }
}

// ─── Verdict Cards & Stickers ────────────────────────────────────────────────

/// The signature 5-star rating pill from the home screen's verdict card:
/// the rating color with an ink outline.
private struct StarSticker: View {
  let rating: Double
  let look: WidgetLook
  var fill: Color? = nil
  var compact = false

  var body: some View {
    let palette = look.palette
    let useSolid = look.fullColor && fill != nil
    let iconSize: CGFloat = compact ? 9 : 9.5
    let filledInk: Color = useSolid ? RideColor.ink : (look.fullColor ? palette.ink : .primary)
    let emptyInk: Color =
      useSolid ? RideColor.ink.opacity(0.38) : (look.fullColor ? palette.ink.opacity(0.35) : .secondary)
    HStack(spacing: compact ? 1 : 1.5) {
      ForEach(0..<5, id: \.self) { index in
        let threshold = Double(index) + 1
        let isEmpty = rating < threshold - 0.5
        let symbol: String =
          if rating >= threshold {
            "star.fill"
          } else if rating >= threshold - 0.5 {
            "star.leadinghalf.filled"
          } else {
            "star"
          }
        Image(systemName: symbol)
          .font(.system(size: iconSize, weight: .bold))
          .foregroundStyle(isEmpty ? emptyInk : filledInk)
      }
    }
    .padding(.horizontal, compact ? 6 : 7)
    .padding(.vertical, compact ? 2.5 : 3)
    .background {
      Capsule()
        .fill(look.fullColor ? (fill ?? palette.paper) : .white.opacity(0.18))
        .overlay(Capsule().strokeBorder(
          look.fullColor ? palette.border : .white.opacity(0.32), lineWidth: 1))
    }
    .accessibilityHidden(true)
  }
}

/// Full-saturation vertical status beacon paired with outlined paper cards.
private struct VerdictBeacon: View {
  let color: Color
  var width: CGFloat = 4

  var body: some View {
    Capsule()
      .fill(color)
      .frame(width: width)
      .accessibilityHidden(true)
  }
}

/// The verdict: a outlined paper card with a vivid leading status beacon
/// bar and matching colored star pill.
private struct VerdictCard: View {
  let display: VerdictDisplay
  let look: WidgetLook
  var compact = false
  var narrow = false

  var body: some View {
    HStack(alignment: .center, spacing: compact ? 7 : 9) {
      if look.fullColor, let fill = display.fill {
        VerdictBeacon(color: fill, width: compact ? 4 : 4.5)
      }
      VerdictText(display: display, look: look, compact: compact, narrow: narrow)
    }
    // Pin the beacon capsule to the text stack's height so it never stretches the card.
    .fixedSize(horizontal: false, vertical: true)
    .cardPadding(compact: compact || narrow)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(CardSurface(fill: look.palette.paper, look: look))
    .overlay(alignment: compact || narrow ? .topLeading : .topTrailing) {
      if let stars = display.stars, stars > 0, !display.isStale {
        StarSticker(rating: stars, look: look, fill: display.fill, compact: compact)
          .offset(x: compact || narrow ? 9 : -10, y: -8)
      }
    }
    .accessibilityElement(children: .combine)
  }
}

/// The medium/large widget's verdict: a unified outlined paper card with a
/// vivid leading status beacon above a lower stub holding the next hours.
private struct TicketCard: View {
  let display: VerdictDisplay
  let look: WidgetLook
  var roomy = false

  var body: some View {
    let palette = look.palette
    let dark = look.scheme == .dark
    let shape = RoundedRectangle(cornerRadius: 10, style: .continuous)
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .center, spacing: 9) {
        if look.fullColor, let fill = display.fill {
          VerdictBeacon(color: fill, width: 4.5)
        }
        VerdictText(
          display: display,
          look: look,
          oneLine: !roomy,
          inlineStars: !roomy && !display.isStale
        )
      }
      .fixedSize(horizontal: false, vertical: true)
      .padding(.horizontal, 11)
      .padding(.top, roomy ? 9 : 7)
      .padding(.bottom, roomy ? 9 : 7)
      .frame(maxWidth: .infinity, alignment: .leading)
      .accessibilityElement(children: .combine)
      Rectangle()
        .fill(
          look.fullColor
            ? palette.ink.opacity(dark ? 0.16 : 0.1)
            : .white.opacity(0.28)
        )
        .frame(height: 0.75)
      HourStrip(hours: display.hours, timeZone: display.timeZone, look: look)
        .padding(.horizontal, 11)
        .padding(.top, roomy ? 7 : 5)
        .padding(.bottom, roomy ? 10 : 7)
        .background {
          if look.fullColor {
            Rectangle().fill(palette.ink.opacity(dark ? 0.08 : 0.03))
          }
        }
    }
    .clipShape(shape)
    .background(CardSurface(fill: palette.paper, look: look))
    .overlay(alignment: .topTrailing) {
      // On the tall Large card the star pill straddles the top edge just
      // like the home screen; Medium keeps it inline so the road stays clear.
      if roomy, let stars = display.stars, stars > 0, !display.isStale {
        StarSticker(rating: stars, look: look, fill: display.fill, compact: false)
          .offset(x: -12, y: -8)
      }
    }
  }
}

/// The headline and the reason beneath it, in crisp palette ink over paper.
private struct VerdictText: View {
  let display: VerdictDisplay
  let look: WidgetLook
  /// One line each, for the medium widget's wide card.
  var oneLine = false
  /// Slightly tighter headline type for the narrow small widget.
  var compact = false
  /// The medium widget's card beside the cat.
  var narrow = false
  /// Places the star sticker on the headline row (Medium), leaving full width for detail below.
  var inlineStars = false

  var body: some View {
    let palette = look.palette
    let detailInk = display.isStale ? palette.mutedInk : palette.ink.opacity(0.84)
    let reason: String =
      if display.isStale {
        "Tap to refresh forecast"
      } else {
        // Only the first sentence of "Thunderstorms expected. Stay off the road." fits.
        compact || narrow
          ? display.shortDetail.components(separatedBy: ". ")[0] : display.detail
      }
    let reasonText = Text(reason)
      .font(WidgetType.body(compact ? 12 : 12.5))
      .lineLimit(oneLine || compact || narrow ? 1 : 2)
      .minimumScaleFactor(narrow ? 0.75 : 0.85)
      .foregroundStyle(look.fullColor ? detailInk : .secondary)
    if compact || narrow {
      // The headline as large as it goes on one line, over the reason. One too long
      // for that takes both lines on the small card, where the scene says why, and
      // shrinks on the medium one, which has no height for a third line.
      let size: CGFloat = look.fullColor ? 19 : 15.5
      let sizes = narrow ? [size, size - 2, size - 4] : [size, size - 2.5]
      ViewThatFits(in: .horizontal) {
        ForEach(sizes, id: \.self) { size in
          VStack(alignment: .leading, spacing: 2) {
            headline(size: size, lines: 1)
            // Asks for no width of its own, so only the headline decides the fit.
            reasonText.frame(minWidth: 0, idealWidth: 0, maxWidth: .infinity, alignment: .leading)
          }
        }
        VStack(alignment: .leading, spacing: 2) {
          headline(size: size - (narrow ? 4 : 1), lines: narrow || display.isStale ? 1 : 2)
          if narrow || display.isStale { reasonText }
        }
      }
    } else {
      VStack(alignment: .leading, spacing: 2) {
        HStack(alignment: .center, spacing: 4) {
          headline(size: headlineSize, lines: 1)
          if inlineStars, let stars = display.stars, stars > 0 {
            Spacer(minLength: 6)
            StarSticker(rating: stars, look: look, fill: display.fill)
          }
        }
        reasonText
      }
    }
  }

  private func headline(size: CGFloat, lines: Int) -> some View {
    let ink = display.isStale ? look.palette.mutedInk : look.palette.ink
    return HStack(alignment: .firstTextBaseline, spacing: 4) {
      // Without the color, a symbol says which way the playful headline
      // leans ("Flip a coin" alone doesn't).
      if !look.fullColor {
        Image(systemName: display.isStale ? "arrow.clockwise" : display.statusSymbol)
          .font(.system(size: compact ? 12 : 14, weight: .bold))
          .accessibilityHidden(true)
      }
      Text(display.headline)
        .font(WidgetType.poster(size))
        .posterLeading(size)
        .lineLimit(lines)
        .minimumScaleFactor(0.72)
        .allowsTightening(true)
    }
    .opacity(display.isStale ? 0.65 : 1)
    .foregroundStyle(look.fullColor ? ink : .primary)
    .widgetAccentable()
    // The headline keeps its lines; the reason gives way first.
    .layoutPriority(1)
  }
}

// ─── Hour Strip ──────────────────────────────────────────────────────────────

/// The next hours as blocks in each hour's own rating color under its time,
/// outlining the recommended ride window like the week list's daylight strip.
private struct HourStrip: View {
  let hours: [VerdictDisplay.Hour]
  let timeZone: TimeZone
  let look: WidgetLook

  private var hourFormat: Date.FormatStyle {
    var format = Date.FormatStyle.dateTime.hour()
    format.timeZone = timeZone
    return format
  }

  var body: some View {
    let palette = look.palette
    let runs = splitIntoRuns(hours)
    VStack(spacing: 3) {
      HStack(spacing: 2) {
        ForEach(Array(hours.enumerated()), id: \.offset) { _, hour in
          // A string, since `Text(_:format:)` swaps in the phone's time zone.
          Text(hour.at.formatted(hourFormat))
            .labelText(10)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .foregroundStyle(
              hour.inWindow
                ? (look.fullColor ? palette.ink : .primary)
                : (look.fullColor ? palette.mutedInk : .secondary)
            )
            .frame(maxWidth: .infinity)
        }
      }
      GeometryReader { proxy in
        // Each run is as wide as its hours, so the blocks stay under their times.
        let block = (proxy.size.width + 2) / CGFloat(max(hours.count, 1))
        HStack(spacing: 2) {
          ForEach(Array(runs.enumerated()), id: \.offset) { _, run in
            HStack(spacing: 2) {
              ForEach(Array(run.hours.enumerated()), id: \.offset) { _, hour in
                barCell(for: hour, palette: palette)
              }
            }
            .frame(width: block * CGFloat(run.hours.count) - 2)
            .overlay {
              if run.inWindow {
                RoundedRectangle(cornerRadius: 4, style: .continuous)
                  .strokeBorder(
                    look.fullColor ? palette.ink.opacity(0.75) : .white.opacity(0.85),
                    lineWidth: 1.5
                  )
                  .padding(-2)
              }
            }
          }
        }
      }
      .frame(height: 11)
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(spokenHours)
  }

  @ViewBuilder
  private func barCell(for hour: VerdictDisplay.Hour, palette: Palette) -> some View {
    if look.fullColor {
      RoundedRectangle(cornerRadius: 2, style: .continuous)
        .fill(RideColor.of(hour.condition) ?? palette.divider)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    } else {
      // Tinted/Clear drops hue: combine opacity and stepped height so good/fair/iffy read clearly.
      VStack(spacing: 0) {
        Spacer(minLength: 0)
        RoundedRectangle(cornerRadius: 1.5, style: .continuous)
          .fill(.white.opacity(RideColor.strength(hour.condition)))
          .frame(height: RideColor.barHeight(hour.condition))
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }

  private struct HourRun {
    let inWindow: Bool
    let hours: [VerdictDisplay.Hour]
  }

  /// Groups contiguous in-window hours so one crisp outline frames the window.
  private func splitIntoRuns(_ items: [VerdictDisplay.Hour]) -> [HourRun] {
    var result: [HourRun] = []
    for item in items {
      if let last = result.last, last.inWindow == item.inWindow {
        result[result.count - 1] = HourRun(inWindow: last.inWindow, hours: last.hours + [item])
      } else {
        result.append(HourRun(inWindow: item.inWindow, hours: [item]))
      }
    }
    return result
  }

  /// "Next hours: 11 AM good, 12 PM fair, …"
  private var spokenHours: String {
    let each = hours.map { hour in
      [
        hour.at.formatted(hourFormat),
        RideRating.word(hour.condition)?.lowercased(),
        hour.inWindow ? "recommended" : nil,
      ]
      .compactMap { $0 }
      .joined(separator: " ")
    }
    return "Next hours: " + each.joined(separator: ", ")
  }
}

// ─── Large Widget Kit Card ───────────────────────────────────────────────────

/// The app's drawn kit icon. Tinted and Clear home screens flatten its colors
/// to a blob, so they get the SF Symbol, as do items without a drawing.
private struct KitIcon: View {
  let item: VerdictDisplay.KitItem
  let look: WidgetLook

  var body: some View {
    let palette = look.palette
    Group {
      if look.fullColor, let icon = item.icon {
        Image("kit-" + icon)
          .resizable()
          .interpolation(.high)
          .frame(width: 34, height: 34)
      } else {
        Image(systemName: item.symbol)
          .font(.system(size: 20, weight: .semibold))
          .foregroundStyle(
            item.kind == "wear"
              ? (look.fullColor ? palette.ink : .primary)
              : (look.fullColor ? palette.mutedInk : .secondary)
          )
      }
    }
    .frame(width: 34, height: 34)
    .accessibilityHidden(true)
  }
}

/// Kit for the Large widget, as big drawings: what to wear, pack, and do for the
/// rated ride window.
private struct KitSummaryCard: View {
  let display: VerdictDisplay
  let look: WidgetLook

  var body: some View {
    let palette = look.palette
    VStack(alignment: .leading, spacing: 6) {
      HStack(alignment: .firstTextBaseline, spacing: 6) {
        Text(display.isStale ? "Today’s kit" : "Ride kit")
          .labelText(11)
          .foregroundStyle(look.fullColor ? palette.ink : .primary)
        Spacer(minLength: 4)
        if let span = display.windowSpan, !display.isStale {
          Text(span)
            .labelText(10.5)
            .foregroundStyle(look.fullColor ? palette.mutedInk : .secondary)
            .lineLimit(1)
        }
      }
      if display.isStale || display.kit.isEmpty {
        Text("Open Wheely Weather for your full kit guide.")
          .font(WidgetType.body(12))
          .foregroundStyle(look.fullColor ? palette.mutedInk : .secondary)
          .padding(.vertical, 4)
      } else {
        HStack(alignment: .top, spacing: 4) {
          ForEach(Array(display.kit.prefix(5).enumerated()), id: \.offset) { _, item in
            VStack(spacing: 2) {
              KitIcon(item: item, look: look)
              Text(name(of: item))
                .font(.system(size: 11, weight: .medium))
                .foregroundStyle(look.fullColor ? palette.ink : .primary)
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .minimumScaleFactor(0.8)
                // Without this the scene takes the second line's height.
                .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel([name(of: item), item.note].compactMap { $0 }.joined(separator: ", "))
          }
        }
      }
    }
    .padding(.horizontal, 10)
    .padding(.top, 9)
    .padding(.bottom, 9)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(CardSurface(fill: palette.paper, look: look))
  }

  /// "Pack rain jacket" for what goes in a pocket rather than on the rider.
  private func name(of item: VerdictDisplay.KitItem) -> String {
    guard item.kind == "pack" else { return item.label }
    return "Pack " + item.label.prefix(1).lowercased() + item.label.dropFirst()
  }
}

// ─── Card Surface ────────────────────────────────────────────────────────────

/// Printed paper and an offset ink shadow, with a neutral tinted fallback.
private struct CardSurface: View {
  let fill: Color
  let look: WidgetLook

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: 10, style: .continuous)
    if look.fullColor {
      shape.fill(fill)
        .overlay(shape.strokeBorder(look.palette.border, lineWidth: 1.5))
        .background(shape.fill(look.palette.shadow).offset(x: 1, y: 2))
    } else {
      shape.fill(.white.opacity(0.14))
        .overlay(shape.strokeBorder(.white.opacity(0.24), lineWidth: 1))
    }
  }
}

private let headlineSize: CGFloat = 21

extension View {
  fileprivate func cardPadding(compact: Bool = false) -> some View {
    padding(.horizontal, 11)
      .padding(.top, compact ? 9 : 7)
      .padding(.bottom, compact ? 9 : 10)
  }
}

extension View {
  @ViewBuilder
  fileprivate func posterLeading(_ size: CGFloat) -> some View {
    if #available(iOS 26.0, macOS 26.0, *) {
      lineHeight(.exact(points: (size * 1.14).rounded()))
    } else {
      self
    }
  }
}
