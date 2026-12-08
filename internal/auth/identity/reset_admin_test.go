package identity

import (
	"context"
	"testing"

	"github.com/bananaops/tracker/internal/auth"
	store "github.com/bananaops/tracker/internal/stores"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

type adminUsers struct{ memUsers }

func (m *adminUsers) GetByUsername(_ context.Context, name string) (*store.User, error) {
	for _, u := range m.users {
		if u.Username == name {
			return u, nil
		}
	}
	return nil, store.ErrNotFound
}

func (m *adminUsers) Update(context.Context, *store.User) error { return nil }

func TestResetAdmin(t *testing.T) {
	users, teams := &adminUsers{}, &memTeams{teams: map[string]*store.Team{}}
	ctx := context.Background()
	first, err := ResetAdmin(ctx, users, teams)
	require.NoError(t, err, "it also works before the first start of the server")

	// A locked out administrator.
	admin := users.users[0]
	admin.Disabled, admin.MustChangePassword, admin.Teams = true, false, nil
	version := admin.SessionVersion
	second, err := ResetAdmin(ctx, users, teams)
	require.NoError(t, err)
	assert.NotEqual(t, first, second)
	ok, _ := auth.VerifyPassword(admin.PasswordHash, second)
	assert.True(t, ok)
	assert.False(t, admin.Disabled)
	assert.True(t, admin.MustChangePassword)
	assert.Greater(t, admin.SessionVersion, version, "its sessions end")
	assert.Equal(t, []primitive.ObjectID{teams.teams[store.AdministratorsTeamName].ID}, admin.Teams)

	admin.Source = store.UserSourceOIDC
	_, err = ResetAdmin(ctx, users, teams)
	assert.ErrorContains(t, err, "identity provider")

	// Other accounts exist, but no admin.
	admin.Username = "renamed"
	_, err = ResetAdmin(ctx, users, teams)
	require.NoError(t, err)
	assert.Len(t, users.users, 2)
}
