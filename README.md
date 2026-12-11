# PlanSport (VeloxLog) — Déploiement GitHub + Docker sur NAS Synology

Application Next.js (App Router) + SQLite local (`better-sqlite3`) prête pour **GitHub Container Registry (GHCR)** et **Synology Container Manager**.

---

## 1. Initialiser et pousser sur GitHub

Depuis le dossier `veloxlog` sur votre PC :

```powershell
cd c:\Users\crleo\Python\app_planning\veloxlog
git init -b main
git add .
git commit -m "Initial commit: PlanSport prêt pour Docker & Synology"
```

1. Créez un dépôt vide sur GitHub (ex. `plansport`) **sans** README ni `.gitignore`.
2. Liez le dépôt local et poussez :

```powershell
git remote add origin https://github.com/<VOTRE_USER>/<VOTRE_REPO>.git
git push -u origin main
```

> Les fichiers sensibles (`.env.local`, `data/training.db*`) sont automatiquement exclus par `.gitignore`.

---

## 2. Build automatique de l'image Docker (GitHub Actions → GHCR)

Dès le `git push` sur `main`, le workflow `.github/workflows/docker-publish.yml` :
- compile l'application Next.js en mode `standalone` ;
- construit une image **multi-architecture** (`linux/amd64` + `linux/arm64`, compatible avec tous les NAS Synology Intel/AMD et ARM) ;
- publie l'image sur `ghcr.io/<votre_user>/<votre_repo>:latest`.

### Visibilité du package GHCR
- **Option simple (recommandée pour usage perso si image sans secrets)** : sur GitHub, allez dans votre profil → **Packages** → `plansport` → **Package settings** → *Change visibility* → **Public** (aucun secret n'est dans l'image, les clés restent dans le `.env` du Synology).
- **Option privée** : générez un *Personal Access Token (classic)* avec le scope `read:packages` et ajoutez le registre `ghcr.io` dans Synology Container Manager → **Registre**.

---

## 3. Déployer sur Synology (Container Manager)

1. Dans **File Station** sur le Synology, créez le dossier :
   `/volume1/docker/plansport`
   et un sous-dossier :
   `/volume1/docker/plansport/data`
2. *(Optionnel — migrer vos séances existantes)* : copiez votre fichier local `veloxlog/data/training.db` dans `/volume1/docker/plansport/data/training.db`.
   *(Si le dossier `data` est vide, le conteneur crée automatiquement la base SQLite et initialise le profil + la bibliothèque d'exercices au premier démarrage.)*
3. Copiez `.env.example` en `.env` dans `/volume1/docker/plansport/.env` et renseignez vos vraies clés (`VELOX_API_KEY`, `GEMINI_API_KEY`).
4. Copiez `docker-compose.yml` dans `/volume1/docker/plansport/docker-compose.yml` et remplacez `<GITHUB_USER>/<REPO_NAME>` (en minuscules) par votre dépôt GitHub.
5. Ouvrez **Container Manager** → **Projet** → **Créer** :
   - **Nom du projet** : `plansport`
   - **Chemin** : `/volume1/docker/plansport`
   - **Source** : *Utiliser le fichier docker-compose.yml existant*
   - Validez et démarrez le projet.

L'application tourne alors **H24** (`restart: unless-stopped`, même après une coupure de courant ou un redémarrage du NAS) et est accessible sur :
- **Wi-Fi maison** : `http://<IP_DU_SYNOLOGY>:3000`
- **Hors de chez vous (4G/5G sur iPhone, recommandé)** : installez le paquet **Tailscale** sur votre Synology (Centre de paquets) et l'app **Tailscale** sur votre iPhone (gratuit, aucun port à ouvrir sur la box). Votre application et votre Raccourci iOS seront joignables partout via `http://<IP_TAILSCALE_SYNOLOGY>:3000` (ou via le *Reverse Proxy HTTPS Synology* dans *Panneau de configuration → Portail de connexion → Avancé → Proxy inversé* pour installer la PWA sur l'écran d'accueil iPhone).

### Raccourci iOS pointant vers le Synology H24
Dans votre Raccourci iPhone (`POST` sur `/api/import`), remplacez simplement l'IP de votre PC par celle du NAS :
- URL : `http://<IP_DU_SYNOLOGY_OU_TAILSCALE>:3000/api/import`
- En-tête : `x-api-key: <votre VELOX_API_KEY>`
- Corps : `Formulaire` → champ Fichier `file` = `Entrée du raccourci`

---

## 4. Mettre à jour l'application après une modification

1. Sur votre PC : `git add . && git commit -m "..." && git push`
2. Attendez la fin du workflow GitHub Actions (~2–3 min).
3. Sur le Synology : **Container Manager → Projet → `plansport` → Action → Générer / Mettre à jour** (ou `docker compose pull && docker compose up -d`). Vos données dans `/volume1/docker/plansport/data` sont conservées intactes.
