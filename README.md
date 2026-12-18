# Takalot

![Takalot – Maintenance Service Marketplace (illustrative cover)](docs/takalot-banner.png)

**A maintenance marketplace where customers describe a repair, compare bids and choose a technician.**

[Architecture](#system-architecture) · [Screenshots](#application-screenshots) · [Run locally](#installation-and-usage) · [GitHub Actions](https://github.com/AhmdBdarnh/Takalot/actions/workflows/ci.yml)

## Project Overview

A customer with a loose door handle may know what needs fixing without knowing whom to call. Takalot lets them post the issue once and reach technicians who offer that service. Customers can use a photo to get a category suggestion or choose a category themselves.

Technicians see matching requests in their work queue and respond with a price and comments. The customer compares the offers in one place. When they choose a bid, Takalot records the decision and closes the competing bids together.

## Key Features

| Customer dashboard | Technician dashboard |
| --- | --- |
| Browse repair categories and start a request | Track assigned open requests, accepted bids and recent offers |
| Attach an image, review the AI suggestion and describe the problem | Search assigned requests by customer name and inspect issue details |
| Edit or delete pending requests | Submit, revise or withdraw pending offers |
| Receive live offer notifications and accept or reject bids | Receive live alerts when a new request matches a service category |

Both roles sign in with a username and password. The server uses the authenticated session, request ownership and technician assignments to decide which actions are allowed.

## How the System Works

1. **Describe the issue.** Express renders the request form with EJS. When a customer selects a photo, browser JavaScript posts it to `/api/upload-image`. Express forwards the image to Flask and returns the suggested category.
2. **Confirm the category.** The customer accepts the suggestion or selects another service. The form submits the description, chosen category and optional photo to `POST /home/request`. Uploading a photo for classification alone does not create a request.
3. **Match technicians.** Express saves the request and creates an assignment for each technician whose registered categories include the chosen service. Socket.IO sends `newRequest` to connected matches. Newly registered technicians also receive assignments for matching open requests.
4. **Compare bids.** An assigned technician submits a price and comments. Express checks that the request is pending and the technician has no existing bid. After saving the offer, it sends `newOffer` to the customer.
5. **Choose a technician.** The customer can reject one bid and keep the request open, or accept one bid. Acceptance approves the request and winning offer and rejects all remaining pending offers in a single MongoDB transaction.

## System Architecture

```mermaid
flowchart TB
    C["Customer browser"]
    T["Technician browser"]
    subgraph Stack["Docker Compose"]
        W["Node.js and Express<br/>EJS views and Socket.IO"]
        D[("MongoDB<br/>Application data and sessions")]
        F["Flask and Gunicorn<br/>POST /predict"]
        M["TensorFlow / Keras<br/>HDF5 model"]
        W <-->|Mongoose and connect-mongo| D
        W -->|Multipart image| F
        F -->|JSON category| W
        F -->|Inference| M
    end
    C <-->|HTML, forms and live events| W
    T <-->|HTML, forms and live events| W
    W -. Optional request email .-> S["SendGrid"]
```

[Express](web/app.js) is the only service exposed to the browser. It handles sessions, renders pages and coordinates writes. The [Flask service](classifier/app.py) loads the model at startup and processes images without accessing MongoDB. [Compose](compose.yaml) waits for MongoDB and the classifier to become healthy before starting the web service.

## Image Classification

The internal Flask REST endpoint `POST /predict` accepts a multipart field named `image`. Pillow decodes JPEG, PNG or WebP, converts the image to RGB and resizes it to **96 × 96** pixels. NumPy scales the pixels to the range 0–1 and adds a batch dimension. TensorFlow runs the [original Keras model](classifier/model/best_model.hdf5) and returns the label with the highest of three finite scores.

| Service shown to customers | Classifier label | Stored category |
| --- | --- | --- |
| Pipe services | `pip` | `pip` |
| Door handle repair | `handel_door` | `door handlers` |
| Power socket services | `power_socket` | `power socket` |

The [request form](web/views/Helpseeker-requestform.ejs) maps the original labels to marketplace categories. The model always selects a supported class for a valid prediction, even for unrelated images. Accuracy has not been evaluated on a labeled test set. Customers can override a suggestion or choose manually if inference fails.

## Technology Stack

| Layer | Technologies |
| --- | --- |
| Browser | Server-rendered EJS, JavaScript, Bootstrap 5, Bootstrap Icons |
| Web service | Node.js 24, Express 5, Socket.IO, Multer, Sharp |
| Inference | Python 3.12, Flask, Gunicorn, TensorFlow CPU 2.20, Keras, Pillow, NumPy |
| Persistence | MongoDB 8, Mongoose, express-session, connect-mongo |
| Delivery and testing | Docker Compose, GitHub Actions, Node test runner, Python unittest, Playwright |

## Database Architecture

The [Mongoose models](web/module/) separate **eligibility** from **bidding**. A technician can be assigned a request without having submitted an offer.

| Record | Purpose |
| --- | --- |
| `User` and `Technical` | Customer and technician accounts. Technicians also store service categories, experience and qualifications. |
| `Request` | Customer ID, category, details, status and optional embedded image. |
| `TechRequest` | Links a technician to a matching request. A unique compound index prevents duplicate assignments. |
| `Offer` | Links a technician and request to a bid, comments and status. A second unique index permits one offer per pair. |
| `sessions` | MongoDB-backed login sessions with expiration. |

[Marketplace transactions](web/marketplace.js) keep related records consistent. Changing a pending request’s category rebuilds its assignments and is blocked once offers exist. Deleting a pending request removes its assignments and bids. If two acceptance attempts race, both touch the same request document. The losing transaction sees the resolved state and returns HTTP 409.

## Application Screenshots

These Chrome captures use demo accounts. The example follows a loose kitchen door handle from request to accepted bid. The customer selected the correct category manually after uploading a sample icon.

| Customer dashboard | Request form |
| --- | --- |
| [![Customer dashboard with three repair categories](docs/customer.png)](docs/customer.png) | [![Customer selecting door handle repair and describing the sticking latch](docs/request.png)](docs/request.png) |

| Technician submits a bid | Customer compares two offers |
| --- | --- |
| [![Technician entering a bid and a proposed visit time](docs/bid.png)](docs/bid.png) | [![Customer reviewing two pending bids with accept and reject controls](docs/compare.png)](docs/compare.png) |

| Customer sees the decision | Technician reviews accepted work |
| --- | --- |
| [![Approved and rejected bids for the same repair](docs/decision.png)](docs/decision.png) | [![Technician dashboard with accepted bid value and recent offers](docs/technician.png)](docs/technician.png) |

## Security and Reliability

- **Accounts and sessions.** [Password handling](web/security/passwords.js) uses salted scrypt hashes and timing-safe comparison. Login rotates the session ID. Cookies are HTTP-only and SameSite=Lax, with Secure enabled in production.
- **Browser requests.** Express checks the Origin header on writes, applies rate limits to authentication and uploads, and uses Helmet with a nonce-based script policy.
- **Live events.** [Socket.IO](web/io.js) derives room membership from the server session. Logout disconnects that session’s sockets. Notifications are transient. Request and offer lists retain the saved state.
- **Images.** The web service limits uploads to 5 MiB. The classifier and request storage paths enforce a 12-million-pixel limit. Sharp decodes and re-encodes stored photos as JPEG.
- **Deployment.** The local stack uses a single-node replica set for transactions and a database-scoped application account. It provides no database failover. Only the web port is bound to host loopback.

## Testing and CI/CD

[GitHub Actions](.github/workflows/ci.yml) runs on pushes and pull requests. It audits npm packages, runs the [web tests](web/tests/), starts the Compose stack, checks [classifier inference and input validation](classifier/tests.py), audits installed Python dependencies and runs the [browser workflow](e2e/workflow.cjs). The workflow ends by removing the test stack and its volumes. Deployment is manual.

The browser test uses separate sessions for two customers and three technicians. It checks matching, notification isolation, invalid uploads, unauthorized actions, concurrent acceptance and logout. See the [validation report](docs/VALIDATION.md) for observed results and limitations.

## Installation and Usage

Install Docker with Compose v2 or later. Run these commands in PowerShell from the repository root. The first block creates local secrets for a **fresh database**. Keep an existing `.env` when restarting a previously initialized volume.

```powershell
if (!(Test-Path .env)) {
  'MONGO_ROOT_PASSWORD','MONGO_PASSWORD','SESSION_SECRET' |
    ForEach-Object { "$_=" + [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N') } |
    Set-Content .env -Encoding ascii
}
docker compose up --build -d --wait
docker compose ps
```

Open [http://localhost:8000](http://localhost:8000) using that exact origin. Register a technician in one browser and a customer in a private window. Use an 8–128 character password and a phone number with 7–15 digits. Create a request in the technician’s category, submit a bid from the technician window and accept it from the customer window.

Use synthetic contact details and photos. Matched technicians can see request details and customer contact information. Leave the optional SendGrid values in [the environment template](.env.example) unset for local testing.

### Run the checks locally

Use Node.js 24 and npm with a running, disposable Compose stack. The browser workflow creates test records.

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

Use `docker compose logs -f web classifier` to inspect startup and `docker compose down` to stop the stack while retaining the database volume.

## Contributors

The original Takalot academic project team included the following members.

- Ahmad Badarne
- Ibraheem Aboraya
- Ameen Masharqa

### Source history and licensing

- [Takalot web application](https://github.com/AhmdBdarnh/Takalot-Project-LastVersion)
- [Takalot image classifier](https://github.com/AhmdBdarnh/Takalot-Project-Image-Processing)

GitHub records [Ahmad Badarne (@AhmdBdarnh)](https://github.com/AhmdBdarnh) as the author of all three source commits. This combined repository starts from a reviewed snapshot. The original commit records remain in their respective repositories.

| Component | Original commits |
| --- | --- |
| Express application | [Deployment preparation](https://github.com/AhmdBdarnh/Takalot-Project-LastVersion/commit/5f76f5ff996f3ddb1b39cff541c4b53b747733a6) and [homepage routing](https://github.com/AhmdBdarnh/Takalot-Project-LastVersion/commit/15c97fcb713023b4b8336d7d69edfbc1aad985c9) |
| Image classifier | [Initial image processing project](https://github.com/AhmdBdarnh/Takalot-Project-Image-Processing/commit/898f5f297ef230fd1868b512ce42a1451703f247) |

The original [web package manifest](https://github.com/AhmdBdarnh/Takalot-Project-LastVersion/blob/15c97fcb713023b4b8336d7d69edfbc1aad985c9/package.json) declares ISC. Neither repository has a top-level license file, and the classifier and model have no verified redistribution grant. The UI uses [NiceAdmin by BootstrapMade](https://bootstrapmade.com/nice-admin-bootstrap-admin-html-template/). Review [BootstrapMade licensing terms](https://bootstrapmade.com/license/) for restrictions on redistribution. Retain all original credits. Confirm rights for the code, model, template and images before redistribution. This repository grants no additional license.
