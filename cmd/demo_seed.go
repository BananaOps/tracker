package cmd

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"time"

	"github.com/bananaops/tracker/internal/config"
	"github.com/bananaops/tracker/internal/demo"
	store "github.com/bananaops/tracker/internal/stores"
	"github.com/bananaops/tracker/server"
	"github.com/spf13/cobra"
	"go.mongodb.org/mongo-driver/mongo"
)

func demoCollections() demo.Collections {
	return demo.Collections{
		Events:  config.ConfigDatabase.EventCollection,
		Catalog: config.ConfigDatabase.CatalogCollection,
		Locks:   config.ConfigDatabase.LockCollection,
		Freezes: store.FreezesCollection,
	}
}

// seedDemo remplace les données de la démo au démarrage (DEMO_SEED=true).
// Il refuse hors du mode démo : le seed efface les événements et le catalogue.
func seedDemo(ctx context.Context, db *mongo.Database, demoMode bool) {
	if !demoMode {
		slog.Warn("DEMO_SEED ignored: it only runs with DEMO_MODE=true, as it erases events, catalog, locks and freezes")
		return
	}
	data, err := demo.Seed(ctx, db, demoCollections(), time.Now())
	if err != nil {
		slog.Error("Demo seed failed", "error", err)
		return
	}
	slog.Info("Demo data seeded", "catalogs", len(data.Catalogs), "events", len(data.Events), "locks", len(data.Locks), "freezes", len(data.Freezes))
}

var demoSeed = &cobra.Command{
	Use:   "demo-seed",
	Short: "Replace events, catalog, locks and freezes with the demo dataset",
	Long: `Erase the events, the catalog, the locks and the freezes, then write the
demo dataset, dated from now. Users, teams and API keys are kept.

It runs only with DEMO_MODE=true, so that it cannot wipe a real instance.
The server does the same at start-up when DEMO_SEED=true.`,
	Args:         cobra.NoArgs,
	SilenceUsage: true,
	RunE: func(cmd *cobra.Command, _ []string) error {
		if os.Getenv("DEMO_MODE") != "true" {
			return errors.New("demo-seed erases data: set DEMO_MODE=true to confirm this is a demo instance")
		}
		store.NewClient(config.ConfigDatabase.EventCollection)
		db := server.GetDatabaseConnection()
		data, err := demo.Seed(cmd.Context(), db, demoCollections(), time.Now())
		if err != nil {
			return err
		}
		_, err = fmt.Fprintf(cmd.OutOrStdout(), "seeded %d catalogs, %d events, %d locks, %d freezes\n",
			len(data.Catalogs), len(data.Events), len(data.Locks), len(data.Freezes))
		return err
	},
}

func init() { rootCmd.AddCommand(demoSeed) }
