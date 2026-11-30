// Where Discord / Xbox sign-in returns to. The secure browser hands the result to the sign-in button,
// so this screen only shows if the app was opened from that link directly; it goes back to the start.
import { Redirect } from "expo-router";
import * as WebBrowser from "expo-web-browser";

WebBrowser.maybeCompleteAuthSession();

export default function AuthReturn() {
  return <Redirect href="/" />;
}
