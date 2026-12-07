package server

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestHealth(t *testing.T) {
	var down error
	mux := http.NewServeMux()
	RegisterHealth(mux, func(context.Context) error { return down })
	get := func(path string) int {
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		return rec.Code
	}
	assert.Equal(t, http.StatusOK, get("/healthz"))
	assert.Equal(t, http.StatusOK, get("/readyz"))
	down = errors.New("down")
	assert.Equal(t, http.StatusOK, get("/healthz"), "a database outage must not restart the pod")
	assert.Equal(t, http.StatusServiceUnavailable, get("/readyz"))
}
