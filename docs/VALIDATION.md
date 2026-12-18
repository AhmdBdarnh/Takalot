# Takalot validation report

Local review on 18 December 2026 in the supplied combined working copy. The source notes identify the web revision as `15c97fc` and the classifier revision as `898f5f2`. The original Git histories were absent. No changes were made to either upstream repository.

## Results

| Check | Observed outcome |
| --- | --- |
| Compose | All three services healthy on Docker Desktop. MongoDB 8 initialized a single-node replica set. Express used a database-scoped account. Gunicorn served Flask with the TensorFlow model loaded. |
| Web tests | 4/4 passed in the Node 24 image, covering scrypt, rejection of plaintext, socket identity and unauthenticated uploads. |
| Classifier tests | 5/5 passed in Python 3.12 with TensorFlow CPU 2.20.0. Health, real model inference, missing, invalid and oversized input were exercised. |
| Browser and HTTP workflow | Passed in headless Chrome with two customer sessions and three technician sessions. See below. |
| Dependency checks | npm audit reported zero vulnerabilities for web and e2e. pip check passed. pip-audit reported no known vulnerabilities against a freeze of the upgraded classifier environment. Results apply to the tested versions and advisory data. |
| Repository checks | Gitleaks found no leaks in the exported Git index. A separate byte-pattern check covered the model and other candidate files. A separate scan of the excluded files flagged a Quill SHORTKEY export. Inspection confirmed it was a JavaScript assignment, a false positive. Git ignore checks excluded the local environment and tool directories. |
| CI | The GitHub Actions workflow passed local actionlint validation. See the [hosted workflow runs](https://github.com/AhmdBdarnh/Takalot/actions/workflows/ci.yml) for current results. |

## Browser evidence

The [workflow](../e2e/workflow.cjs) registered and logged in all five accounts using browser forms. It submitted a manual request, checked HTML escaping, changed category, then deleted the request. It rejected a fake PNG on both upload paths.

The browser uploaded [the bundled sample JPEG](../web/public/img/card.jpg) through Express to the actual classifier. The model returned `power_socket`. The image shows a beverage, so this is evidence of inference and integration only. The model picks one of three labels even for unrelated images. No labeled accuracy or confidence evaluation was performed.

Two assigned technicians received access and submitted bids. The excluded technician received no new-request notification and could not submit a bid or change someone else's offer. The customer received both new-offer events. A technician edited a pending offer. The other customer saw no offer notifications and could not accept an offer or delete a request belonging to the first customer.

Duplicate bidding returned 409. Two simultaneous acceptance attempts returned 302 and 409. The customer page then showed one approved and one rejected bid. A failed password left the guest unauthenticated. Anonymous and foreign-origin socket handshakes were rejected. Cross-origin and missing-origin state changes were blocked. GET logout returned 404. POST logout disconnected the active socket and protected pages redirected to login.

Screenshots show the [customer dashboard](customer.png) and [resolved offers](offers.png). External HTTPS assets were blocked during capture. No emails were sent.

## Corrections

- Removed the obsolete socket lookup and duplicate unused upload route. Authenticated pages now share a notification client. Logout and replacement login invalidate socket rooms for the old session.
- Required an exact Origin on writes, adjusted Referrer-Policy so same-origin browser forms retain Origin, added a script nonce policy and removed stale third-party script copies.
- Added registration and identifier checks, limited uploads before processing, and decoded and re-encoded attached images. Replaced the placeholder technician profile with session-specific records.
- Made request creation, reassignment, deletion, offer creation and decisions transactional. Acceptance updates the winning offer, request and competing offers together.
- Removed the development watcher dependency chain flagged by npm and upgraded Pillow after pip-audit flagged the previous version. Upgraded Express, EJS, Gunicorn and client packages. The original HDF5 weights were preserved.

## Publication decision

Keep the repository private pending review of original team, model and template redistribution rights. The supplied README linked both projects without an individual contributor roster. No license grant or team names were inferred. The combined repository is private. See the README for the verified source commit records.

Local verification does not cover hosted CI, email delivery, real HTTPS reverse-proxy operation, a full browser matrix, load testing, database failover, legacy account migration or a complete penetration test. The demo uses a single application process and a single database node. Socket notifications are transient. A clean secret scan cannot exclude every private value or verify absent upstream history. Never publish the working directory wholesale or expose the local Compose setup directly to the internet.
