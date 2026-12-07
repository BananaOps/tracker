package store

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"fmt"
	"log"
	"net/url"
	"os"

	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"

	"github.com/bananaops/tracker/internal/config"
)

var caCertPool *x509.CertPool
var cert tls.Certificate
var mongoDatabase *mongo.Database

func NewClient(collection string) (c *mongo.Collection) {
	ctx := context.Background()
	if mongoDatabase != nil {
		ensureCollection(ctx, mongoDatabase, collection)
		return mongoDatabase.Collection(collection)
	}

	config := config.ConfigDatabase
	var m *mongo.Client
	var err error

	uri := createMongoUri(config)

	if config.CAFile != "" {
		tlsConfig := loadTlsCerts(config)
		m, err = mongo.Connect(ctx, options.Client().ApplyURI(uri).SetTLSConfig(tlsConfig))
		if err != nil {
			log.Fatalf("error connect db %s", err)
		}
	} else {
		m, err = mongo.Connect(ctx, options.Client().ApplyURI(uri))
		if err != nil {
			log.Fatalf("error connect db %s", err)
		}
	}

	// Stocker la database pour l'initialisation des index et les stores suivants
	mongoDatabase = m.Database(config.Name)
	ensureCollection(ctx, mongoDatabase, collection)
	return mongoDatabase.Collection(collection)
}

func ensureCollection(ctx context.Context, db *mongo.Database, collection string) {
	if err := db.CreateCollection(ctx, collection); err != nil {
		// Ignorer l'erreur si la collection existe déjà
		log.Printf("collection %s may already exist: %v", collection, err)
	}
}

// GetDatabase retourne l'instance de la base de données MongoDB
// Utilisé pour l'initialisation des index
func GetDatabase() *mongo.Database {
	return mongoDatabase
}

func loadTlsCerts(config config.Database) (tlsConfig *tls.Config) {

	// Loads CA certificate file
	caCert, err := os.ReadFile(config.CAFile)
	if err != nil {
		panic(err)
	}
	caCertPool = x509.NewCertPool()
	if ok := caCertPool.AppendCertsFromPEM(caCert); !ok {
		panic("Error: CA file must be in PEM format")
	}

	// Loads client certificate files
	if config.CertFile != "" && config.KeyFile != "" {
		cert, err = tls.LoadX509KeyPair(config.CertFile, config.KeyFile)
		if err != nil {
			panic(err)
		}
	}

	tlsConfig = &tls.Config{
		RootCAs:    caCertPool,
		MinVersion: tls.VersionTLS13,
	}
	// Without a client certificate the list stays empty: an empty
	// tls.Certificate would be offered to the server as one.
	if config.CertFile != "" && config.KeyFile != "" {
		tlsConfig.Certificates = []tls.Certificate{cert}
	}
	return tlsConfig

}

func createMongoUri(config config.Database) (uri string) {
	if config.URI != "" {
		return config.URI
	}
	// With a username, TLS and the PLAIN mechanism are kept for the existing
	// installations (FerretDB, LDAP). DB_URI covers everything else.
	if config.Username != "" && config.Password != "" {
		return fmt.Sprintf(
			"mongodb://%s@%s:%s/%s?maxPoolSize=20&tls=true&authMechanism=PLAIN",
			url.UserPassword(config.Username, config.Password).String(),
			config.Host,
			config.Port,
			config.Name,
		)
	} else {
		return fmt.Sprintf(
			"mongodb://%s:%s/%s?maxPoolSize=20",
			config.Host,
			config.Port,
			config.Name,
		)
	}

}
