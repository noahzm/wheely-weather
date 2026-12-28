import Foundation

// The App Group wire format is shared with src/services/widgetSnapshot.ts.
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
  // A fetch-time verdict describes conditions then; past this, a payload with
  // no upcoming verdicts stops presenting it as current, and one with them
  // says the forecast is from earlier.
  static let staleAfter: TimeInterval = 3 * 60 * 60

  static func makeDecoder() -> JSONDecoder {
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
    return updatedAt.addingTimeInterval(Self.staleAfter)
  }
}

struct StoredPinnedPlace: Decodable {
  let id: String
  let name: String
}
