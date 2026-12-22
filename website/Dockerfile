# Build from the repository root, so the documentation is in the context:
#   docker build -f website/Dockerfile -t tracker-site .

# The generated site does not depend on the target platform: build it once.
FROM --platform=$BUILDPLATFORM golang:1.27.5-alpine AS build
WORKDIR /src/website/docsgen
COPY website/docsgen/go.mod website/docsgen/go.sum ./
RUN go mod download
COPY website/docsgen/ ./
COPY website/public/ /src/website/public/
COPY docs/ /src/docs/
COPY helm/tracker/README.md /src/helm/tracker/README.md
COPY CONTRIBUTING.md CHANGELOG.md .release-please-manifest.json /src/
RUN go test ./... && go run . -repo /src -site /src/website/public -out /site

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY website/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build --chmod=0755 /site/ /usr/share/nginx/html/
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
