#!/bin/sh
# Lance l'interface dans un navigateur : http://127.0.0.1:8090
# Il faut un JDK 17+ et l'implémentation Android de org.json
# (Debian/Ubuntu : apt install libandroid-json-java).
set -e
cd "$(dirname "$0")/.."
JSON=${JSON_JAR:-/usr/share/java/com.android.json.jar}
OUT=build/dev
mkdir -p "$OUT"
javac -nowarn -d "$OUT" -cp "$JSON" app/src/main/java/io/github/neokyx/kuttmobile/KuttApi.java tools/DevServer.java
exec java --add-opens java.base/java.net=ALL-UNNAMED -cp "$OUT:$JSON" DevServer app/src/main/assets tools/dev-bridge.js "${1:-8090}"
