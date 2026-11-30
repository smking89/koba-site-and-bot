# KOBA Rivals — phone app

The native iPhone and Android app for KOBA Rivals, built with Expo (React Native). It uses the same
KOBA accounts and server as koba.games.

## Run it

```bash
npm install
npx expo start          # scan the QR code with Expo Go, or press a / i for an emulator
```

The app talks to https://koba.games. For a local test server, start Expo with
`EXPO_PUBLIC_API_BASE=http://<your-computer-ip>:8792`.

## Check before shipping

```bash
npx tsc --noEmit
npx expo lint
```

## Build for the stores

iPhone builds are made in the cloud (no Mac needed):

```bash
npx eas-cli@latest build --platform ios
npx eas-cli@latest build --platform android
```

App ids: `games.koba.rivals` on both stores.

## How sign-in works

The app signs in with `X-KOBA-Client: app`, gets a session key back, keeps it in the phone's secure
storage, and sends it as `Authorization: Bearer <key>`. Browsers never receive the key.
