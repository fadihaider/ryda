#if DEBUG && targetEnvironment(simulator)
import Foundation

/// Made-up rides in place of the server, for looking at the app without an
/// account.
///
/// Compiled only into debug builds for the simulator, so neither a release build
/// nor the debug build on a phone contains it. The rides are not in the app
/// either: it is given a folder on this Mac holding what the API would answer.
///
///     xcrun simctl launch booted com.fadi.ryda -RydaDemo "$PWD/Demo/full"
///
/// The folder's name is the scenario. Two are not folders: `signed-out` has no
/// session, and any other name with nothing in it, such as `offline`, fails
/// every request the way a phone with no signal does.
public enum Demo {
    /// The folder in use, or nil when the app should talk to the real server.
    static var folder: URL? {
        // A widget is started by the system and sees no launch arguments, so the
        // app leaves the folder where the widget can find it.
        let isWidget = Bundle.main.bundlePath.hasSuffix(".appex")
        let defaults = isWidget ? shared : .standard
        guard let path = defaults?.string(forKey: key), !path.isEmpty else { return nil }
        return URL(filePath: path)
    }

    /// Call once at launch, before the widget is asked to redraw.
    public static func shareWithWidget() {
        shared?.set(folder?.path(percentEncoded: false), forKey: key)
    }

    static func api(_ folder: URL) -> RydaAPI {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [DemoServer.self]
        let token = folder.lastPathComponent == "signed-out" ? nil : "demo"
        return RydaAPI(
            baseURL: folder,
            tokens: InMemoryTokenStore(token: token),
            session: URLSession(configuration: config)
        )
    }

    private static let key = "RydaDemo"
    private static var shared: UserDefaults? {
        RydaEnvironment.appGroup.flatMap { UserDefaults(suiteName: $0) }
    }
}

/// Answers every request from the folder, so nothing can reach the network.
private final class DemoServer: URLProtocol, @unchecked Sendable {
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        // …/Demo/full/api/rides/demo-hills/streams → …/Demo/full/streams-demo-hills.json
        guard let url = request.url else { return fail() }
        let path = url.path(percentEncoded: false)
        guard let api = path.range(of: "/api/", options: .backwards) else { return fail() }
        let parts = path[api.upperBound...].split(separator: "/")
        let name = parts.count == 3 ? "\(parts[2])-\(parts[1])" : parts.joined(separator: "-")
        let file = URL(filePath: String(path[..<api.lowerBound])).appending(path: "\(name).json")
        guard let body = try? Data(contentsOf: file),
              let response = HTTPURLResponse(
                  url: url, statusCode: 200, httpVersion: nil,
                  headerFields: ["Content-Type": "application/json"]
              )
        else { return fail() }
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: body)
        client?.urlProtocolDidFinishLoading(self)
    }

    private func fail() {
        client?.urlProtocol(self, didFailWithError: URLError(
            .notConnectedToInternet,
            userInfo: [NSLocalizedDescriptionKey: "The Internet connection appears to be offline."]
        ))
    }
}
#endif
