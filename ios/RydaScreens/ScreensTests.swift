import XCTest

/// Photographs every screen over made-up rides.
///
/// Nothing here signs in or reaches the network: the app is started in its demo
/// mode, which only exists in debug builds for the simulator. `make screens`
/// passes in where the rides are and where the pictures go, and runs it once in
/// light and once in dark.
@MainActor
final class ScreensTests: XCTestCase {
    private let env = ProcessInfo.processInfo.environment
    private var demo: String { env["RYDA_DEMO"]! }
    private var out: String { env["RYDA_SHOTS"]! }
    private var theme: String { env["RYDA_THEME"]! }

    override func setUp() async throws { continueAfterFailure = true }

    func testScreens() {
        for (name, scenario, arguments) in [
            ("rides", "full", ["-RydaDebugTab", "0"]),
            ("fitness", "full", ["-RydaDebugTab", "1"]),
            ("settings", "full", ["-RydaDebugTab", "2"]),
            ("rides-empty", "empty", ["-RydaDebugTab", "0"]),
            ("fitness-empty", "empty", ["-RydaDebugTab", "1"]),
            ("settings-unset", "unset", ["-RydaDebugTab", "2"]),
            ("rides-offline", "offline", ["-RydaDebugTab", "0"]),
            ("fitness-offline", "offline", ["-RydaDebugTab", "1"]),
            ("settings-offline", "offline", ["-RydaDebugTab", "2"]),
            ("signed-out", "signed-out", []),
        ] {
            let app = launch(scenario, arguments)
            shoot(app, "\(name)-\(theme)")
        }
        for (name, scenario, ride) in [
            ("ride", "full", "demo-hills"),
            ("ride-no-heart", "full", "demo-no-heart"),
            ("ride-no-power", "full", "demo-no-power"),
            ("ride-meter", "full", "demo-meter"),
            ("ride-unset", "unset", "demo-hills"),
            ("ride-offline", "offline", "demo-hills"),
        ] {
            let app = launch(scenario, ["-RydaDebugRide", ride])
            shoot(app, "\(name)-\(theme)", pages: name.hasSuffix("offline") ? 1 : 4)
        }
    }

    /// What the pickers on the charts and the map switch to.
    func testChoices() {
        let fitness = launch("full", ["-RydaDebugTab", "1"])
        for (label, name) in [("3 months", "3m"), ("All", "all")] {
            fitness.buttons[label].firstMatch.tap()
            shoot(fitness, "fitness-\(name)-\(theme)")
        }
        let ride = launch("full", ["-RydaDebugRide", "demo-hills"])
        XCTAssert(ride.buttons["HR"].firstMatch.waitForExistence(timeout: 15))
        ride.buttons["HR"].firstMatch.tap()
        Thread.sleep(forTimeInterval: 3)
        shoot(ride, "ride-map-heart-rate-\(theme)")
        ride.swipeUp(velocity: .slow)
        ride.buttons["Time"].firstMatch.tap()
        ride.swipeUp(velocity: .slow)
        shoot(ride, "ride-by-time-\(theme)")
    }

    /// A swipe that starts on a chart scrolls the page; a hold reads the chart.
    func testCharts() {
        let app = launch("full", ["-RydaDebugRide", "demo-hills"])
        let chart = app.descendants(matching: .any)["Speed chart"].firstMatch
        XCTAssert(chart.waitForExistence(timeout: 15))
        app.swipeUp(velocity: .slow)
        Thread.sleep(forTimeInterval: 1)
        let before = chart.frame.minY
        let middle = chart.coordinate(withNormalizedOffset: .init(dx: 0.5, dy: 0.5))
        middle.press(forDuration: 0, thenDragTo: middle.withOffset(.init(dx: 0, dy: -200)), withVelocity: .default, thenHoldForDuration: 0)
        Thread.sleep(forTimeInterval: 1)
        XCTAssertLessThan(chart.frame.minY, before - 100, "the chart kept the swipe")
        app.swipeDown(velocity: .slow)
        Thread.sleep(forTimeInterval: 1)
        chart.coordinate(withNormalizedOffset: .init(dx: 0.3, dy: 0.5))
            .press(forDuration: 0.6, thenDragTo: chart.coordinate(withNormalizedOffset: .init(dx: 0.7, dy: 0.5)), withVelocity: .slow, thenHoldForDuration: 4)
    }

    /// A row is read as one sentence, load first.
    func testVoiceOver() {
        let app = launch("full", ["-RydaDebugTab", "0"])
        let row = app.buttons.element(boundBy: 0)
        XCTAssert(row.waitForExistence(timeout: 15))
        XCTAssert(app.buttons.matching(NSPredicate(
            format: "label BEGINSWITH 'Saturday mountain ride' AND label CONTAINS 'Load 167 from heart rate'"
        )).firstMatch.exists, app.buttons.allElementsBoundByIndex.map(\.label).joined(separator: "\n"))
    }

    /// The largest text most people pick, and Apple's own accessibility checks.
    func testLargeText() throws {
        for (name, scenario, arguments, pages) in [
            ("rides", "full", ["-RydaDebugTab", "0"], 1),
            ("fitness", "full", ["-RydaDebugTab", "1"], 2),
            ("settings", "full", ["-RydaDebugTab", "2"], 1),
            ("ride", "full", ["-RydaDebugRide", "demo-hills"], 5),
            ("signed-out", "signed-out", [], 1),
        ] {
            let app = launch(scenario, arguments + ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"])
            shoot(app, "large-\(name)-\(theme)", pages: pages)
            app.terminate()
            let normal = launch(scenario, arguments)
            Thread.sleep(forTimeInterval: 3)
            try normal.performAccessibilityAudit { issue in
                print("AUDIT \(name): \(issue.compactDescription) | \(issue.element?.debugDescription.prefix(160) ?? "-")")
                return true
            }
        }
    }

    /// The real widget, both sizes, on the home screen.
    func testWidget() {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for (name, scenario) in [
            ("widget", "full"),
            ("widget-stale", "offline"),
            ("widget-empty", "empty"),
            ("widget-signed-out", "signed-out"),
            ("widget-no-heart", "no-heart"),
        ] {
            let app = launch(scenario, [])
            Thread.sleep(forTimeInterval: 2)
            app.terminate()
            XCUIDevice.shared.press(.home)
            // They stay from one run to the next.
            let placed = springboard.icons.matching(identifier: "Ryda").allElementsBoundByIndex
            if !placed.contains(where: { $0.frame.width > 100 }) { addWidgets(springboard) }
            Thread.sleep(forTimeInterval: 4)
            save("\(name)-\(theme)")
        }
    }

    private func addWidgets(_ springboard: XCUIApplication) {
        Thread.sleep(forTimeInterval: 1)
        XCUIDevice.shared.press(.home)
        Thread.sleep(forTimeInterval: 1)
        for medium in [false, true] {
            springboard.coordinate(withNormalizedOffset: .init(dx: 0.5, dy: 0.72)).press(forDuration: 2)
            springboard.buttons["Edit"].firstMatch.tap()
            springboard.buttons["Add Widget"].firstMatch.tap()
            let search = springboard.searchFields.firstMatch
            _ = search.waitForExistence(timeout: 10)
            search.tap()
            search.typeText("Ryda")
            Thread.sleep(forTimeInterval: 2)
            // The row itself is not reported as tappable, so tap where it is.
            springboard.staticTexts["Ryda"].firstMatch
                .coordinate(withNormalizedOffset: .init(dx: 0.5, dy: 0.5)).tap()
            Thread.sleep(forTimeInterval: 2)
            if medium { springboard.swipeLeft() }
            Thread.sleep(forTimeInterval: 1)
            springboard.buttons.matching(NSPredicate(format: "label ENDSWITH 'Add Widget'")).firstMatch.tap()
            Thread.sleep(forTimeInterval: 1)
            springboard.buttons["Done"].firstMatch.tap()
            Thread.sleep(forTimeInterval: 1)
        }
    }

    private func save(_ name: String) {
        try? XCUIScreen.main.screenshot().pngRepresentation
            .write(to: URL(filePath: "\(out)/\(name).png"))
    }

    private func launch(_ scenario: String, _ arguments: [String]) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-RydaDemo", "\(demo)/\(scenario)"] + arguments
        app.launch()
        return app
    }

    /// The top of a screen, then further down it for as many pages as asked.
    private func shoot(_ app: XCUIApplication, _ name: String, pages: Int = 1) {
        // Map tiles and chart animation have no element to wait for.
        Thread.sleep(forTimeInterval: pages > 1 ? 4 : 1.5)
        for page in 1...pages {
            if page > 1 {
                let from = app.coordinate(withNormalizedOffset: .init(dx: 0.5, dy: 0.8))
                let to = app.coordinate(withNormalizedOffset: .init(dx: 0.5, dy: 0.15))
                from.press(forDuration: 0, thenDragTo: to, withVelocity: .default, thenHoldForDuration: 0.3)
                Thread.sleep(forTimeInterval: 0.5)
            }
            save(pages > 1 ? "\(name)-\(page)" : name)
        }
    }
}
