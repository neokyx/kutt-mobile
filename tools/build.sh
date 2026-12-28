#!/bin/sh
# Compile l'APK sans Gradle ni SDK Google, avec les outils Android de Debian/Ubuntu :
#   apt install openjdk-21-jdk-headless aapt apksigner zipalign dalvik-exchange \
#               android-framework-res
# Il faut aussi l'API d'Android 16 : le android.jar du SDK (platforms/android-36), ou le fichier
# android-all 16-robolectric-13921718 de Maven Central (org.robolectric). Indiquez-le dans ANDROID_JAR.
# Résultat : build/kutt-mobile-<version>.apk, signé avec signing/keystore.properties.
set -e
cd "$(dirname "$0")/.."
. ./version.properties

ANDROID_JAR=${ANDROID_JAR:?chemin du android.jar Android 16, voir en tête du script}
FRAMEWORK_RES=${FRAMEWORK_RES:-/usr/share/android-framework-res/framework-res.apk}
SRC=app/src/main
OUT=build/apk
APK=build/kutt-mobile-$versionName.apk

rm -rf "$OUT" && mkdir -p "$OUT/gen" "$OUT/classes"

# 1. Ressources et manifeste (Gradle fournit le nom de paquet lui-même, aapt le veut dans le fichier)
sed 's|<manifest |<manifest package="io.github.neokyx.kuttmobile" |' "$SRC/AndroidManifest.xml" > "$OUT/AndroidManifest.xml"
aapt package -f -m -J "$OUT/gen" -F "$OUT/unsigned.apk" -0 arsc -0 woff2 \
  -M "$OUT/AndroidManifest.xml" -S "$SRC/res" -A "$SRC/assets" -I "$FRAMEWORK_RES" \
  --version-code "$versionCode" --version-name "$versionName" \
  --min-sdk-version "$minSdk" --target-sdk-version "$targetSdk"

# 2. Java, puis bytecode Android
javac -nowarn -Xlint:-options --release 8 -encoding UTF-8 -classpath "$ANDROID_JAR" \
  -d "$OUT/classes" $(find "$SRC/java" "$OUT/gen" -name '*.java')
dalvik-exchange --dex --min-sdk-version="$minSdk" --output="$OUT/classes.dex" "$OUT/classes"
(cd "$OUT" && aapt add unsigned.apk classes.dex >/dev/null)

# 3. Alignement et signature
zipalign -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
if [ -f signing/keystore.properties ]; then
  . ./signing/keystore.properties
  export KS_PASS="$storePassword"
  apksigner sign --ks "signing/$storeFile" --ks-key-alias "$keyAlias" --ks-pass env:KS_PASS \
    --min-sdk-version "$minSdk" --v4-signing-enabled false --out "$APK" "$OUT/aligned.apk"
  apksigner verify --min-sdk-version "$minSdk" "$APK"
  echo "OK : $APK ($(wc -c < "$APK") octets)"
else
  echo "APK non signé : $OUT/aligned.apk (créez signing/keystore.properties, voir README)"
fi
