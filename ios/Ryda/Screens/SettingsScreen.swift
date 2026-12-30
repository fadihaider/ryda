import SwiftUI
import RydaKit

/// The rider's numbers, to read. They are changed on the website, because a
/// change re-derives every ride on the server.
struct SettingsScreen: View {
    @Environment(SessionStore.self) private var session
    @State private var error: (any Error)?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    if let settings = session.settings {
                        if error != nil { Notice(text: "Couldn't refresh. These are from last time.") }
                        numbers(settings)
                    } else if let error {
                        FailedScreen(error: error, retry: load).padding(.vertical, 60)
                    } else {
                        ProgressView().frame(maxWidth: .infinity).padding(.vertical, 60)
                    }
                    Button(role: .destructive) { Task { await session.signOut() } } label: {
                        action("Sign out")
                    }
                    .foregroundStyle(Palette.critical)
                }
                .padding(16)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Palette.page)
            .navigationTitle("Settings")
            .refreshable { await load() }
            .task { await load() }
        }
    }

    @ViewBuilder private func numbers(_ settings: RiderSettings) -> some View {
        let isSet = session.settingsSource == .saved && settings.configured
        if !isSet {
            Notice(text: "Until you set these on the website, power is modelled for a default \(Int(settings.riderKg)) kg rider, so every wattage here is a guess about someone else.")
        }
        Card(
            title: "Heart rate",
            note: settings.lthr == 0 ? "Load comes from power until a threshold heart rate is set." : nil
        ) {
            FigureRow("Threshold HR", bpm(settings.lthr))
            FigureRow("Max HR", bpm(settings.maxHr ?? 0))
            if let resting = settings.restingHr { FigureRow("Resting HR", bpm(resting)) }
        }
        Card(title: "Power") {
            FigureRow("Threshold power", "\(settings.ftp) W")
            FigureRow("Rider weight", "\(settings.riderKg.formatted()) kg")
            FigureRow("Bike + kit weight", "\(settings.bikeKg.formatted()) kg")
            FigureRow("Riding position", name(settings.positionId))
            FigureRow("Tyres", name(settings.surfaceId))
        }
        Link(destination: RydaAPI.production.appending(path: "account")) {
            action("Change these on the website", icon: "arrow.up.right")
        }
    }

    /// The whole card is the button, not only the words on it.
    private func action(_ title: String, icon: String? = nil) -> some View {
        HStack {
            Text(title).multilineTextAlignment(.leading)
            Spacer()
            if let icon { Image(systemName: icon).accessibilityHidden(true) }
        }
        .font(.subheadline)
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .frame(minHeight: 44)
        .cardBackground()
        .contentShape(.rect)
    }

    private func bpm(_ value: Int) -> String { value > 0 ? "\(value) bpm" : "not set" }

    /// `fast-road` → `Fast road`.
    private func name(_ id: String) -> String {
        let words = id.replacingOccurrences(of: "-", with: " ")
        return words.prefix(1).uppercased() + words.dropFirst()
    }

    private func load() async {
        do {
            try await session.loadSettings()
            error = nil
        } catch is CancellationError {
        } catch APIError.unauthorized {
            await session.signOut()
        } catch {
            self.error = error
        }
    }
}
