import SwiftUI
import WidgetKit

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
    let filledInk: Color = useSolid ? palette.rideInk : (look.fullColor ? palette.ink : .primary)
    let emptyInk: Color =
      useSolid ? palette.rideInk.opacity(0.38) : (look.fullColor ? palette.ink.opacity(0.35) : .secondary)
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
struct VerdictCard: View {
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
struct TicketCard: View {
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
struct HourStrip: View {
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
struct KitSummaryCard: View {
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
struct CardSurface: View {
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
  func cardPadding(compact: Bool = false) -> some View {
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
