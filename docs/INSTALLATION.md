# Installation

BananaOps Tracker runs as one container, `bananaops/tracker`, next to MongoDB or FerretDB. Install it with Docker Compose, with Helm, or from source.

## Prerequisites

- **Docker** (recommended) or
- **Go 1.26+** and **Node.js 24+** (for source installation)
- **MongoDB 7** or compatible database

## Quick Start with Docker

The fastest way to get started is using Docker:

```bash
# A network so that Tracker reaches MongoDB by its name
docker network create tracker

# MongoDB
docker run -d --name tracker-mongodb --network tracker mongo:8

# Tracker
docker run -d --name tracker --network tracker \
  -e DB_HOST=tracker-mongodb \
  -p 8080:8080 -p 8081:8081 -p 8765:8765 \
  bananaops/tracker:latest
```

**Access the application:**
- **Web interface**: http://localhost:8080
- **API documentation**: http://localhost:8080/docs
- **Metrics**: http://localhost:8081/metrics
- **gRPC**: localhost:8765



## Docker Compose (Recommended for Production)

Docker Compose provides a complete setup with MongoDB:

### 1. Create docker-compose.yml

```yaml
services:
  mongodb:
    image: mongo:8
    container_name: tracker-mongodb
    restart: unless-stopped
    volumes:
      - mongodb_data:/data/db
    networks:
      - tracker-network
    healthcheck:
      test: ["CMD", "mongosh", "--eval", "db.adminCommand('ping')"]
      interval: 10s
      timeout: 5s
      retries: 5

  tracker:
    image: bananaops/tracker:latest
    container_name: tracker-app
    restart: unless-stopped
    environment:
      DB_HOST: mongodb
      DB_PORT: 27017
      DB_NAME: tracker
      HTTP_PORT: 8080
      GRPC_PORT: 8765
      DEMO_MODE: "false"
      # Optional parameters
      #JIRA_DOMAIN: "https://jira.example.com"
      #JIRA_PROJECT_KEY: "PROJECT"
      #SLACK_WORKSPACE: "workspace"
      #SLACK_EVENTS_CHANNEL: "events"
    ports:
      - "8080:8080"
      - "8081:8081"
      - "8765:8765"
    depends_on:
      mongodb:
        condition: service_healthy
    networks:
      - tracker-network

networks:
  tracker-network:
    driver: bridge

volumes:
  mongodb_data:
    driver: local
```

### 2. Start the services

```bash
# Start in background
docker-compose up -d

# View logs
docker-compose logs -f tracker

# Stop services
docker-compose down

# Stop and remove volumes
docker-compose down -v
```

## Installation from Source

### Backend Setup

```bash
# Clone the repository
git clone https://github.com/BananaOps/tracker.git
cd tracker

# Install Go dependencies
go mod download

# Run the server
go run main.go serv
```

The backend will start on:
- gRPC: `localhost:8765`
- HTTP/REST: `localhost:8080`
- Metrics: `localhost:8081`

### Frontend Setup

```bash
# Navigate to web directory
cd web

# Install dependencies
npm install

# Start development server
npm run dev
```

The frontend starts on `http://localhost:3000` and sends `/api` to the backend on port 8080.

### Build for Production

**Backend:**
```bash
# Build binary
go build -o tracker main.go

# Run
./tracker serv
```

**Frontend:**
```bash
cd web
npm run build
```

The built files will be in `web/dist/`

## Kubernetes Deployment

### Using Helm

```bash
helm repo add bananaops https://bananaops.github.io/tracker
helm repo update

# MongoDB is deployed with the chart by default (mongodb.enabled=true)
helm install tracker bananaops/tracker \
  --set ingress.enabled=true \
  --set 'ingress.hosts[0].host=tracker.example.com' \
  --set 'ingress.hosts[0].paths[0].path=/' \
  --set 'ingress.hosts[0].paths[0].pathType=Prefix'
```

## Environment Variables

See [Configuration](./CONFIGURATION.md) for the complete list of environment variables.

### Essential Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DB_HOST` | `127.0.0.1` | MongoDB host |
| `DB_PORT` | `27017` | MongoDB port |
| `DB_NAME` | `tracker` | Database name |
| `HTTP_PORT` | `8080` | HTTP server port |
| `GRPC_PORT` | `8765` | gRPC server port |
| `DEMO_MODE` | `false` | Enable demo mode banner |
| `DEMO_SEED` | `false` | With `DEMO_MODE=true`, replace the data with the demo dataset at every start |

### Optional Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `JIRA_DOMAIN` | `""` | Jira domain |
| `JIRA_PROJECT_KEY` | `""` | Jira project key |
| `SLACK_WORKSPACE` | `""` | Slack workspace |
| `SLACK_EVENTS_CHANNEL` | `""` | Slack events channel |

## Troubleshooting

### Port Already in Use

If ports 8080, 8081, or 8765 are already in use:

```bash
# Change ports in docker-compose.yml
ports:
  - "9080:8080"  # Use port 9080 instead
  - "9081:8081"
  - "9765:8765"
```

### MongoDB Connection Issues

Check MongoDB is running:
```bash
docker-compose logs mongodb
```

Verify connection:
```bash
docker exec -it tracker-mongodb mongosh --eval "db.adminCommand('ping')"
```

### Frontend Not Loading

1. Check backend is running: `curl http://localhost:8080/api/health`
2. Clear browser cache
3. Check browser console for errors

### Permission Denied

If you get permission errors with Docker:
```bash
# Add your user to docker group
sudo usermod -aG docker $USER

# Log out and back in, then test
docker ps
```

## Next Steps

- [Configuration Guide](./CONFIGURATION.md) - Configure Tracker for your environment
- [Development Guide](./DEVELOPMENT.md) - Set up development environment
- [User Guide](./USER_GUIDE.md) - Learn how to use Tracker
- [API Documentation](./api-specification.md) - Explore the API

## Getting Help

- [Report an issue](https://github.com/BananaOps/tracker/issues)
- [Discussions](https://github.com/BananaOps/tracker/discussions)
- [Helm chart](../helm/tracker/README.md) for every value of the chart
