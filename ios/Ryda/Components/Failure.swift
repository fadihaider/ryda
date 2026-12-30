import SwiftUI
import RydaKit

/// In place of a screen that could not load.
struct FailedScreen: View {
    let error: any Error
    let retry: () async -> Void

    var body: some View {
        ContentUnavailableView {
            Label(
                offline ? "Can't reach Ryda" : "Couldn't load this",
                systemImage: offline ? "wifi.slash" : "exclamationmark.triangle"
            )
        } description: {
            Text(error.localizedDescription)
        } actions: {
            Button("Try again") { Task { await retry() } }
                .buttonStyle(PrimaryButtonStyle())
        }
    }

    private var offline: Bool {
        if case .transport = error as? APIError { true } else { false }
    }
}

/// Above figures that are still worth reading, when refreshing them failed.
struct Notice: View {
    let text: String

    var body: some View {
        Label {
            Text(text).foregroundStyle(Palette.textPrimary)
        } icon: {
            Image(systemName: "exclamationmark.triangle").foregroundStyle(Palette.warning)
        }
        .font(.footnote)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .cardBackground()
    }
}
