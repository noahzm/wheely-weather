import SwiftUI
import WidgetKit

// ─── Sky Headers ─────────────────────────────────────────────────────────────

/// The city gets the full width above the rider on small widgets.
struct StackedSkyHeader: View {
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
struct MediumSkyHeader: View {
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
struct TwoLinePlaceKey: PreferenceKey {
  static let defaultValue = false
  static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}

/// The place name beside the cat, where there's little width. Drops the state, then
/// a little size, then goes onto two lines before it would be cut off.
struct ScenePlaceView: View {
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

