# Break & Barrel Menu (Android)

A full-screen app for the **table tablets**. It opens the live table menu, keeps the screen awake, hides the system bars and blocks other sites.

## Install on a tablet
1. In the web app open **Settings > Android app** and scan the code with the tablet (or copy `dist/BreakAndBarrelMenu.apk` over USB).
2. Tap it and allow "install unknown apps" when asked.
3. Open it, enter the shop's sync key once, then choose the table number.

For a tablet guests cannot leave, also switch on Android's **App pinning** (Settings > Security).
To leave the menu: press and hold the logo, then enter a manager PIN.

## Rebuild
    bash android/build.sh

The first build creates `release.keystore` and `keystore.properties`. **Back both up**: updates must be signed with the same key.

## Not for guests' own phones
Every device that has the sync key holds the shop's data. Ordering from a customer's own phone needs a separate, limited public ordering service that does not exist yet.
