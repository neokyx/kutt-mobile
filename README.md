# Kutt Mobile

Client Android non officiel pour [Kutt](https://github.com/thedevs-network/kutt), le raccourcisseur de liens libre. Il fonctionne avec kutt.to et avec les serveurs auto-hébergés (API v2). Android 8 ou plus récent.

Project:
https://github.com/thedevs-network/kutt

## Captures d'écran

| Raccourcir | Options | Visites |
|:---:|:---:|:---:|
| <img src="fastlane/metadata/android/fr-FR/images/phoneScreenshots/1.png" width="240" alt="Lien court créé et copié, au-dessus de la liste des liens"> | <img src="fastlane/metadata/android/fr-FR/images/phoneScreenshots/2.png" width="240" alt="Options d'un nouveau lien : adresse courte, expiration, mot de passe et description"> | <img src="fastlane/metadata/android/fr-FR/images/phoneScreenshots/3.png" width="240" alt="Graphique des visites sur 30 jours, sources et pays"> |

| QR code | Connexion | Thème sombre |
|:---:|:---:|:---:|
| <img src="fastlane/metadata/android/fr-FR/images/phoneScreenshots/4.png" width="240" alt="QR code d'un lien court, avec un bouton pour partager l'image"> | <img src="fastlane/metadata/android/fr-FR/images/phoneScreenshots/5.png" width="240" alt="Écran de connexion avec l'adresse du serveur et la clé API"> | <img src="fastlane/metadata/android/fr-FR/images/phoneScreenshots/6.png" width="240" alt="Liste des liens en thème sombre"> |

Les liens et les chiffres affichés sont fictifs.

## Installer

### Avec F-Droid

Kutt Mobile a son propre dépôt F-Droid. Une fois ce dépôt ajouté, F-Droid propose l'app et ses mises à jour.

1. Installez [F-Droid](https://f-droid.org) si vous ne l'avez pas.
2. Sur votre téléphone, ouvrez **[neokyx.github.io/kutt-mobile](https://neokyx.github.io/kutt-mobile/)** et touchez **Ajouter le dépôt à F-Droid**.
3. Confirmez l'ajout dans F-Droid, puis cherchez « Kutt Mobile » et installez l'app.

Si le bouton ne fait rien, ajoutez le dépôt à la main : dans F-Droid, ouvrez **Paramètres**, puis **Dépôts**, touchez **+** et collez cette adresse :

```
https://neokyx.github.io/kutt-mobile/fdroid/repo?fingerprint=081016704726A5E8678AD3494B82797BBF0E3276F05ED471E01E9DB8878D0C62
```

La fin de l'adresse est l'empreinte de la clé du dépôt. Elle permet à F-Droid de vérifier que les fichiers viennent bien d'ici.

### Avec l'APK

Téléchargez l'APK depuis la [dernière version publiée](https://github.com/neokyx/kutt-mobile/releases/latest) et ouvrez-le. Android vous demandera d'autoriser l'installation. L'APK est le même que dans le dépôt F-Droid : vous pouvez passer de l'un à l'autre sans réinstaller.

## Ce que fait l'app

- Raccourcir une adresse collée, ou envoyée depuis une autre app avec **Partager** ou depuis un texte sélectionné
- Adresse courte personnalisée, domaine, mot de passe, expiration, description, réutilisation d'un lien existant
- Liste des liens avec recherche, défilement continu et dernière liste connue hors ligne
- Statistiques sur 24 heures, 7 jours, 30 jours et 12 mois : sources, pays, navigateurs, systèmes
- QR code à partager en image
- Modification et suppression des liens, gestion des domaines
- Français et anglais, thème clair et sombre

Les fonctions d'administration de Kutt (tous les liens, utilisateurs, bannissements) ne sont pas incluses.

## Connexion

- **Clé API** : à créer dans les réglages de Kutt.
- **E-mail et mot de passe** : l'app récupère la clé API du compte, ou en crée une s'il n'y en a pas. Le mot de passe n'est pas enregistré.

La clé est chiffrée avec le Keystore d'Android, exclue des sauvegardes et jamais transmise à l'interface web embarquée. Elle n'est envoyée qu'au serveur choisi, même s'il redirige ailleurs.

Pour l'auto-hébergement, l'app accepte le HTTP simple (avec un avertissement) et les autorités de certification ajoutées par l'utilisateur dans Android. Pour l'interdire, modifiez `app/src/main/res/xml/network_security.xml`.

## Compiler

### Avec Android Studio ou Gradle

```sh
./gradlew assembleRelease
```

Cette voie n'a pas encore été essayée : le projet a été compilé avec le script ci-dessous.

### Sans le SDK de Google (Debian ou Ubuntu 24.04)

```sh
sudo apt install openjdk-21-jdk-headless aapt apksigner zipalign dalvik-exchange android-framework-res
ANDROID_JAR=/chemin/vers/android.jar tools/build.sh
```

`ANDROID_JAR` est l'API d'Android 16 ; l'en-tête du script dit où la trouver. L'APK arrive dans `build/`.

### Signature

`signing/` contient la clé qui a signé l'APK livré, avec son mot de passe. Gardez-en une copie : Android refuse une mise à jour signée par une autre clé. Ne la publiez pas (`signing/` est dans `.gitignore`).

Pour en créer une autre :

```sh
keytool -genkeypair -storetype PKCS12 -keystore signing/release.keystore -alias kuttmobile \
        -keyalg RSA -keysize 3072 -validity 10950
printf 'storeFile=release.keystore\nstorePassword=…\nkeyAlias=kuttmobile\n' > signing/keystore.properties
```

La version se change dans `version.properties`.

## Politique de confidentialité

Le texte, en français et en anglais, est dans `app/src/main/assets/js/privacy.js`. L'app l'affiche depuis l'écran de connexion et les réglages. Après une modification, changez la date et régénérez la page web à héberger :

```sh
node tools/make-privacy.mjs   # écrit docs/confidentialite.html
```

Le texte doit suivre le code : toute nouvelle donnée traitée par l'app doit y figurer.

## Publier une version

1. Changer `versionCode` et `versionName` dans `version.properties`.
2. Ajouter les nouveautés dans `fastlane/metadata/android/{en-US,fr-FR}/changelogs/<versionCode>.txt` (500 caractères au plus).
3. Valider, puis poser une étiquette `v<versionName>`, par exemple `v1.0.0`. F-Droid repère les nouvelles versions grâce à elle.

Les textes et les images de la fiche F-Droid sont dans `fastlane/metadata/android`.

## Développer l'interface

`tools/dev.sh` sert l'interface sur http://127.0.0.1:8090, à ouvrir dans un navigateur, avec le vrai code réseau de l'app. Il faut un serveur Kutt accessible, `openjdk-21-jdk-headless` et `libandroid-json-java`.

## Organisation

| Dossier | Contenu |
|---|---|
| `app/src/main/java` | Partie Android : `KuttApi` (API), `KeyVault` (clé chiffrée), `MainActivity` (écran, partage, presse-papiers), `ImageProvider` (partage du QR code) |
| `app/src/main/assets` | Interface en HTML, CSS et JavaScript, sans framework ni étape de compilation |
| `tools` | Compilation sans Gradle, serveur de développement, génération des icônes |

L'interface tourne dans une WebView qui n'a aucun accès au réseau : tous les appels passent par `KuttApi`.

## Versions d'Android

L'app s'installe sur Android 8 et plus récent, et vise Android 16 (API 36).

- **Android 13 et plus** : le bouton Retour passe par `OnBackInvokedCallback`, enregistré seulement quand l'interface a quelque chose à fermer (`nav.js`, `watchBack`). Depuis l'accueil, le système gère donc lui-même le geste. La langue de l'app se règle aussi dans les réglages d'Android (`res/xml/locales.xml`).
- **Android 15 et plus** : l'interface dessine sous les barres système et gère elle-même les marges, l'encoche et le clavier (`applyInsets`).
- **Android 8 à 12** : `onBackPressed` reste utilisé.

## Style

Les couleurs, la police et les formes s'inspirent de l'app web de Kutt (`static/css/styles.css`). Les bleus et les gris sont plus foncés pour rester lisibles. Les couleurs `--ground` d'`app.css` sont répétées dans `res/values*/colors.xml` et dans `MainActivity.setBars`.

## Limites de l'API Kutt

- Une description ou une date d'expiration peut être remplacée, pas effacée.
- Un `PATCH` sans champ `password` retire le mot de passe du lien. L'app envoie `••••••••` pour le conserver, comme le fait l'interface web.

## Licences

Code sous licence MIT. Police Nunito (OFL 1.1), icônes Lucide (ISC), qrcode-generator de Kazuhiko Arase (MIT) : textes dans `app/src/main/assets/licenses` et en tête de `qrcode.js`. Kutt est un projet indépendant, sous licence MIT.
