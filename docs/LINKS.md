# Links page

The Links page is a quick-links dashboard inspired by [Homer](https://github.com/bastienwirtz/homer). It gathers all your tools and resources in one place.

## Features

- **Custom links**: Add, edit and delete links stored in MongoDB
- **Homer integration**: Import links automatically from an existing Homer dashboard
- **Quick search**: Filter links inline or with `Ctrl+K` from any page
- **Groups**: Organize your links by category
- **Automatic favicons**: Icons are fetched automatically through the Google S2 API
- **Font Awesome icons**: Supported through the CSS class (e.g. `fas fa-rocket`)

## Adding links manually

1. Click **Add Link** at the top right of the page
2. Fill in the form:
   - **Name**: Displayed name of the link
   - **URL**: Full URL (e.g. `https://grafana.example.com`)
   - **Group**: Category (existing or new)
   - **Description**: Optional secondary text
   - **Icon**: Font Awesome class (e.g. `fas fa-chart-bar`) or leave empty for the automatic favicon
   - **Logo URL**: URL of a logo image (takes priority over the icon)
   - **Color**: Background color of the icon (when there is no logo or favicon)
3. Click **Save**

### Edit / delete

When you hover over a custom link, the pencil and bin buttons appear on the right.

## Homer integration

Homer is an open source links dashboard. Tracker can import its links automatically.

### Backend configuration

Set the `HOMER_URL` environment variable to the URL of your Homer instance:

```bash
# .env
HOMER_URL=http://homer.example.com
```

The backend then exposes `/api/homer-links`, which proxies the Homer `config.yml` file and returns the links and services.

### Frontend configuration (development)

In development mode, the frontend uses a Vite proxy to avoid CORS issues:

```bash
# web/.env.local
VITE_HOMER_URL=http://homer.example.com
```

```typescript
// web/vite.config.ts — proxy configured automatically
'/homer-proxy': {
  target: process.env.VITE_HOMER_URL,
  changeOrigin: true,
  rewrite: (path) => path.replace(/^\/homer-proxy/, '')
}
```

### Helm configuration

```yaml
# values.yaml
env:
  homer:
    url: "http://homer.example.com"
```

### Homer config.yml format

Tracker supports the standard Homer format:

```yaml
# Homer config.yml
links:
  - name: GitHub
    url: https://github.com
    icon: fab fa-github

services:
  - name: Monitoring
    items:
      - name: Grafana
        url: https://grafana.example.com
        subtitle: Metrics & dashboards
        icon: fas fa-chart-bar
      - name: Prometheus
        url: https://prometheus.example.com
        subtitle: Alerting
        icon: fas fa-bell
```

Homer links are shown with an orange **homer** badge to tell them apart from custom links. They cannot be edited from Tracker (edit the Homer `config.yml` directly).

## Quick search (Ctrl+K)

The `Ctrl+K` shortcut (or `⌘K` on Mac) opens a search palette available from any page. It searches at the same time in:

- Links (local, Homer, custom)
- Catalog services

Use the `↑↓` arrows to move, `Enter` to open, `Esc` to close.

## Font Awesome icons

Font Awesome 6 Free is loaded from a CDN. Use the CSS classes directly:

```
fas fa-rocket       # Solid icons
fab fa-github       # Brand icons
far fa-calendar     # Regular icons
```

Full reference: https://fontawesome.com/icons

## Technical architecture

```
Frontend (Links.tsx)
  ├── Local links (config.ts)
  ├── Homer links (/api/homer-links or /homer-proxy in dev)
  └── MongoDB links (/api/links)

Backend
  ├── server/homer.go    → GET /api/homer-links (proxy Homer config.yml)
  └── server/links.go    → CRUD /api/links (MongoDB)

Store
  └── internal/stores/links.go → MongoDB collection "links"
```
