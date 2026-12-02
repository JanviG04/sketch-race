# Partner Doodles for Android

Draw a small sketch and tap **Send doodle**. Your partner’s Android home-screen
widget displays the latest doodle you sent. Each phone has its own pairing token.
The doodle service stores only the latest sketch from each person.

Tap **Play Together** at the top of the app to open the game picker and create
or join a room. Tap **Back to doodles** to return to the widget and sketch
controls.

## Try it on two phones on the same Wi-Fi

1. Use Android Studio with JDK 17, Android SDK 35, and Gradle 8.11.1. Open this
   `android-widget` directory as a Gradle project. Build the **debug** APK and install
   it on both Android 8.0 or later phones. USB debugging can also be used to run the
   app from Android Studio.
2. On the host computer, run the following from the `sketch-race` folder.

   ```powershell
   $env:SKETCH_HOST = '0.0.0.0'
   node .\server.mjs
   ```

3. Open **Partner Doodles** on both phones. Enter the same server URL, using the
   host computer’s Wi-Fi address, for example `http://192.168.1.20:4173`.
   The Android debug build allows HTTP for this test. Use a trusted local network.
4. On one phone tap **Create pairing code** and share the code with your partner.
   On the other, enter that code and tap **Join your partner**.
5. On both phones tap **Add home-screen widget**. If the launcher has no pin
   action, touch and hold the home screen, open **Widgets**, and select
   **Partner Doodles**.
6. Send a doodle from either phone. For an immediate check on the receiving phone,
   open the app and tap **Refresh partner’s doodle**. Android also schedules
   automatic background checks, which can run later than the 15-minute interval.

## Use on separate networks

Run one instance of the Node server behind an HTTPS host reachable by both phones.
Set `DATABASE_URL` to a Postgres connection string so pairing and the latest
doodles survive restarts. Without it, the server uses a local file. Both phones
should use the same HTTPS URL.

### Deploy from GitHub on free plans

1. Push the `sketch-race` directory as the root of its own GitHub repository.
2. Create a project on the [Neon Free plan](https://neon.com/docs/introduction/plans).
   Open **Connect** in the Neon dashboard and copy the Postgres connection string,
   including its SSL settings. Treat it like a password.
3. In [Render](https://dashboard.render.com/), create a **Blueprint** and connect
   the GitHub repository. Confirm the included `render.yaml` shows a **Free**
   web service. Paste the Neon connection string into the requested
   `DATABASE_URL` environment variable in Render.
4. Once the service is live, open its HTTPS URL to check that Sketch Race loads.
   Enter that same URL as the server address in Partner Doodles on both phones.
5. Create a new pairing code on the hosted server. If you already paired in the
   local test, clear Partner Doodles app storage on both phones first. This
   removes the old server address and pairing from the phones.

Render Free can take about a minute to wake up after going idle. If the app
times out, open the server's HTTPS address in a browser, wait for Sketch Race
to appear, then try again. The database preserves your pair and latest doodles
when the web service sleeps.

The debug APK works with the hosted HTTPS URL. Your partner can install the same
APK you use. Configure push separately if you want faster background refreshes.

## Enable push-triggered refreshes

1. Create a Firebase project and register an Android app with package ID
   `com.sketchrace.doodle`. Put its `google-services.json` at
   `android-widget/app/google-services.json` and rebuild the APK.
2. Install the optional `firebase-admin` dependency by running `npm install` in
   `sketch-race`. On the server, set `GOOGLE_APPLICATION_CREDENTIALS` to the path to the
   Firebase service account credential file. On Render, upload it as a Secret
   File and use the secret file's path. Keep the credential outside this repo.
3. Open the rebuilt app on both phones so they register their push tokens. When a
   doodle is sent, Firebase Cloud Messaging signals the recipient app to fetch it
   and refresh the widget. Android can delay background refreshes in battery-saving
   modes.

The push message contains a refresh signal. The device fetches the doodle from
the service using its private pairing token.
