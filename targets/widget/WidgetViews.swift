import SwiftUI
import WidgetKit

// The home screen and Lock Screen widget layouts: the home screen's top in
// miniature. The place and temperature sit on the painted sky, and the verdict
// sits on clear Liquid Glass with a vivid status beacon bar, matching colored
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
  /// The painted sky; nil for the plain page (waiting or stale), as at home.
  let sky: SceneSky?
  /// Human-readable ride window ("2 PM–5 PM") for the large widget's kit header.
  let windowSpan: String?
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

  /// The look over `sky`, the widget's backdrop (nil for the plain page). The
  /// painted sky is daylight in both color schemes, so the card on it keeps
  /// light mode's paper, black outline and black shadow; dark mode's grays
  /// looked muddy against it. The plain page follows the system scheme.
  func over(_ sky: SceneSky?) -> WidgetLook {
    let skyShows = sky != nil && fullColor && showsBackground
    return WidgetLook(
      fullColor: fullColor, showsBackground: showsBackground, scheme: skyShows ? .light : scheme)
  }
}

// ─── Layouts ─────────────────────────────────────────────────────────────────

/// The gap between a card and the widget's edges; the card's corners stay
/// concentric with the widget's.
private let cardInset: CGFloat = 10

struct SmallVerdictView: View {
  let display: VerdictDisplay
  let look: WidgetLook

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      SmallSkyHeader(display: display, look: look)
        .padding(.horizontal, cardInset + 4)
        .padding(.top, 9)
        // Full size however much the card holds; the card's reason gives way.
        .fixedSize(horizontal: false, vertical: true)
      Spacer(minLength: 4)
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
    VStack(alignment: .leading, spacing: 0) {
      MediumSkyHeader(display: display, look: look)
        .padding(.horizontal, cardInset + 4)
        .padding(.top, 9)
        .fixedSize(horizontal: false, vertical: true)
      Spacer(minLength: 4)
      Group {
        // Past the last verdict there are no hours left to show.
        if display.hours.isEmpty || display.isStale {
          VerdictCard(display: display, look: look, compact: false)
        } else {
          TicketCard(display: display, look: look)
        }
      }
      .padding([.horizontal, .bottom], cardInset)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

struct LargeVerdictView: View {
  let display: VerdictDisplay
  let look: WidgetLook

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      LargeSkyHeader(display: display, look: look)
        .padding(.horizontal, cardInset + 4)
        .padding(.top, 12)
        .fixedSize(horizontal: false, vertical: true)
      Spacer(minLength: 8)
      VStack(alignment: .leading, spacing: 10) {
        if display.hours.isEmpty || display.isStale {
          VerdictCard(display: display, look: look, compact: false)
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
    let onSky = look.fullColor && look.showsBackground
    VStack(alignment: .leading, spacing: 0) {
      Image(systemName: "bicycle")
        .font(.system(size: 26, weight: .semibold))
        .foregroundStyle(onSky ? SceneInk.ink : palette.ink)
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
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .firstTextBaseline, spacing: 4) {
        Image(systemName: display.isStale ? "arrow.clockwise" : display.statusSymbol)
          .font(.system(size: 13, weight: .bold))
          .accessibilityHidden(true)
        Text(display.headline)
          .font(WidgetType.poster(17))
          .textCase(.uppercase)
          .lineLimit(1)
          .minimumScaleFactor(0.7)
        Spacer(minLength: 4)
        Text(display.temperature)
          .font(WidgetType.posterLight(17))
      }
      .opacity(display.isStale ? 0.65 : 1)
      .widgetAccentable()
      Text(display.isStale ? "Tap to refresh forecast" : display.detail)
        .font(.caption)
        .foregroundStyle(display.isStale ? .secondary : .primary)
        .lineLimit(1)
      PlaceLineView(display: display, plain: true)
        .font(.caption2)
        .foregroundStyle(.secondary)
        .lineLimit(1)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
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
          // Oswald's tall ascender/descender box otherwise crowds the circle edge.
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

/// Small widget header: big temperature over the place name, with trailing
/// clearance so long city names never collide with the sun orb.
private struct SmallSkyHeader: View {
  let display: VerdictDisplay
  let look: WidgetLook

  var body: some View {
    let onSky = look.onSky(display)
    let primary = onSky ? SceneInk.primary(for: display.sky) : look.palette.ink
    let secondary = onSky ? SceneInk.secondary(for: display.sky) : look.palette.mutedInk
    HStack(alignment: .top, spacing: 4) {
      VStack(alignment: .leading, spacing: 0) {
        Text(display.temperature)
          .font(WidgetType.posterLight(34))
          .foregroundStyle(primary.opacity(display.isStale ? 0.45 : 1))
          // Oswald's line box runs tall; this keeps the place tucked under it.
          .padding(.vertical, -6)
        PlaceLineView(display: display, showTimestampInline: !display.isStale)
          .foregroundStyle(secondary)
          .lineLimit(1)
          .minimumScaleFactor(0.72)
      }
      // Keep the city line clear of the sun/storm art on painted skies.
      .padding(.trailing, onSky ? 34 : 0)
      if !onSky {
        Spacer(minLength: 4)
        VStack(alignment: .trailing, spacing: 2) {
          PlainBackdropGlyph(display: display, look: look)
          if display.isStale {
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

/// Medium widget header: single-baseline compact row (`64° SAN FRANCISCO`) so
/// the rolling hills and road remain visible above the ticket card, with any
/// staleness/wait cue tucked cleanly on the right.
private struct MediumSkyHeader: View {
  let display: VerdictDisplay
  let look: WidgetLook

  var body: some View {
    let onSky = look.onSky(display)
    let primary = onSky ? SceneInk.primary(for: display.sky) : look.palette.ink
    let secondary = onSky ? SceneInk.secondary(for: display.sky) : look.palette.mutedInk
    HStack(alignment: .firstTextBaseline, spacing: 7) {
      Text(display.temperature)
        .font(WidgetType.posterLight(28))
        .foregroundStyle(primary.opacity(display.isStale ? 0.45 : 1))
        .padding(.vertical, -5)
      PlaceLineView(display: display, showTimestampInline: false)
        .foregroundStyle(secondary)
        .lineLimit(1)
        .minimumScaleFactor(0.78)
      Spacer(minLength: 6)
      if display.isStale || display.isOldForecast {
        TimestampBadge(
          date: display.updatedAt,
          stale: display.isStale,
          onSky: onSky,
          sky: display.sky,
          look: look
        )
        .padding(.trailing, onSky ? 42 : 0)
      } else if !onSky {
        PlainBackdropGlyph(display: display, look: look)
      }
    }
  }
}

/// Large widget header: generous poster temperature + city over the tall sky.
private struct LargeSkyHeader: View {
  let display: VerdictDisplay
  let look: WidgetLook

  var body: some View {
    let onSky = look.onSky(display)
    let primary = onSky ? SceneInk.primary(for: display.sky) : look.palette.ink
    let secondary = onSky ? SceneInk.secondary(for: display.sky) : look.palette.mutedInk
    HStack(alignment: .top, spacing: 8) {
      VStack(alignment: .leading, spacing: 1) {
        Text(display.temperature)
          .font(WidgetType.posterLight(40))
          .foregroundStyle(primary.opacity(display.isStale ? 0.45 : 1))
          .padding(.vertical, -7)
        PlaceLineView(display: display, showTimestampInline: true)
          .foregroundStyle(secondary)
          .lineLimit(1)
          .minimumScaleFactor(0.75)
      }
      Spacer(minLength: 8)
      if !onSky {
        PlainBackdropGlyph(display: display, look: look)
          .padding(.top, 4)
      }
    }
  }
}

/// Subtle weather or refresh symbol in the upper right when there is no painted
/// sky (`wait` or `stale`), so the plain page doesn't feel empty.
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
  let onSky: Bool
  let sky: SceneSky?
  let look: WidgetLook

  var body: some View {
    let ink = onSky ? SceneInk.secondary(for: sky) : look.palette.mutedInk
    HStack(spacing: 3) {
      if stale {
        Image(systemName: "arrow.clockwise")
          .font(.system(size: 8, weight: .bold))
      }
      Text(stale ? "Updated \(date, style: .time)" : "As of \(date, style: .time)")
        .labelText(9)
    }
    .foregroundStyle(look.fullColor ? ink : .secondary)
    .lineLimit(1)
  }
}

/// Always keeps the city name visible, appending a compact timestamp when old
/// or stale instead of erasing which place the widget is showing.
struct PlaceLineView: View {
  let display: VerdictDisplay
  /// Plain text in the surrounding font, for the Lock Screen.
  var plain = false
  /// Medium shows its timestamp in the trailing slot; Small/Large/Lock Screen keep it inline.
  var showTimestampInline = true

  var body: some View {
    HStack(spacing: 3) {
      if showTimestampInline && (display.isStale || display.isOldForecast) {
        styled(Text(display.placeName))
        if display.isCurrentLocation {
          locationArrow
        }
        styled(Text("· \(display.updatedAt, style: .time)"))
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
    if plain { text } else { text.labelText(10) }
  }
}

// ─── Verdict Cards & Stickers ────────────────────────────────────────────────

/// The signature 5-star rating pill from the home screen's verdict card:
/// full-saturation rating color with a specular glass rim so the status pops
/// vividly over clear Liquid Glass cards.
private struct StarSticker: View {
  let rating: Double
  let look: WidgetLook
  var fill: Color? = nil
  var compact = false

  var body: some View {
    let palette = look.palette
    let useSolid = look.fullColor && fill != nil
    let iconSize: CGFloat = compact ? 7.5 : 8.5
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
      StarPillBackdrop(
        fill: fill,
        paper: palette.paper,
        fullColor: look.fullColor,
        dark: look.scheme == .dark
      )
    }
    .accessibilityHidden(true)
  }
}

private struct StarPillBackdrop: View {
  let fill: Color?
  let paper: Color
  let fullColor: Bool
  let dark: Bool

  var body: some View {
    if !fullColor {
      Capsule()
        .fill(.white.opacity(0.18))
        .overlay(Capsule().strokeBorder(.white.opacity(0.32), lineWidth: 0.75))
    } else if let fill {
      ZStack {
        Capsule()
          .fill(Color.black.opacity(dark ? 0.34 : 0.16))
          .blur(radius: 3)
          .offset(y: 1.5)
        Capsule().fill(fill)
        Capsule().strokeBorder(
          LinearGradient(
            colors: [.white.opacity(0.58), .white.opacity(0.12)],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
          ),
          lineWidth: 0.75
        )
      }
    } else {
      #if os(iOS)
        if #available(iOS 26.0, *) {
          Color.clear.glassEffect(.regular, in: Capsule())
        } else {
          fallbackGlassPill
        }
      #else
        fallbackGlassPill
      #endif
    }
  }

  private var fallbackGlassPill: some View {
    ZStack {
      Capsule()
        .fill(Color.black.opacity(dark ? 0.3 : 0.14))
        .blur(radius: 3)
        .offset(y: 1.5)
      Capsule().fill(.ultraThinMaterial)
      Capsule().fill(paper.opacity(dark ? 0.44 : 0.58))
      Capsule().strokeBorder(
        LinearGradient(
          colors: [.white.opacity(dark ? 0.4 : 0.9), .white.opacity(0.22)],
          startPoint: .topLeading,
          endPoint: .bottomTrailing
        ),
        lineWidth: 0.75
      )
    }
  }
}

/// Full-saturation vertical status beacon paired with clear Liquid Glass cards.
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

/// The verdict: a clear Liquid Glass card with a vivid leading status beacon
/// bar and matching colored star pill.
private struct VerdictCard: View {
  let display: VerdictDisplay
  let look: WidgetLook
  var compact = false

  var body: some View {
    HStack(alignment: .center, spacing: compact ? 8 : 9) {
      if look.fullColor, let fill = display.fill {
        VerdictBeacon(color: fill, width: compact ? 4 : 4.5)
      }
      VerdictText(display: display, look: look, compact: compact)
    }
    // Pin the beacon capsule to the text stack's height so it never stretches the card.
    .fixedSize(horizontal: false, vertical: true)
    .cardPadding(compact: compact)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(CardSurface(fill: look.palette.paper, look: look))
    .overlay(alignment: .topTrailing) {
      if let stars = display.stars, stars > 0, !display.isStale {
        StarSticker(rating: stars, look: look, fill: display.fill, compact: compact)
          .offset(x: -10, y: -9)
      }
    }
    .accessibilityElement(children: .combine)
  }
}

/// The medium/large widget's verdict: a unified clear Liquid Glass card with a
/// vivid leading status beacon above a lower stub holding the next hours.
private struct TicketCard: View {
  let display: VerdictDisplay
  let look: WidgetLook
  var roomy = false

  var body: some View {
    let palette = look.palette
    let dark = look.scheme == .dark
    let shape = ContainerRelativeShape()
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
      HourStrip(hours: display.hours, look: look)
        .padding(.horizontal, 11)
        .padding(.top, roomy ? 7 : 5)
        .padding(.bottom, roomy ? 10 : 7)
        .background {
          if look.fullColor {
            Rectangle().fill(palette.ink.opacity(dark ? 0.08 : 0.03))
          }
        }
    }
    .background {
      TicketGlassBackdrop(shape: shape, paper: palette.paper, fullColor: look.fullColor, dark: dark)
    }
    .clipShape(shape)
    .fallbackGlassChrome(shape: shape, fullColor: look.fullColor, dark: dark)
    .overlay(alignment: .topTrailing) {
      // On the tall Large card the star pill straddles the top edge just
      // like the home screen; Medium keeps it inline so the road stays clear.
      if roomy, let stars = display.stars, stars > 0, !display.isStale {
        StarSticker(rating: stars, look: look, fill: display.fill, compact: false)
          .offset(x: -12, y: -9)
      }
    }
  }
}

/// The headline and the reason beneath it, in crisp palette ink over clear glass.
private struct VerdictText: View {
  let display: VerdictDisplay
  let look: WidgetLook
  /// One line each, for the medium widget's wide card.
  var oneLine = false
  /// Slightly tighter headline type for the narrow small widget.
  var compact = false
  /// Places the star sticker on the headline row (Medium), leaving full width for detail below.
  var inlineStars = false

  var body: some View {
    let palette = look.palette
    let ink = display.isStale ? palette.mutedInk : palette.ink
    let detailInk = display.isStale ? palette.mutedInk : palette.ink.opacity(0.84)
    let size: CGFloat = compact ? 19 : headlineSize
    let reasonText: String =
      if display.isStale {
        "Tap to refresh forecast"
      } else {
        compact ? display.shortDetail : display.detail
      }
    VStack(alignment: .leading, spacing: 2) {
      HStack(alignment: .center, spacing: 4) {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
          // Without the color, a symbol says which way the playful headline
          // leans ("Your call" alone doesn't).
          if !look.fullColor {
            Image(systemName: display.isStale ? "arrow.clockwise" : display.statusSymbol)
              .font(.system(size: compact ? 13 : 14, weight: .bold))
              .accessibilityHidden(true)
          }
          Text(display.headline)
            .font(WidgetType.poster(size))
            .textCase(.uppercase)
            .posterLeading(size)
            .lineLimit(oneLine ? 1 : 2)
            .minimumScaleFactor(0.72)
            .allowsTightening(true)
        }
        .opacity(display.isStale ? 0.65 : 1)
        .widgetAccentable()
        // The headline keeps its lines; the reason gives way first.
        .layoutPriority(1)
        if inlineStars, let stars = display.stars, stars > 0 {
          Spacer(minLength: 6)
          StarSticker(rating: stars, look: look, fill: display.fill, compact: false)
        }
      }
      .foregroundStyle(look.fullColor ? ink : .primary)
      Text(reasonText)
        .font(WidgetType.body(compact ? 11.5 : 12))
        .lineLimit(oneLine ? 1 : 2)
        .minimumScaleFactor(0.88)
        .foregroundStyle(look.fullColor ? detailInk : .secondary)
    }
  }
}

// ─── Hour Strip ──────────────────────────────────────────────────────────────

/// The next hours as blocks in each hour's own rating color under its time,
/// outlining the recommended ride window like the week list's daylight strip.
private struct HourStrip: View {
  let hours: [VerdictDisplay.Hour]
  let look: WidgetLook

  var body: some View {
    let palette = look.palette
    let runs = splitIntoRuns(hours)
    VStack(spacing: 3) {
      HStack(spacing: 2) {
        ForEach(Array(hours.enumerated()), id: \.offset) { _, hour in
          Text(hour.at, format: .dateTime.hour())
            .labelText(8)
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
      HStack(spacing: 2) {
        ForEach(Array(runs.enumerated()), id: \.offset) { _, run in
          HStack(spacing: 2) {
            ForEach(Array(run.hours.enumerated()), id: \.offset) { _, hour in
              barCell(for: hour, palette: palette)
            }
          }
          .overlay {
            if run.inWindow {
              RoundedRectangle(cornerRadius: 3.5, style: .continuous)
                .strokeBorder(
                  look.fullColor ? palette.ink.opacity(0.75) : .white.opacity(0.85),
                  lineWidth: 1.5
                )
                .padding(-2)
            }
          }
        }
      }
      .frame(height: 8)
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
        hour.at.formatted(.dateTime.hour()),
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

/// Compact kit summary for the Large widget: what to wear, pack, and do for
/// the rated ride window.
private struct KitSummaryCard: View {
  let display: VerdictDisplay
  let look: WidgetLook

  var body: some View {
    let palette = look.palette
    VStack(alignment: .leading, spacing: 6) {
      HStack(alignment: .firstTextBaseline, spacing: 6) {
        Text(display.isStale ? "Today’s kit" : "Ride kit")
          .labelText(10)
          .foregroundStyle(look.fullColor ? palette.ink : .primary)
        Spacer(minLength: 4)
        if let span = display.windowSpan, !display.isStale {
          Text(span)
            .labelText(9)
            .foregroundStyle(look.fullColor ? palette.mutedInk : .secondary)
            .lineLimit(1)
        }
      }
      Rectangle()
        .fill(look.fullColor ? palette.divider.opacity(0.25) : .white.opacity(0.2))
        .frame(height: 1)
      if display.isStale || display.kit.isEmpty {
        Text("Open Wheely Weather for your full kit guide.")
          .font(WidgetType.body(12))
          .foregroundStyle(look.fullColor ? palette.mutedInk : .secondary)
          .padding(.vertical, 4)
      } else {
        VStack(alignment: .leading, spacing: 5) {
          ForEach(Array(display.kit.prefix(5).enumerated()), id: \.offset) { _, item in
            HStack(spacing: 8) {
              Image(systemName: item.symbol)
                .font(.system(size: 12, weight: .semibold))
                .frame(width: 16, alignment: .center)
                .foregroundStyle(
                  item.kind == "wear"
                    ? (look.fullColor ? palette.ink : .primary)
                    : (look.fullColor ? palette.mutedInk : .secondary)
                )
              Text(item.label)
                .font(.system(size: 12.5, weight: .medium))
                .foregroundStyle(look.fullColor ? palette.ink : .primary)
                .lineLimit(1)
              Spacer(minLength: 4)
              if let note = item.note {
                Text(note)
                  .font(.system(size: 10.5, weight: .regular))
                  .foregroundStyle(look.fullColor ? palette.mutedInk : .secondary)
                  .lineLimit(1)
              } else if item.kind == "pack" {
                Text("Pack")
                  .labelText(8)
                  .foregroundStyle(look.fullColor ? palette.mutedInk : .secondary)
              }
            }
          }
        }
      }
    }
    .padding(.horizontal, 12)
    .padding(.top, 9)
    .padding(.bottom, 10)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(CardSurface(fill: palette.paper, look: look))
  }
}

// ─── Card Surface ────────────────────────────────────────────────────────────

/// Unified clear Liquid Glass backdrop behind `TicketCard`: pure native
/// `.glassEffect(.regular)` on iOS 26+, and translucent frosted glass on
/// iOS 18–25 / macOS previews.
private struct TicketGlassBackdrop<S: InsettableShape>: View {
  let shape: S
  let paper: Color
  let fullColor: Bool
  let dark: Bool

  var body: some View {
    if !fullColor {
      shape.fill(.white.opacity(0.14))
    } else {
      #if os(iOS)
        if #available(iOS 26.0, *) {
          Color.clear.glassEffect(.regular, in: shape)
        } else {
          fallbackGlass
        }
      #else
        fallbackGlass
      #endif
    }
  }

  private var fallbackGlass: some View {
    ZStack {
      shape.fill(.ultraThinMaterial)
      shape.fill(paper.opacity(dark ? 0.44 : 0.62))
      shape.fill(
        LinearGradient(
          colors: [.white.opacity(dark ? 0.14 : 0.34), .white.opacity(0.04), .clear],
          startPoint: .topLeading,
          endPoint: .bottomTrailing
        )
      )
    }
  }
}

/// A clear Liquid Glass card surface with concentric corners: pure native
/// `.glassEffect(.regular)` on iOS 26+ so colors stay crisp in focal accents
/// (beacon bar, star pill, hour strip), with a frosted specular fallback on
/// iOS 18–25 and macOS previews.
private struct CardSurface: View {
  let fill: Color
  let look: WidgetLook

  var body: some View {
    let shape = ContainerRelativeShape()
    let dark = look.scheme == .dark
    if !look.fullColor {
      shape.fill(.white.opacity(0.14))
        .overlay(shape.strokeBorder(.white.opacity(0.24), lineWidth: 1))
    } else {
      #if os(iOS)
        if #available(iOS 26.0, *) {
          Color.clear.glassEffect(.regular, in: shape)
        } else {
          fallbackSurface(shape: shape, dark: dark)
        }
      #else
        fallbackSurface(shape: shape, dark: dark)
      #endif
    }
  }

  private func fallbackSurface(shape: ContainerRelativeShape, dark: Bool) -> some View {
    ZStack {
      // Soft silhouette shadow strictly behind the glass shape so text stays razor sharp.
      shape
        .fill(Color.black.opacity(dark ? 0.32 : 0.14))
        .blur(radius: 6)
        .offset(y: 3)
      shape.fill(.ultraThinMaterial)
      shape.fill(fill.opacity(dark ? 0.44 : 0.62))
      shape.fill(
        LinearGradient(
          colors: [.white.opacity(dark ? 0.14 : 0.34), .white.opacity(0.04), .clear],
          startPoint: .topLeading,
          endPoint: .bottomTrailing
        )
      )
    }
    .glassCardRim(shape: shape, fullColor: true, dark: dark)
  }
}

extension View {
  /// Silhouette shadow + specular rim only where native iOS 26+ `.glassEffect`
  /// isn't providing its own chrome (iOS 18–25, macOS previews, and Tinted/Clear).
  @ViewBuilder
  fileprivate func fallbackGlassChrome<S: InsettableShape>(
    shape: S,
    fullColor: Bool,
    dark: Bool
  ) -> some View {
    if !fullColor {
      self.overlay(shape.strokeBorder(.white.opacity(0.24), lineWidth: 1))
    } else {
      #if os(iOS)
        if #available(iOS 26.0, *) {
          self
        } else {
          self
            .background {
              shape
                .fill(Color.black.opacity(dark ? 0.32 : 0.14))
                .blur(radius: 6)
                .offset(y: 3)
            }
            .glassCardRim(shape: shape, fullColor: true, dark: dark)
        }
      #else
        self
          .background {
            shape
              .fill(Color.black.opacity(dark ? 0.32 : 0.14))
              .blur(radius: 6)
              .offset(y: 3)
          }
          .glassCardRim(shape: shape, fullColor: true, dark: dark)
      #endif
    }
  }

  /// Specular glass rim highlight (no `.shadow` here, which would bleed behind translucent text).
  @ViewBuilder
  fileprivate func glassCardRim<S: InsettableShape>(
    shape: S,
    fullColor: Bool,
    dark: Bool
  ) -> some View {
    if !fullColor {
      self.overlay(shape.strokeBorder(.white.opacity(0.24), lineWidth: 1))
    } else {
      self.overlay(
        shape.strokeBorder(
          LinearGradient(
            colors: [
              .white.opacity(dark ? 0.28 : 0.78),
              .white.opacity(dark ? 0.08 : 0.18),
              .white.opacity(dark ? 0.16 : 0.44),
            ],
            startPoint: .topLeading,
            endPoint: .bottomTrailing
          ),
          lineWidth: 1
        )
      )
    }
  }
}

private let headlineSize: CGFloat = 21

extension View {
  /// Oswald's capitals sit well below its tall ascender, so the top padding is
  /// slimmer than the sides to look even.
  fileprivate func cardPadding(compact: Bool = false) -> some View {
    padding(.horizontal, 11)
      .padding(.top, compact ? 8 : 7)
      .padding(.bottom, compact ? 9 : 10)
  }
}

extension View {
  /// The app's poster leading (about 1.14 times the size, as `Type.headline`
  /// sets it) in place of Oswald's own 1.48, where iOS can set it.
  @ViewBuilder
  fileprivate func posterLeading(_ size: CGFloat) -> some View {
    if #available(iOS 26.0, macOS 26.0, *) {
      lineHeight(.exact(points: (size * 1.14).rounded()))
    } else {
      self
    }
  }
}
