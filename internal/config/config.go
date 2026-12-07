package config

import (
	"os"
	"strconv"
)

type Database struct {
	// URI is a full connection string. It replaces Host, Port, Username and
	// Password.
	URI               string
	EventCollection   string
	LockCollection    string
	CatalogCollection string
	Host              string
	Port              string
	Name              string
	Username          string
	Password          string
	CAFile            string
	CertFile          string
	KeyFile           string
}

type General struct {
	GrpcPort string
	HttpPort string
	// MetricsPort serves the Prometheus metrics.
	MetricsPort string
	LogLevel    string
	// MCPEnabled serves the Model Context Protocol endpoint at /mcp.
	MCPEnabled bool
}

var ConfigGeneral = General{
	GrpcPort:    "8765",
	HttpPort:    "8080",
	MetricsPort: "8081",
	LogLevel:    "info",
	MCPEnabled:  true,
}

var ConfigDatabase = Database{
	EventCollection:   "events",
	LockCollection:    "locks",
	CatalogCollection: "catalog",
	Host:              "127.0.0.1",
	Port:              "27017",
	Name:              "tracker",
}

func init() {

	// database confgiuration
	ConfigDatabase.URI = os.Getenv("DB_URI")
	if os.Getenv("DB_HOST") != "" {
		ConfigDatabase.Host = os.Getenv("DB_HOST")
	}
	if os.Getenv("DB_PORT") != "" {
		ConfigDatabase.Port = os.Getenv("DB_PORT")
	}
	if os.Getenv("DB_EVENT_COLLECTION") != "" {
		ConfigDatabase.EventCollection = os.Getenv("DB_EVENT_COLLECTION")
	}
	if os.Getenv("DB_LOCK_COLLECTION") != "" {
		ConfigDatabase.LockCollection = os.Getenv("DB_LOCK_COLLECTION")
	}
	if os.Getenv("DB_NAME") != "" {
		ConfigDatabase.Name = os.Getenv("DB_NAME")
	}
	if os.Getenv("DB_USERNAME") != "" {
		ConfigDatabase.Username = os.Getenv("DB_USERNAME")
	}
	if os.Getenv("DB_PASSWORD") != "" {
		ConfigDatabase.Password = os.Getenv("DB_PASSWORD")
	}
	if os.Getenv("DB_CA_FILE") != "" {
		ConfigDatabase.CAFile = os.Getenv("DB_CA_FILE")
	}
	if os.Getenv("DB_CERT_FILE") != "" {
		ConfigDatabase.CertFile = os.Getenv("DB_CERT_FILE")
	}
	if os.Getenv("DB_KEY_FILE") != "" {
		ConfigDatabase.KeyFile = os.Getenv("DB_KEY_FILE")
	}
	// server configuration
	if os.Getenv("GRPC_PORT") != "" {
		ConfigGeneral.GrpcPort = os.Getenv("GRPC_PORT")
	}
	if os.Getenv("HTTP_PORT") != "" {
		ConfigGeneral.HttpPort = os.Getenv("HTTP_PORT")
	}
	if os.Getenv("METRICS_PORT") != "" {
		ConfigGeneral.MetricsPort = os.Getenv("METRICS_PORT")
	}
	if os.Getenv("LOG_LEVEL") != "" {
		ConfigGeneral.LogLevel = os.Getenv("LOG_LEVEL")
	}
	if v, err := strconv.ParseBool(os.Getenv("MCP_ENABLED")); err == nil {
		ConfigGeneral.MCPEnabled = v
	}
}
