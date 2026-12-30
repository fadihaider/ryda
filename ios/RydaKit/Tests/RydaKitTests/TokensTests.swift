import Testing
import Foundation
@testable import RydaKit

@Suite("Colours")
struct TokensTests {
    @Test("every colour is the stylesheet's, in both themes")
    func matchStylesheet() throws {
        let repo = URL(filePath: #filePath).appending(path: "../../../../..").standardized
        let css = try String(contentsOf: repo.appending(path: "src/app/globals.css"), encoding: .utf8)
        let dark = declarations(in: css, selector: ":root {")
        // Light restates only what it changes.
        let light = dark.merging(declarations(in: css, selector: ":root[data-theme=\"light\"] {")) { $1 }

        for token in Tokens.all {
            #expect(value(token.name, in: dark) == token.dark, "\(token.name), dark")
            #expect(value(token.name, in: light) == token.light, "\(token.name), light")
        }
    }

    /// Custom properties from every block with this selector.
    private func declarations(in css: String, selector: String) -> [String: String] {
        var found: [String: String] = [:]
        for block in css.components(separatedBy: "\n" + selector).dropFirst() {
            for match in block.prefix(while: { $0 != "}" }).matches(of: /(--[\w-]+):\s*([^;]+);/) {
                found[String(match.1)] = String(match.2)
            }
        }
        return found
    }

    /// Follows `var(--x)`, then reads `#rrggbb` or `rgba(r, g, b, a)`.
    private func value(_ name: String, in css: [String: String]) -> Token.Value? {
        guard let raw = css[name] else { return nil }
        if let alias = raw.wholeMatch(of: /var\((--[\w-]+)\)/) { return value(String(alias.1), in: css) }
        if let hex = raw.wholeMatch(of: /#([0-9a-f]{6})/) {
            return Token.Value(hex: UInt32(hex.1, radix: 16)!, alpha: 1)
        }
        guard let rgba = raw.wholeMatch(of: /rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/) else { return nil }
        let hex = UInt32(rgba.1)! << 16 | UInt32(rgba.2)! << 8 | UInt32(rgba.3)!
        return Token.Value(hex: hex, alpha: Double(rgba.4)!)
    }
}
