import AppIntents
import os
import SwiftUI
import WidgetKit

// The widget can't run the app's TypeScript scoring, so the app rates the
// forecast and writes display-ready strings into the shared App Group
// (src/services/widgetStorage.ios.ts). Field names match `WidgetSnapshot` in
// src/services/widgetSnapshot.ts. The layouts live in WidgetViews.swift, the
// painted sky in WidgetScene.swift and the app's colors and type in
// WidgetTheme.swift.

struct WidgetKitItemPayload: Decodable {
  let label: String
  let symbol: String
  // The app's drawn icon; optional so older payloads still decode.
  let icon: String?
  let kind: String
  let note: String?
}

struct Verdict: Decodable {
  let status: String
  // The five-level rating (good…bad) behind `status`, so the widget's color
  // matches the app's card. Optional so older payloads still decode.
  let condition: String?
  let headline: String
  let detail: String
  let shortDetail: String?
  let stars: Double?
  let temperature: String
  let symbol: String
  // Bad now, good later today: shown in the accent pink. Optional like above.
  let waiting: Bool?
  // The home screen's sky (`SceneSky`). Optional like above.
  let sky: String?
  // The scene is after dark, so it gets the night drawing. Optional like above.
  let night: Bool?
  let windowSpan: String?
  let windowStart: Date?
  let windowEnd: Date?
  let kit: [WidgetKitItemPayload]?
}

/// A verdict the app rated ahead of time, shown from `at` on.
struct UpcomingVerdict: Decodable {
  let at: Date
  let verdict: Verdict
  // The hour rated on its own, for the medium/large widget's hour strip.
  // Optional so older payloads still decode.
  let hourCondition: String?

  private enum CodingKeys: String, CodingKey { case at, hourCondition }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)
    at = try container.decode(Date.self, forKey: .at)
    hourCondition = try container.decodeIfPresent(String.self, forKey: .hourCondition)
    verdict = try Verdict(from: decoder)
  }
}

struct WidgetSnapshot: Decodable {
  /// The verdict when the forecast was fetched; its fields sit at the top level.
  let verdict: Verdict
  let location: String
  // Optional so a payload written by an older app build still decodes.
  let isCurrentLocation: Bool?
  let updatedAt: Date
  // The place's offset from UTC, for the hour strip's times. Optional like above.
  let utcOffsetSeconds: Int?
  // The next hours' verdicts, rated from the same forecast, since the widget
  // only updates when the app runs. Optional like above.
  let upcoming: [UpcomingVerdict]?

  private enum CodingKeys: String, CodingKey {
    case location, isCurrentLocation, updatedAt, utcOffsetSeconds, upcoming
  }

  init(from decoder: Decoder) throws {
    verdict = try Verdict(from: decoder)
    let container = try decoder.container(keyedBy: CodingKeys.self)
    location = try container.decode(String.self, forKey: .location)
    isCurrentLocation = try container.decodeIfPresent(Bool.self, forKey: .isCurrentLocation)
    updatedAt = try container.decode(Date.self, forKey: .updatedAt)
    utcOffsetSeconds = try container.decodeIfPresent(Int.self, forKey: .utcOffsetSeconds)
    upcoming = try container.decodeIfPresent([UpcomingVerdict].self, forKey: .upcoming)
  }

  /// The verdict for `date`: the latest upcoming one that has begun.
  func verdict(at date: Date) -> Verdict {
    upcoming?.last(where: { $0.at <= date })?.verdict ?? verdict
  }

  /// Future hourly verdicts after `date`, for the medium/large widget's strip.
  func upcoming(after date: Date, limit: Int) -> [UpcomingVerdict] {
    Array((upcoming ?? []).filter { $0.at > date }.prefix(limit))
  }

  /// When the verdicts run out: an hour after the last upcoming one begins, or
  /// `staleAfter` past the fetch for a payload without them.
  var coveredUntil: Date {
    if let last = upcoming?.last { return last.at.addingTimeInterval(60 * 60) }
    return updatedAt.addingTimeInterval(VerdictProvider.staleAfter)
  }
}

struct StoredPinnedPlace: Decodable {
  let id: String
  let name: String
}

enum SnapshotStore {
  static let appGroup = "group.app.wheelyweather"
  static let key = "widgetSnapshot"
  static let pinnedPlacesKey = "widgetPinnedPlaces"
  static let placeSnapshotPrefix = "widgetPlace:"
  private static let logger = Logger(subsystem: "app.wheelyweather.widget", category: "SnapshotStore")

  private static func makeDecoder() -> JSONDecoder {
    let decoder = JSONDecoder()
    // JS `toISOString()` includes milliseconds, which `.iso8601` rejects.
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    decoder.dateDecodingStrategy = .custom { decoder in
      let value = try decoder.singleValueContainer().decode(String.self)
      guard let date = formatter.date(from: value) else {
        throw DecodingError.dataCorrupted(
          .init(codingPath: decoder.codingPath, debugDescription: "Bad date: \(value)"))
      }
      return date
    }
    return decoder
  }

  static func load(placeId: String? = nil) -> WidgetSnapshot? {
    let storageKey = placeId.map { "\(placeSnapshotPrefix)\($0)" } ?? key
    guard
      let json = UserDefaults(suiteName: appGroup)?.string(forKey: storageKey),
      let data = json.data(using: .utf8)
    else { return nil }
    do {
      return try makeDecoder().decode(WidgetSnapshot.self, from: data)
    } catch {
      logger.error("Failed to decode widget snapshot: \(error.localizedDescription, privacy: .public)")
      return nil
    }
  }

  static func loadPinnedPlaces() -> [StoredPinnedPlace] {
    guard
      let json = UserDefaults(suiteName: appGroup)?.string(forKey: pinnedPlacesKey),
      let data = json.data(using: .utf8)
    else { return [] }
    return (try? JSONDecoder().decode([StoredPinnedPlace].self, from: data)) ?? []
  }
}

// ─── Configurable City (AppIntents) ──────────────────────────────────────────

struct WidgetPlaceEntity: AppEntity {
  let id: String
  let name: String

  static var typeDisplayRepresentation: TypeDisplayRepresentation { "Location" }
  static var defaultQuery = WidgetPlaceQuery()

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(name)")
  }
}

struct WidgetPlaceQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [WidgetPlaceEntity] {
    let places = SnapshotStore.loadPinnedPlaces()
    return identifiers.compactMap { id in
      guard let match = places.first(where: { $0.id == id }) else { return nil }
      return WidgetPlaceEntity(id: match.id, name: match.name)
    }
  }

  func suggestedEntities() async throws -> [WidgetPlaceEntity] {
    SnapshotStore.loadPinnedPlaces().map { WidgetPlaceEntity(id: $0.id, name: $0.name) }
  }

  func defaultResult() async -> WidgetPlaceEntity? { nil }
}

struct SelectLocationIntent: WidgetConfigurationIntent {
  static var title: LocalizedStringResource = "Ride Location"
  static var description = IntentDescription(
    "Choose a pinned city, or leave empty to follow the place you’re viewing in the app."
  )

  @Parameter(title: "Location")
  var place: WidgetPlaceEntity?
}

// ─── Timeline ────────────────────────────────────────────────────────────────

struct VerdictEntry: TimelineEntry {
  let date: Date
  let snapshot: WidgetSnapshot?
  /// Configured pinned place name when its snapshot hasn't loaded yet.
  let configuredPlaceName: String?
  /// Past the last verdict: shown gray, with the fetch time instead.
  let isStale: Bool
  /// The forecast is a while old: the header says when it's from.
  let isOldForecast: Bool
}

struct VerdictProvider: AppIntentTimelineProvider {
  // A fetch-time verdict describes conditions then; past this, a payload with
  // no upcoming verdicts stops presenting it as current, and one with them
  // says the forecast is from earlier.
  static let staleAfter: TimeInterval = 3 * 60 * 60

  func placeholder(in context: Context) -> VerdictEntry {
    VerdictEntry(
      date: .now, snapshot: nil, configuredPlaceName: nil, isStale: false, isOldForecast: false)
  }

  func snapshot(for configuration: SelectLocationIntent, in context: Context) async -> VerdictEntry {
    let place = configuration.place
    return entry(at: .now, snapshot: SnapshotStore.load(placeId: place?.id), placeName: place?.name)
  }

  // The app reloads the timeline whenever it writes a new verdict, so the only
  // scheduled changes are the upcoming verdicts, the forecast aging, and the
  // stale look once the verdicts run out.
  func timeline(
    for configuration: SelectLocationIntent,
    in context: Context
  ) async -> Timeline<VerdictEntry> {
    let place = configuration.place
    let snapshot = SnapshotStore.load(placeId: place?.id)
    var entries = [entry(at: .now, snapshot: snapshot, placeName: place?.name)]
    if let snapshot {
      let changes =
        (snapshot.upcoming ?? []).map(\.at) + [
          snapshot.updatedAt.addingTimeInterval(Self.staleAfter),
          snapshot.coveredUntil,
        ]
      for date in Set(changes).filter({ $0 > .now }).sorted() {
        entries.append(entry(at: date, snapshot: snapshot, placeName: place?.name))
      }
    }
    return Timeline(entries: entries, policy: .never)
  }

  private func entry(
    at date: Date,
    snapshot: WidgetSnapshot?,
    placeName: String?
  ) -> VerdictEntry {
    VerdictEntry(
      date: date,
      snapshot: snapshot,
      configuredPlaceName: placeName,
      isStale: snapshot.map { date >= $0.coveredUntil } ?? false,
      isOldForecast: snapshot.map { date.timeIntervalSince($0.updatedAt) >= Self.staleAfter }
        ?? false
    )
  }
}

// ─── Root View ───────────────────────────────────────────────────────────────

struct WheelyWidgetView: View {
  let entry: VerdictEntry
  @Environment(\.widgetFamily) private var family
  // Tinted and Clear home screens drop the colored background, and with it the
  // verdict's color; `fullColor` is the default and Dark home screens.
  @Environment(\.widgetRenderingMode) private var renderingMode
  // False where the system removes the background, as in StandBy.
  @Environment(\.showsWidgetContainerBackground) private var showsBackground
  @Environment(\.colorScheme) private var colorScheme
  // The margins the system would have given; the home screen sizes set their
  // own, so their sky can run to the edges.
  @Environment(\.widgetContentMargins) private var margins

  private var look: WidgetLook {
    WidgetLook(
      fullColor: renderingMode == .fullColor,
      showsBackground: showsBackground,
      scheme: colorScheme
    )
  }

  var body: some View {
    switch family {
    case .accessoryCircular:
      circularContent
        .padding(margins)
        .containerBackground(.fill.tertiary, for: .widget)
    case .accessoryRectangular:
      rectangularContent
        .padding(margins)
        .containerBackground(.fill.tertiary, for: .widget)
    default:
      homeScreenContent
    }
  }

  @ViewBuilder
  private var homeScreenContent: some View {
    if let snapshot = entry.snapshot {
      let display = display(for: snapshot)
      Group {
        switch family {
        case .systemLarge:
          LargeVerdictView(display: display, look: look)
        case .systemMedium:
          MediumVerdictView(display: display, look: look)
        default:
          SmallVerdictView(display: display, look: look)
        }
      }
      .containerBackground(for: .widget) { look.palette.background }
    } else {
      EmptyVerdictView(look: look, placeName: entry.configuredPlaceName)
        .containerBackground(for: .widget) { SceneSky.clear.color(for: colorScheme, night: false) }
    }
  }

  // ─── Lock Screen ───────────────────────────────────────────────────────────

  @ViewBuilder
  private var rectangularContent: some View {
    if let snapshot = entry.snapshot {
      RectangularVerdictView(display: display(for: snapshot))
    } else {
      VStack(alignment: .leading, spacing: 2) {
        Label(entry.configuredPlaceName ?? "Wheely Weather", systemImage: "bicycle")
          .font(WidgetType.poster(17))
          .textCase(.uppercase)
        Text("Open app to load ride verdict")
          .font(.caption)
          .foregroundStyle(.secondary)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }

  @ViewBuilder
  private var circularContent: some View {
    if let snapshot = entry.snapshot {
      CircularVerdictView(display: display(for: snapshot))
    } else {
      ZStack {
        AccessoryWidgetBackground()
        Image(systemName: "bicycle")
          .font(.title3)
      }
    }
  }

  // ─── Display ───────────────────────────────────────────────────────────────

  private func display(for snapshot: WidgetSnapshot) -> VerdictDisplay {
    let verdict = snapshot.verdict(at: entry.date)
    let waiting = verdict.waiting == true
    // A payload from before skies were sent paints the home screen's fallback.
    let sky = verdict.sky.flatMap(SceneSky.init(rawValue:)) ?? .fallback(status: verdict.status)
    let detail = keepTogether(verdict.detail)
    let shortDetail = keepTogether(verdict.shortDetail ?? verdict.detail)
    return VerdictDisplay(
      headline: keepTogether(verdict.headline),
      detail: detail,
      shortDetail: shortDetail,
      stars: verdict.stars,
      temperature: verdict.temperature,
      statusSymbol: statusSymbol(verdict),
      weatherSymbol: verdict.symbol,
      placeName: snapshot.location,
      isCurrentLocation: snapshot.isCurrentLocation == true,
      updatedAt: snapshot.updatedAt,
      isStale: entry.isStale,
      isOldForecast: entry.isOldForecast,
      fill: entry.isStale ? nil : statusColor(verdict),
      sky: entry.isStale ? nil : sky,
      night: verdict.night == true,
      parked: verdict.status == "no" || waiting,
      windowSpan: verdict.windowSpan.map(keepTogether),
      timeZone: snapshot.utcOffsetSeconds.flatMap(TimeZone.init(secondsFromGMT:)) ?? .current,
      hours: snapshot.upcoming(after: entry.date, limit: 6).map { item in
        let inWindow: Bool =
          if let start = verdict.windowStart, let end = verdict.windowEnd {
            item.at >= start && item.at < end
          } else {
            false
          }
        return VerdictDisplay.Hour(at: item.at, condition: item.hourCondition, inWindow: inWindow)
      },
      kit: (verdict.kit ?? []).map { item in
        VerdictDisplay.KitItem(
          label: item.label,
          symbol: item.symbol,
          icon: item.icon,
          kind: item.kind,
          note: item.note.map(keepTogether)
        )
      }
    )
  }

  private func statusSymbol(_ verdict: Verdict) -> String {
    if verdict.waiting == true { return "clock.fill" }
    switch verdict.status {
    case "yes": return "checkmark.circle.fill"
    case "maybe": return "questionmark.circle.fill"
    default: return "xmark.circle.fill"
    }
  }

  /// The verdict card's color, as the app's card picks it.
  private func statusColor(_ verdict: Verdict) -> Color {
    if verdict.waiting == true { return RideColor.wait }
    if let color = RideColor.of(verdict.condition) { return color }
    switch verdict.status {
    case "yes": return RideColor.good
    case "maybe": return RideColor.marginal
    default: return RideColor.bad
    }
  }

  /// Keeps times and units on the line with their numbers, as the app's card
  /// does (`preventOrphans` in ride-verdict.tsx), and a time range in one piece
  /// (the word joiners stop a break beside its dash).
  private func keepTogether(_ text: String) -> String {
    let ranges = text.replacingOccurrences(of: "–", with: "\u{2060}–\u{2060}")
    return [" AM", " PM", " mph", " km/h"].reduce(ranges) { result, unit in
      result.replacingOccurrences(of: unit, with: "\u{00A0}" + unit.dropFirst())
    }
  }
}

struct WheelyWidget: Widget {
  let kind = "WheelyWidget"

  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: kind, intent: SelectLocationIntent.self, provider: VerdictProvider()) {
      entry in
      WheelyWidgetView(entry: entry)
    }
    .configurationDisplayName("Ride Verdict")
    // The home screen sizes set their own margins, so the sky reaches the edges.
    .contentMarginsDisabled()
    .description("Today’s ride verdict, hourly outlook, and kit for your active or pinned city.")
    .supportedFamilies([
      .systemSmall,
      .systemMedium,
      .systemLarge,
      .accessoryRectangular,
      .accessoryCircular,
    ])
  }
}

@main
struct WheelyWidgetBundle: WidgetBundle {
  var body: some Widget {
    WheelyWidget()
  }
}
