# Android apps

The staff app is installed straight from the site (Settings > Android app), without the Play Store:

- **Break & Barrel**: for everyone with an account, owner to setter. Sign in with your own account. Printing and file downloads are done in a computer browser instead.

## Rebuild
    bash android/build.sh https://your.address

The first build creates `release.keystore` and `keystore.properties`. **Back both up**: updates must be signed with the same key.
