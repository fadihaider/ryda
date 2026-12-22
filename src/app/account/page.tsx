import { AccountPanel } from "@/components/account/account-panel";

export const metadata = { title: "Settings · Ryda" };

export default function AccountPage() {
  return <AccountPanel signUpOpen={process.env.ALLOW_SIGN_UP === "true"} />;
}
