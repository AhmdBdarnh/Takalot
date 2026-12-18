# Takalot – Maintenance Service Marketplace

A full-stack academic maintenance marketplace connecting people who need repairs with technicians who can submit offers. Customers can upload an issue photo to receive a suggested service category from a separate TensorFlow inference service, or choose the category manually.

## Features

- Customer and technician registration and session-based login.
- Maintenance requests with optional images and service-category selection.
- Category-based technician matching, offer submission, and customer approval.
- Socket.IO notifications for authenticated users.
- Flask inference API using the original trained image model (pipe, door handle, power socket).
- MongoDB persistence for application records and sessions.

## Architecture

```mermaid
flowchart LR
    Browser["Customer / technician browser"] <-->|HTML / forms / Socket.IO| Web["Express + EJS"]
    Web <-->|Mongoose + session store| DB[("MongoDB")]
    Web -->|Multipart image| Classifier["Flask inference API"]
    Classifier -->|Load weights| Model["TensorFlow HDF5 model"]
    Classifier -->|Suggested category| Web
    Web -. Optional email .-> SendGrid["SendGrid"]
```

| Component | Technologies |
| --- | --- |
| Web app | Node.js 24, Express, EJS, JavaScript, Bootstrap |
| Data | MongoDB, Mongoose, connect-mongo |
| Events | Socket.IO |
| Image classification | Python 3.12, Flask, TensorFlow/Keras, Pillow |
| Infrastructure | Docker Compose, GitHub Actions |

## Request lifecycle

```mermaid
sequenceDiagram
    participant C as Customer
    participant W as Express
    participant F as Flask and TensorFlow
    participant M as MongoDB
    participant T as Technician
    opt Photo suggestion
        C->>W: Upload image
        W->>F: POST /predict
        F-->>W: Predicted label
        W-->>C: Suggested service category
    end
    C->>W: Submit chosen category and details
    W->>M: Save request and assignments
    W-->>T: newRequest
    T->>W: Submit bid and comments
    W->>M: Check assignment and save offer
    W-->>C: newOffer
    C->>W: Accept one offer
    W->>M: Approve request and winner, reject remaining pending bids in one transaction
```

Notifications are live while authenticated pages are connected. Revisit the request or offer list for persistent state. A customer can edit or delete a pending request. Changing category requires that no offers exist. Technicians can update or withdraw pending bids.

## Screenshots

Captured in Chrome using synthetic accounts and a bundled sample photo.

![Customer dashboard](docs/customer.png)

![Customer offer decisions](docs/offers.png)

## Repository layout

```text
web/          Express application, views, static assets and web tests
classifier/   Flask API, original trained model, classifier tests
e2e/          Playwright browser and HTTP acceptance checks
compose.yaml  Local three-service stack
mongo-init.js Restricted application account for a new MongoDB volume
docs/         Validation and remaining acceptance checks
```

## Run locally

Requirements: Docker Desktop with Docker Compose and access to the base images and package registries.

In PowerShell, from the repository root, create a local configuration (run this only once; changing the database password without recreating its volume will break the existing login):

```powershell
if (Test-Path .env) { throw 'Keep the existing .env' }
$root = [guid]::NewGuid().ToString('N')
$mongo = [guid]::NewGuid().ToString('N')
$session = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
"MONGO_ROOT_PASSWORD=$root", "MONGO_PASSWORD=$mongo", "SESSION_SECRET=$session" | Set-Content .env -Encoding ascii
docker compose up --build -d --wait
docker compose ps
```

Use the exact origin http://localhost:8000 once the three services are healthy. Only the web service is published to the host, on loopback. Use separate browsers or a private window for the two roles. Register a test technician and customer. Choose matching categories. Use only synthetic contact details and photos during testing. Email is disabled without both optional SendGrid variables.

```powershell
docker compose logs -f web classifier
docker compose down
```

MongoDB runs as a single-node replica set for transactions. The web service uses a read/write account limited to the takalot database. The database volume is retained by default. Use a fresh database for this version; legacy plaintext-password accounts need an explicit reset/migration before use.

The root `.env` provides Compose variables. Keep separate random hexadecimal database passwords and a session secret of at least 32 characters. Use a 7–15 digit phone number and an 8–128 character password for registration. The local stack expects HTTP on loopback. A separate production deployment requires HTTPS, an exact `APP_ORIGIN`, a replica-set `MONGO_URI`, `PYTHON_API_URL`, and `SESSION_SECRET`. Set `TRUST_PROXY=1` only behind a single trusted proxy.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/health` (web) | Reports MongoDB connection state |
| POST | `/api/upload-image` (web) | Authenticated customer image classification |
| GET | `/health` (classifier, internal) | Model service readiness |
| POST | `/predict` (classifier, internal) | Multipart image, field `image`; returns `{"category":"pip"}` or another supported label |

The classifier suggests a category; it does not diagnose a safety issue or guarantee a correct classification.

## Tests

Run from the repository root with Node.js 24, npm, and a healthy Compose stack. Use a disposable database and leave SendGrid disabled. The browser test creates synthetic records.

```powershell
npm.cmd ci --prefix web
npm.cmd test --prefix web
npm.cmd audit --prefix web
docker compose exec -T classifier python -m unittest tests -v
docker compose exec -T classifier pip check
npm.cmd ci --prefix e2e
npm.cmd audit --prefix e2e
.\e2e\node_modules\.bin\playwright-core.cmd install chromium
node e2e/workflow.cjs
```

To use installed Chrome instead of downloading Chromium, set `$env:CHROME_CHANNEL='chrome'` before running the workflow. Set `$env:CAPTURE='1'` to refresh the two screenshots. The [CI workflow](.github/workflows/ci.yml) also audits packages installed in the classifier container. See [validation results](docs/VALIDATION.md).

## Security

Express uses salted scrypt hashes, MongoDB-backed sessions, HTTP-only SameSite cookies, session rotation, and POST logout. State-changing requests require a matching Origin header. Socket.IO derives room membership from the authenticated session. The browser receives a nonce-based script policy. Customer uploads are limited to 5 MiB and 12 million pixels. The request handler decodes and re-encodes stored images as JPEG. The classifier accepts JPEG, PNG and WebP. Images and contact information may be visible to matched technicians. Use synthetic data only for demos.

## Contributors

The original Takalot academic project team included the following members.

- Ahmad Badarne
- Ibraheem Aboraya
- Ameen Masharqa

## Original project

This repository combines the original team project and its image-processing service:

- [Takalot web application](https://github.com/AhmdBdarnh/Takalot-Project-LastVersion)
- [Takalot image classifier](https://github.com/AhmdBdarnh/Takalot-Project-Image-Processing)

### Source attribution

GitHub records [Ahmad Badarne (@AhmdBdarnh)](https://github.com/AhmdBdarnh) as the author of all three source commits. This combined repository starts from a reviewed snapshot. The original commit records remain in their respective repositories.

| Component | Original commits |
| --- | --- |
| Express application | [Deployment preparation](https://github.com/AhmdBdarnh/Takalot-Project-LastVersion/commit/5f76f5ff996f3ddb1b39cff541c4b53b747733a6) and [homepage routing](https://github.com/AhmdBdarnh/Takalot-Project-LastVersion/commit/15c97fcb713023b4b8336d7d69edfbc1aad985c9) |
| Image classifier | [Initial image processing project](https://github.com/AhmdBdarnh/Takalot-Project-Image-Processing/commit/898f5f297ef230fd1868b512ce42a1451703f247) |

The original [web package manifest](https://github.com/AhmdBdarnh/Takalot-Project-LastVersion/blob/15c97fcb713023b4b8336d7d69edfbc1aad985c9/package.json) declares ISC. Neither repository has a top-level license file, and the classifier and model have no verified redistribution grant. The UI uses [NiceAdmin by BootstrapMade](https://bootstrapmade.com/nice-admin-bootstrap-admin-html-template/). Review [BootstrapMade?s terms](https://bootstrapmade.com/license/) for restrictions on redistribution. Retain all original credits. Confirm rights for the code, model, template and images before redistribution. This repository grants no additional license.
