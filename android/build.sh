#!/usr/bin/env bash
# Builds android/dist/BreakAndBarrelMenu.apk with the Android SDK alone (no Gradle). Run from Git Bash.
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-$LOCALAPPDATA/Android/Sdk}"
BT="$SDK/build-tools/35.0.0"
JAR="$SDK/platforms/android-35/android.jar"
JBR="${JAVA_HOME:-/c/Program Files/Android/Android Studio/jbr}"
export JAVA_HOME="$(cygpath -w "$JBR")"
rm -rf build && mkdir -p build/gen build/classes build/dex dist

# the signing key is made once and kept on this computer only; the same key is needed for every update
if [ ! -f release.keystore ]; then
  PASS="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)"
  printf 'storePassword=%s\n' "$PASS" > keystore.properties
  "$JBR/bin/keytool" -genkeypair -keystore release.keystore -alias menu -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$PASS" -keypass "$PASS" -dname "CN=Break and Barrel Menu" >/dev/null 2>&1
fi
PASS="$(sed -n 's/^storePassword=//p' keystore.properties)"

"$BT/aapt2.exe" compile --dir res -o build/res.zip
"$BT/aapt2.exe" link -I "$JAR" --manifest AndroidManifest.xml --java build/gen -o build/base.apk build/res.zip
"$JBR/bin/javac" -source 17 -target 17 -encoding utf-8 -classpath "$JAR" -d build/classes \
  $(find src build/gen -name '*.java') 2>&1 | grep -v "^Note:\|warning" || true
"$BT/d8.bat" --release --min-api 24 --lib "$JAR" --output build/dex $(find build/classes -name '*.class')
cp build/base.apk build/unsigned.apk
( cd build/dex && "$JBR/bin/jar" uf ../unsigned.apk classes.dex )
"$BT/zipalign.exe" -f 4 build/unsigned.apk build/aligned.apk
"$BT/apksigner.bat" sign --ks release.keystore --ks-pass "pass:$PASS" --out dist/BreakAndBarrelMenu.apk build/aligned.apk
"$BT/apksigner.bat" verify dist/BreakAndBarrelMenu.apk
rm -f dist/*.idsig
mkdir -p ../public/downloads && cp dist/BreakAndBarrelMenu.apk ../public/downloads/ # offered in Settings > Android app
echo "built $(pwd)/dist/BreakAndBarrelMenu.apk"
