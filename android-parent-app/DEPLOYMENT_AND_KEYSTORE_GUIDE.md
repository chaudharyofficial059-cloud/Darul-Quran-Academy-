# Darul Quran Academy — Parent Android App Deployment & Keystore Guide

## 1. Free Public HTTPS Deployment (No Custom Domain Required)

### Option A (Full-Stack: Frontend Portals + Express `/api/*` Backend Together on Cloud Run)
Deploying to Google Cloud Run gives a free public `*.run.app` HTTPS URL with zero login wall and full support for Razorpay, Zoom, and file uploads:

```bash
gcloud auth login
gcloud config set project stately-alcove-tdrm3
gcloud run deploy darul-quran-academy \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated
```

Once deployed, Cloud Run prints your public HTTPS URL (for example `https://darul-quran-academy-xxxx-el.a.run.app`):
- Parent Portal (Android TWA): `https://<your-service-url>/parent`
- Student Portal (Chrome Browser): `https://<your-service-url>/student`
- Teacher Portal (Direct URL): `https://<your-service-url>/teacher`
- Admin Portal (Direct URL): `https://<your-service-url>/admin`

### Option B (Free Firebase Hosting URL: `https://stately-alcove-tdrm3.web.app`)
`firebase.json` is preconfigured with SPA rewrites (`/parent`, `/student`, `/teacher`, `/admin` -> `/index.html`) and headers for `/.well-known/assetlinks.json` and `/downloads/*.{apk,aab}`:

```bash
npm run build
firebase login
firebase deploy --only hosting,firestore:rules --project stately-alcove-tdrm3
```

*(Note: Because the Razorpay/Zoom/Upload Express endpoints run in `server.ts`, connect Cloud Run or Cloud Functions to handle `/api/*` if deploying production payments behind Firebase Hosting.)*

## 2. Create & Back Up Your Permanent Signing Keystore

Never rely on temporary container keys for Google Play Store releases. Generate your permanent upload keystore on your own computer:

```bash
cd android-parent-app
chmod +x scripts/create-upload-keystore.sh scripts/build-release.sh
./scripts/create-upload-keystore.sh ~/dqa-keys/dqa-parent-upload.jks dqa-parent
```

Back up `~/dqa-keys/dqa-parent-upload.jks` and its password in at least **two** secure locations (for example, an encrypted cloud vault/password manager + an offline USB drive).

## 3. Rebuild AAB & APK for Your Final Public URL

```bash
PARENT_PORTAL_URL="https://<your-public-https-domain>/parent" \
DQA_KEYSTORE_PATH="$HOME/dqa-keys/dqa-parent-upload.jks" \
DQA_KEYSTORE_PASS="<your-keystore-password>" \
./scripts/build-release.sh
```

## 4. Update `assetlinks.json` After Play Console Upload
In **Google Play Console -> Release -> Setup -> App integrity -> App signing key certificate**, copy the **SHA-256 certificate fingerprint** and add it to:
- `public/.well-known/assetlinks.json` (and redeploy), OR
- Cloud Run environment variable `DQA_ASSETLINKS_SHA256`.
