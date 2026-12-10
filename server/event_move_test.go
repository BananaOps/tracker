package server

import (
	"context"
	"testing"

	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMovingAnEventIsInItsHistory(t *testing.T) {
	x := newLockEnv(t)
	e := x.create("Release", change(eventv1.Type_deployment, eventv1.Status_planned))
	require.NoError(t, x.update(e, func(a *eventv1.EventAttributes) {
		a.Service, a.Environment, a.Type, a.Impact = "payments", eventv1.Environment_UAT, eventv1.Type_operation, true
	}))
	stored, err := x.eventStore.Get(context.Background(), map[string]interface{}{"metadata.id": e.Metadata.Id})
	require.NoError(t, err)
	changed := map[string][2]string{}
	for _, c := range stored.Changelog {
		if c.Field != "" {
			changed[c.Field] = [2]string{c.OldValue, c.NewValue}
		}
	}
	assert.Equal(t, map[string][2]string{
		"service":     {"checkout", "payments"},
		"environment": {"production", "UAT"},
		"type":        {"deployment", "operation"},
		"impact":      {"false", "true"},
	}, changed)
}
