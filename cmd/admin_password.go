package cmd

import (
	"fmt"

	"github.com/bananaops/tracker/internal/auth/identity"
	store "github.com/bananaops/tracker/internal/stores"
	"github.com/spf13/cobra"
)

var adminPassword = &cobra.Command{
	Use:   "admin-password",
	Short: "Give the admin account a new temporary password and print it",
	Long: `Give the local admin account a new temporary password and print it.

The account is enabled again, put back in the Administrators team, and its
sessions end. The password must be changed at the next login.`,
	Args:          cobra.NoArgs,
	SilenceUsage:  true,
	SilenceErrors: false,
	RunE: func(cmd *cobra.Command, _ []string) error {
		password, err := identity.ResetAdmin(cmd.Context(), store.NewAuthUserStore(), store.NewAuthTeamStore())
		if err != nil {
			return err
		}
		_, err = fmt.Fprintln(cmd.OutOrStdout(), password)
		return err
	},
}

func init() { rootCmd.AddCommand(adminPassword) }
