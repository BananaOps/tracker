# Tracker website

The landing page and the documentation of Tracker, served by nginx. No third-party request.

- `public/`: the landing page (`index.html`), styles, fonts and images. `{{VERSION}}`, `{{RELEASE_DATE}}`, `{{RELEASE_DATE_LONG}}` and `{{RELEASE_URL}}` are filled in at build time.
- `docsgen/`: a small Go program that renders the Markdown of `docs/` (plus the Helm chart README and `CONTRIBUTING.md`) into pages under `/docs/`, styled like the site. The navigation follows the sections of `docs/README.md`. It also writes `sitemap.xml`, `llms.txt`, `llms-full.txt` and the 404 page, and fails on a link to a missing section.
- The release comes from `.release-please-manifest.json` and its `CHANGELOG.md` entry: the build needs no network.

## Try it locally

From the repository root:

```bash
docker build -f website/Dockerfile -t tracker-site .
docker run --rm -p 8090:8080 tracker-site
```

Open http://localhost:8090. Without Docker: `cd website/docsgen && go run . -out /tmp/site`, then serve `/tmp/site`.

## Image

`.github/workflows/website.yml` publishes `bananaops/tracker-site` (`latest` and the commit SHA, amd64 and arm64) on every push to `main` that changes `website/`, `docs/`, the chart README, `CONTRIBUTING.md` or `CHANGELOG.md` (a release). On a pull request it only builds the image and checks that the home page, a doc page, the sitemap, `llms.txt` and the 404 page answer.

It uses the `DOCKER_USERNAME` and `DOCKER_AUTH_TOKEN` secrets of the release workflow. With a `DOKPLOY_WEBSITE_WEBHOOK` secret, set to the deploy webhook of the Dokploy service, the site is redeployed right after the push.

## Deploy next to the demo (Dokploy)

1. Point `tracker.bananaops.cloud` to the VPS (DNS record).
2. In Dokploy, add a Compose service on this repository, with the path `website/docker-compose.yml`. It pulls `bananaops/tracker-site:latest`; set `SITE_TAG` to pin a commit SHA.
3. For another domain, set `SITE_HOST`, replace the domain in `public/index.html` (canonical, `og:` tags and JSON-LD) and `public/robots.txt`, and pass `-base` to `docsgen` in the `Dockerfile`.

## The demo

The demo keeps its own service: the root `docker-compose.yml`, on `tracker-demo.bananaops.cloud`.

With `DEMO_MODE=true` and `DEMO_SEED=true` (the compose default), Tracker erases the events, the catalog, the locks and the freezes at every start and writes the demo dataset (`internal/demo`), dated from the time of the start. Users, teams and API keys are kept. The story matches this page: `payment-api` v2.4.0 went out 12 minutes before a P1 incident that is still open, `auth-service` takes 7 services down with it, and a month of deployments, operations, drifts and incidents sits behind.

The story moves away from "now" as time passes, so restart the demo every night. In Dokploy, add a schedule that runs on the server, for example at 05:00:

```bash
docker restart tracker-app
```

Without Dokploy, a crontab line on the VPS does the same: `0 5 * * * docker restart tracker-app`.

To reset the data without a restart, run `./tracker demo-seed` in the `tracker` container (it refuses without `DEMO_MODE=true`).
