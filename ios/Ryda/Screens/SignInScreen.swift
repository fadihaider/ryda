import SwiftUI
import RydaKit

/// Sign-in only. Sign-up is closed on the server, and opened there by whoever
/// runs it, on the website.
struct SignInScreen: View {
    @Environment(SessionStore.self) private var session

    @State private var email = ""
    @State private var password = ""
    @State private var error: String?
    @State private var busy = false
    @FocusState private var focus: Field?

    private enum Field { case email, password }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Ryda")
                    .font(.largeTitle.bold())
                    .foregroundStyle(Palette.textPrimary)
                    .accessibilityAddTraits(.isHeader)

                VStack(alignment: .leading, spacing: 14) {
                    field("Email", .email) {
                        TextField("", text: $email)
                            .textContentType(.username)
                            .keyboardType(.emailAddress)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .submitLabel(.next)
                            .onSubmit { focus = .password }
                    }
                    field("Password", .password) {
                        SecureField("", text: $password)
                            .textContentType(.password)
                            .submitLabel(.go)
                            .onSubmit { if ready { submit() } }
                    }
                    if let error {
                        Text(error).font(.footnote).foregroundStyle(Palette.critical)
                    }
                    Button(action: submit) {
                        Text("Sign in")
                            .fontWeight(.semibold)
                            .opacity(busy ? 0 : 1)
                            .overlay { if busy { ProgressView().tint(Palette.accentInk) } }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 6)
                    }
                    .buttonStyle(PrimaryButtonStyle(isOff: !ready && !busy))
                    .disabled(!ready)
                }
                .padding(14)
                .cardBackground()
            }
            .padding(16)
            .padding(.top, 40)
        }
        .scrollBounceBehavior(.basedOnSize)
        .scrollDismissesKeyboard(.interactively)
        .background(Palette.page)
    }

    private var ready: Bool { !busy && !email.isEmpty && !password.isEmpty }

    private func field(_ label: String, _ field: Field, @ViewBuilder input: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label)
                .font(.footnote.weight(.medium))
                .foregroundStyle(Palette.textPrimary)
                .accessibilityHidden(true)
            input()
                .accessibilityLabel(label)
                .focused($focus, equals: field)
                .padding(11)
                .foregroundStyle(Palette.textPrimary)
                .background(Palette.surface2, in: .rect(cornerRadius: 7))
                .overlay {
                    RoundedRectangle(cornerRadius: 7)
                        .strokeBorder(focus == field ? Palette.accent : Palette.borderStrong)
                }
        }
    }

    private func submit() {
        busy = true
        error = nil
        Task {
            do {
                try await session.signIn(email: email, password: password)
            } catch {
                self.error = Self.describe(error)
            }
            busy = false
        }
    }

    private static func describe(_ error: any Error) -> String {
        switch error {
        case APIError.unauthorized:
            "That email and password don't match."
        case KeychainError.status(let status):
            // Signing in worked and then could not be remembered, which is a
            // different problem from bad credentials and needs saying so.
            "Signed in, but the session couldn't be saved (keychain error \(status))."
        default:
            error.localizedDescription
        }
    }
}
