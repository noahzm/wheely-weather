import ExpoModulesCore
import WeatherKit
import CoreLocation

/// The parts of a reverse-geocoded placemark the app uses.
struct Place: Sendable {
  let timeZone: TimeZone?
  let subLocality: String?
  let locality: String?
  let subAdministrativeArea: String?
  let administrativeArea: String?
  let isoCountryCode: String?
}

/// Reverse geocodes per ~100 m coordinate cell so adjacent city neighborhoods
/// resolve independently. JS asks for the forecast (time zone) and the place
/// name side by side, so a lookup in flight is shared rather than repeated:
/// Apple throttles apps that geocode in bursts. Only successful geocodes are
/// kept, so a transient failure can't poison a cell.
actor PlaceCache {
  private static let maxEntries = 100
  private var places: [String: Place] = [:]
  private var order: [String] = []
  private var pending: [String: Task<Place?, Never>] = [:]

  func place(for location: CLLocation) async -> Place? {
    let key = String(
      format: "%.3f,%.3f",
      location.coordinate.latitude,
      location.coordinate.longitude
    )
    if let cached = places[key] { return cached }
    if let task = pending[key] { return await task.value }
    let task = Task<Place?, Never> {
      guard let placemark = try? await CLGeocoder().reverseGeocodeLocation(location).first else {
        return nil
      }
      return Place(
        timeZone: placemark.timeZone,
        subLocality: placemark.subLocality,
        locality: placemark.locality,
        subAdministrativeArea: placemark.subAdministrativeArea,
        administrativeArea: placemark.administrativeArea,
        isoCountryCode: placemark.isoCountryCode
      )
    }
    pending[key] = task
    let place = await task.value
    pending[key] = nil
    // A placemark without a time zone would pin the cell to the device's zone.
    if let place, place.timeZone != nil {
      if places[key] == nil {
        order.append(key)
        if order.count > Self.maxEntries {
          places.removeValue(forKey: order.removeFirst())
        }
      }
      places[key] = place
    }
    return place
  }
}

// Bridges Apple WeatherKit into the app's Open-Meteo-shaped wire format
// (src/services/weatherService.ts's `OpenMeteoData`), so the existing
// normalization pipeline runs unchanged for iOS. Condition is bridged as
// WeatherKit's raw `WeatherCondition.rawValue` string (e.g. "heavyRain"),
// not a WMO code — the WMO translation is a pure, unit-tested TS function
// (src/domain/weatherkit-codes.ts) applied in weatherService.ios.ts, not here.
/// Whether WeatherKit has alerts for a ~10 km cell. Coverage follows country
/// and region lines and doesn't change, so each cell is looked up once per
/// launch rather than with a second WeatherKit call before every alert request.
actor AlertCoverageCache {
  private static let maxEntries = 100
  private var covered: [String: Bool] = [:]
  private var order: [String] = []

  func isCovered(_ location: CLLocation) async throws -> Bool {
    let key = String(
      format: "%.1f,%.1f",
      location.coordinate.latitude,
      location.coordinate.longitude
    )
    if let cached = covered[key] { return cached }
    let availability = try await WeatherService.shared.weather(for: location, including: .availability)
    switch availability.alertAvailability {
    case .available:
      store(true, forKey: key)
      return true
    case .unsupported:
      store(false, forKey: key)
      return false
    default:
      // Temporarily unavailable: no alerts now, but ask again next time.
      return false
    }
  }

  private func store(_ value: Bool, forKey key: String) {
    if covered[key] == nil {
      order.append(key)
      if order.count > Self.maxEntries {
        covered.removeValue(forKey: order.removeFirst())
      }
    }
    covered[key] = value
  }
}

public class AppleWeatherKitModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AppleWeatherKit")

    AsyncFunction("forecast") { (lat: Double, lon: Double, promise: Promise) in
      Task {
        do {
          let location = CLLocation(latitude: lat, longitude: lon)
          // The time zone comes from a reverse geocode — its own network round
          // trip on every cold launch — so run it alongside the WeatherKit
          // request instead of ahead of it.
          async let resolvedTimeZone = Self.resolveTimeZone(for: location)

          // Request 12 past hours + 8 days ahead (matching workers/weatherkit.ts
          // and Open-Meteo's past_hours=12) so iOS gets past-hour chart history,
          // post-rain wet-road detection, and an exact hourly match even when
          // `current.date` lags across an hour boundary.
          let now = Date()
          let hourStart = Date(
            timeIntervalSince1970: floor(now.timeIntervalSince1970 / 3600) * 3600
          )
          let hourlyStart = hourStart.addingTimeInterval(-12 * 3600)
          let hourlyEnd = hourStart.addingTimeInterval((8 * 24 + 1) * 3600)

          let (current, hourlyForecast, dailyForecast) = try await WeatherService.shared.weather(
            for: location,
            including: .current,
            .hourly(startDate: hourlyStart, endDate: hourlyEnd),
            .daily
          )

          let timeZone = await resolvedTimeZone
          let dateTimeFormatter = Self.makeFormatter(timeZone: timeZone, dateOnly: false)
          let dateFormatter = Self.makeFormatter(timeZone: timeZone, dateOnly: true)

          let currentDict: [String: Any?] = [
            "time": dateTimeFormatter.string(from: current.date),
            "temperature_2m": Self.fahrenheit(current.temperature),
            "apparent_temperature": Self.fahrenheit(current.apparentTemperature),
            "wind_speed_10m": Self.mph(current.wind.speed),
            "wind_gusts_10m": current.wind.gust.map(Self.mph),
            "dewpoint_2m": Self.fahrenheit(current.dewPoint),
            "condition": current.condition.rawValue,
            "wind_direction_10m": current.wind.direction.converted(to: .degrees).value,
          ]

          var hourlyTime: [String] = []
          var hourlyTemp: [Double] = []
          var hourlyApparent: [Double] = []
          var hourlyWind: [Double] = []
          var hourlyGust: [Double?] = []
          var hourlyWindDirection: [Double] = []
          var hourlyPrecip: [Int] = []
          var hourlyPrecipAmount: [Double] = []
          var hourlyCondition: [String] = []
          var hourlyDewpoint: [Double] = []
          var hourlyUv: [Int] = []

          // 12 past hours plus 8 forecast days, matching workers/weatherkit.ts.
          for hour in hourlyForecast {
            hourlyTime.append(dateTimeFormatter.string(from: hour.date))
            hourlyTemp.append(Self.fahrenheit(hour.temperature))
            hourlyApparent.append(Self.fahrenheit(hour.apparentTemperature))
            hourlyWind.append(Self.mph(hour.wind.speed))
            hourlyGust.append(hour.wind.gust.map(Self.mph))
            hourlyWindDirection.append(hour.wind.direction.converted(to: .degrees).value)
            hourlyPrecip.append(Self.percent(hour.precipitationChance))
            // Liquid-equivalent amount, mm, like Open-Meteo's `precipitation`:
            // lets a likely trace shower rate milder than a likely soaking.
            hourlyPrecipAmount.append(hour.precipitationAmount.converted(to: .millimeters).value)
            hourlyCondition.append(hour.condition.rawValue)
            hourlyDewpoint.append(Self.fahrenheit(hour.dewPoint))
            hourlyUv.append(hour.uvIndex.value)
          }

          var dailyTime: [String] = []
          var dailySunrise: [String] = []
          var dailySunset: [String] = []
          var dailyApparentMax: [Double] = []
          var dailyTempMax: [Double] = []
          var dailyTempMin: [Double] = []
          var dailyWindMax: [Double] = []
          var dailyGustMax: [Double?] = []
          var dailyPrecipMax: [Int] = []
          var dailyCondition: [String] = []
          var dailyUvMax: [Int] = []

          // .daily returns 10 contiguous days; clip to 8 to match Open-Meteo's
          // forecast_days=8 so the daily forecast list is the same length cross-platform.
          for day in dailyForecast.prefix(8) {
            dailyTime.append(dateFormatter.string(from: day.date))
            dailySunrise.append(day.sun.sunrise.map { dateTimeFormatter.string(from: $0) } ?? "")
            dailySunset.append(day.sun.sunset.map { dateTimeFormatter.string(from: $0) } ?? "")
            // DayWeather has no daily "feels like" high (no apparentTemperature
            // property) — fall back to the actual high rather than omitting the field.
            dailyApparentMax.append(Self.fahrenheit(day.highTemperature))
            dailyTempMax.append(Self.fahrenheit(day.highTemperature))
            dailyTempMin.append(Self.fahrenheit(day.lowTemperature))
            let windMax: Measurement<UnitSpeed>
            if #available(iOS 18.0, *) {
              windMax = day.highWindSpeed ?? day.wind.speed
            } else {
              windMax = day.wind.speed
            }
            dailyWindMax.append(Self.mph(windMax))
            dailyGustMax.append(day.wind.gust.map(Self.mph))
            dailyPrecipMax.append(Self.percent(day.precipitationChance))
            dailyCondition.append(day.condition.rawValue)
            dailyUvMax.append(day.uvIndex.value)
          }

          let result: [String: Any] = [
            "utc_offset_seconds": timeZone.secondsFromGMT(),
            "current": currentDict,
            "hourly": [
              "time": hourlyTime,
              "temperature_2m": hourlyTemp,
              "apparent_temperature": hourlyApparent,
              "wind_speed_10m": hourlyWind,
              "wind_gusts_10m": hourlyGust,
              "wind_direction_10m": hourlyWindDirection,
              "precipitation_probability": hourlyPrecip,
              "precipitation": hourlyPrecipAmount,
              "condition": hourlyCondition,
              "dewpoint_2m": hourlyDewpoint,
              "uv_index": hourlyUv,
            ],
            "daily": [
              "time": dailyTime,
              "sunrise": dailySunrise,
              "sunset": dailySunset,
              "apparent_temperature_max": dailyApparentMax,
              "temperature_2m_max": dailyTempMax,
              "temperature_2m_min": dailyTempMin,
              "wind_speed_10m_max": dailyWindMax,
              "wind_gusts_10m_max": dailyGustMax,
              "precipitation_probability_max": dailyPrecipMax,
              "condition": dailyCondition,
              "uv_index_max": dailyUvMax,
            ],
          ]
          promise.resolve(result)
        } catch {
          promise.reject(WeatherKitException(error))
        }
      }
    }

    AsyncFunction("alerts") { (lat: Double, lon: Double, promise: Promise) in
      Task {
        do {
          let location = CLLocation(latitude: lat, longitude: lon)
          // Asking for alerts where WeatherKit has no alert coverage fails with a
          // 400 (WHEELY-WEATHER-G), so check coverage first and return none.
          guard try await Self.alertCoverage.isCovered(location) else {
            promise.resolve([])
            return
          }
          let alerts = try await WeatherService.shared.weather(for: location, including: .alerts)
          let expirationFormatter = ISO8601DateFormatter()
          let results: [[String: Any?]] = (alerts ?? []).map { alert in
            [
              "summary": alert.summary,
              "severity": Self.severityString(alert.severity),
              "source": alert.source,
              "region": alert.region,
              "detailsURL": alert.detailsURL.absoluteString,
              "expirationDate": expirationFormatter.string(from: alert.metadata.expirationDate),
            ]
          }
          promise.resolve(results)
        } catch {
          promise.reject(WeatherKitException(error))
        }
      }
    }

    // The rider's place name, from the same cached reverse geocode that gives
    // the forecast its time zone, so naming a place costs no extra request (and
    // coordinates stay with Apple). Null when the geocode fails.
    AsyncFunction("place") { (lat: Double, lon: Double, promise: Promise) in
      Task {
        let place = await Self.places.place(for: CLLocation(latitude: lat, longitude: lon))
        promise.resolve(place.map { place -> [String: Any?] in
          [
            "subLocality": place.subLocality,
            "locality": place.locality,
            "subAdministrativeArea": place.subAdministrativeArea,
            "administrativeArea": place.administrativeArea,
            "isoCountryCode": place.isoCountryCode,
          ]
        })
      }
    }

    AsyncFunction("attribution") { (promise: Promise) in
      Task {
        do {
          let attribution = try await WeatherService.shared.attribution
          promise.resolve([
            "logoLightURL": attribution.combinedMarkLightURL.absoluteString,
            "logoDarkURL": attribution.combinedMarkDarkURL.absoluteString,
            "legalPageURL": attribution.legalPageURL.absoluteString,
          ])
        } catch {
          promise.reject(WeatherKitException(error))
        }
      }
    }
  }

  private static func fahrenheit(_ measurement: Measurement<UnitTemperature>) -> Double {
    measurement.converted(to: .fahrenheit).value
  }

  private static func mph(_ measurement: Measurement<UnitSpeed>) -> Double {
    measurement.converted(to: .milesPerHour).value
  }

  private static func percent(_ probability: Double) -> Int {
    Int((probability * 100).rounded())
  }

  // WeatherSeverity isn't RawRepresentable — its `description` is a localized
  // sentence, not a stable identifier, so map explicitly instead.
  private static func severityString(_ severity: WeatherSeverity) -> String {
    switch severity {
    case .minor: return "minor"
    case .moderate: return "moderate"
    case .severe: return "severe"
    case .extreme: return "extreme"
    case .unknown: return "unknown"
    @unknown default: return "unknown"
    }
  }

  // Open-Meteo's `timezone=auto` returns naive local-time strings, which the
  // existing parser (weatherService.ts) relies on for hour/date matching.
  // WeatherKit has no timezone-aware string output, so resolve one via
  // reverse geocoding and format Dates into the same naive convention.
  private static let places = PlaceCache()
  private static let alertCoverage = AlertCoverageCache()

  private static func resolveTimeZone(for location: CLLocation) async -> TimeZone {
    await Self.places.place(for: location)?.timeZone ?? TimeZone.current
  }

  private static func makeFormatter(timeZone: TimeZone, dateOnly: Bool) -> DateFormatter {
    let formatter = DateFormatter()
    formatter.calendar = Calendar(identifier: .gregorian)
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.timeZone = timeZone
    formatter.dateFormat = dateOnly ? "yyyy-MM-dd" : "yyyy-MM-dd'T'HH:mm"
    return formatter
  }
}

// `promise.reject(code, description)` drops the description: Expo builds the JS
// error message from `Exception.reason`, which that initializer leaves as
// "undefined reason". Carry the underlying error so Sentry shows why it failed.
internal final class WeatherKitException: GenericException<Error>, @unchecked Sendable {
  override var code: String {
    "WEATHERKIT_ERROR"
  }

  override var reason: String {
    let nsError = param as NSError
    return "\(param.localizedDescription) (\(nsError.domain) \(nsError.code))"
  }
}
