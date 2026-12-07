package store

import (
	"testing"

	"github.com/bananaops/tracker/internal/config"
	"github.com/stretchr/testify/assert"
	"go.mongodb.org/mongo-driver/x/mongo/driver/connstring"
)

func TestCreateMongoUri(t *testing.T) {

	assert.Equal(t, "mongodb+srv://u:p@cluster.example.com", createMongoUri(config.Database{
		URI: "mongodb+srv://u:p@cluster.example.com", Host: "ignored", Username: "ignored", Password: "ignored",
	}))

	testCases := []struct {
		name     string
		excepted string
		config   config.Database
	}{
		{
			name:     "Test config uri with username password",
			excepted: "mongodb://user:password@localhost:27017/test?maxPoolSize=20&tls=true&authMechanism=PLAIN",
			config: config.Database{
				Host:     "localhost",
				Port:     "27017",
				Name:     "test",
				Username: "user",
				Password: "password",
			},
		},
		{
			name:     "Test config uri without username password",
			excepted: "mongodb://localhost:27017/test?maxPoolSize=20",
			config: config.Database{
				Host:     "localhost",
				Port:     "27017",
				Name:     "test",
				Username: "",
				Password: "",
			},
		},
		{
			name:     "Test config nil",
			excepted: "mongodb://:/?maxPoolSize=20",
			config: config.Database{
				Host:     "",
				Port:     "",
				Name:     "",
				Username: "",
				Password: "",
			},
		},
	}

	for _, testCase := range testCases {
		e := createMongoUri(testCase.config)
		assert.Equal(t, e, testCase.excepted, testCase.name)
	}
}

func TestCreateMongoUriEscapesCredentials(t *testing.T) {
	uri := createMongoUri(config.Database{
		Host: "db.example.com", Port: "27017", Name: "tracker",
		Username: "app@corp", Password: "p@ss:w/rd%1?#",
	})

	cs, err := connstring.ParseAndValidate(uri)
	assert.NoError(t, err)
	assert.Equal(t, "app@corp", cs.Username)
	assert.Equal(t, "p@ss:w/rd%1?#", cs.Password)
	assert.Equal(t, []string{"db.example.com:27017"}, cs.Hosts)
	assert.Equal(t, "tracker", cs.Database)
}
