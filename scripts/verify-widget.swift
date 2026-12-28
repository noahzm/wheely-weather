// Run after WidgetPayload.swift with a real app-generated JSON argument.
// These are optional in Swift for old installs, but current snapshots must
// populate them. A renamed optional field would otherwise decode silently.
let snapshot = try WidgetSnapshot.makeDecoder().decode(
  WidgetSnapshot.self, from: Data(CommandLine.arguments[1].utf8))
let hours = snapshot.upcoming(after: snapshot.updatedAt, limit: 24)
guard let first = hours.first else {
  print("No future hours decoded from the generated widget snapshot")
  exit(1)
}
let hour = snapshot.verdict(at: first.at)
let summary: [String: Any] = [
  "location": snapshot.location,
  "device": snapshot.isCurrentLocation as Any,
  "offset": snapshot.utcOffsetSeconds as Any,
  "headline": snapshot.verdict.headline,
  "stars": snapshot.verdict.stars as Any,
  "waiting": snapshot.verdict.waiting as Any,
  "kit": snapshot.verdict.kit?.compactMap { $0.icon } as Any,
  "hours": hours.count,
  "nextAt": Int(first.at.timeIntervalSince1970),
  "nextSky": hour.sky as Any,
  "nextCondition": first.hourCondition as Any,
  "nextNight": hour.night as Any,
]
let result = try JSONSerialization.data(withJSONObject: summary, options: [.sortedKeys])
print(String(decoding: result, as: UTF8.self))
