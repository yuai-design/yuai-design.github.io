import Foundation
@MainActor

func tasks(_ bytes: Data) -> YuaiHost {
    var done = false
    func current() -> [String: Any] {
        ["id": "7", "title": "Pack the maps", "done": done]
    }
    let source = YuaiSource(
        queries: ["current": { _ in current() }],
        commands: ["toggle": { args in
            if args["id"] as? String == "7" { done.toggle() }
            return current()
        }])
    return YuaiHost(bundleData: bytes, route: "/tasks",
                    sources: ["Tasks": source])
}
