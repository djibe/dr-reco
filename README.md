# Dr Reco

Dr Reco est un logiciel qui vise à assister le médecin généraliste dans l'entretien de son système Microsoft Windows (intégrité du système, stockage ...) ainsi que dans la gestion des paquets Amelipro (cryptolib, composants Assurance maladie, plugin navigateur).

## ⏬ Télécharger la dernière version: [Dr Reco en dernière version](https://github.com/djibe/dr-reco/releases/latest/download/dr-reco.exe)

## Verifications Windows

- Point de restauration système
- Version de Windows (Windows 11 26H2)
- Taille de la mémoire vive (RAM)
- Type de stockage (SSD)
- Firmware BIOS/UEFI (alerte si le BIOS a été publié il y a plus de 2 ans)
- Optimisation TRIM du SSD
- Environnement de récupération Windows (WinRE)
- Vérification des fichiers Windows (sfc, DISM)
- Nettoyage du disque (hors corbeille, fichiers temporaires, dossier Téléchargements et versions précédentes des fichiers)
- Santé du système de fichiers (chkdsk)
- Antivirus activé
- Démarrage rapide de Windows activé
- Ordinateur portable: santé de la batterie
- Réparation automatique de Windows activée (QMR)
- Nettoyage des anciens composants Windows (DISM)
- Compression du système (CompactOS)

## Verifications Ameli

- Version de Cryptolib et mise à jour
- Version des services CNAM et mise à jour
- Détection d'Apicrypt
- Présence de lecteur de carte à puce
- Service Carte à puce (SCardSvr) : démarrage automatique et service démarré (réparation en 1 clic)
- Détection du Bluetooth pour le partage local (Quick Share)
- Version du navigateur
- Extension navigateur pour la lecture de la carte vitale
- Éviter les déconnexions du lecteur CPS  
  Désactivation du délai de mise en veille des hubs USB, de la mise en veille sélective USB et de la gestion de l'alimentation de la liaison USB 3.

<img width="922" height="732" alt="image" src="https://github.com/user-attachments/assets/285359b3-67e6-40b6-ae9c-8e6f7a1812a8">

## Développer

- Installer Git, NPM (ex. [NVM Windows](https://nvm-windows.com/)), [Microsoft C++ Build Tools](https://aka.ms/vs/stable/vs_BuildTools.exe) et [Rust](https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-msvc/rustup-init.exe) (chaîne d'outils **MSVC**)
- `git clone https://github.com/djibe/dr-reco.git`
- `cd dr-reco`
- `npm install`
- Build: `npm run tauri:build:win` (installateur et exécutable portable)
- Build de développement (binaire debug, sans LTO — plus rapide, avec console) : `npm run tauri:build:win:debug` → `src-tauri/target/debug/dr-reco.exe`

## Signer l'exécutable

Les artéfacts (exécutable, MSI, installateur NSIS) sont signés automatiquement
quand un certificat est disponible dans `Cert:\CurrentUser\My` (sujet contenant
« Dr Reco ») ou fourni par les variables d'environnement ci-dessous.

**Certificat de test (développement uniquement)**

- `npm run sign:test-cert` crée un certificat auto-signé, l'approuve sur ce poste
  et exporte sa partie publique dans `src-tauri/target/dr-reco-test.cer`.
- Il n'est reconnu que sur les postes où il est installé : **ne jamais publier un
  exécutable signé avec ce certificat** (Windows affiche « Éditeur inconnu »).

**Certificat réel (OV)**

- `DR_RECO_SIGN_PFX` + `DR_RECO_SIGN_PFX_PASSWORD` : fichier `.pfx` ;
- ou `DR_RECO_SIGN_THUMBPRINT` : certificat installé (jeton matériel, Azure…).
- Horodatage RFC 3161 via `DR_RECO_SIGN_TIMESTAMP_URL`
  (`http://timestamp.digicert.com` par défaut) ; `DR_RECO_SIGN_NO_TIMESTAMP=1`
  pour signer sans horodatage.

**Vérification**

- `npm run verify:sign` contrôle l'exécutable et les installateurs (signature
  présente, valide, horodatée, signataire attendu via `DR_RECO_SIGN_SUBJECT`) et
  écrit `SHA256SUMS.txt` dans `src-tauri/target/release`.
- `npm run tauri:build:win -- -RequireSignature` fait échouer le build si un
  artéfact n'est pas correctement signé : à utiliser avant une publication.
- `-SkipSigning` (ou un build debug) désactive signature et vérification.
