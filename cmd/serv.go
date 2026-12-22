//nolint:errcheck
package cmd

import (
	"context"
	"fmt"
	"html"
	"log"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	authv1 "github.com/bananaops/tracker/generated/proto/auth/v1alpha1"
	catalog "github.com/bananaops/tracker/generated/proto/catalog/v1alpha1"
	event "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	freeze "github.com/bananaops/tracker/generated/proto/freeze/v1alpha1"
	lock "github.com/bananaops/tracker/generated/proto/lock/v1alpha1"
	"github.com/bananaops/tracker/internal/auth"
	"github.com/bananaops/tracker/internal/auth/identity"
	"github.com/bananaops/tracker/internal/auth/sso"
	"github.com/bananaops/tracker/internal/config"
	"github.com/bananaops/tracker/internal/integrations"
	"github.com/bananaops/tracker/internal/slackbot"
	store "github.com/bananaops/tracker/internal/stores"
	"github.com/bananaops/tracker/server"
	"github.com/go-openapi/runtime/server-middleware/docui"
	"github.com/grpc-ecosystem/grpc-gateway/v2/runtime"
	"github.com/klauspost/compress/gzhttp"
	"github.com/prometheus/client_golang/prometheus/promhttp"

	"github.com/spf13/cobra"
	"google.golang.org/grpc"
	"google.golang.org/grpc/reflection"
)

const shutdownTimeout = 15 * time.Second

var serv = &cobra.Command{
	Use:   "serv",
	Short: "Run tracker server",
	Run: func(cmd *cobra.Command, args []string) {

		limitMemory()
		ctx := context.TODO()

		// Authentication: configuration, stores, bootstrap and principal resolver.
		authCfg, err := auth.LoadConfig(os.LookupEnv)
		if err != nil {
			log.Fatalf("invalid authentication configuration: %v", err)
		}
		if authCfg.AnonymousDefaulted {
			slog.Warn("AUTH_ANONYMOUS_PERMISSIONS is not set: anonymous callers keep every permission except access:manage. This default becomes empty in the next major release.")
		}
		userStore := store.NewAuthUserStore()
		teamStore := store.NewAuthTeamStore()
		keyStore := store.NewAuthAPIKeyStore()
		settingsStore := store.NewAuthSettingsStore()

		sessionSecret := authCfg.SessionSecret
		if sessionSecret == nil {
			sessionSecret, err = settingsStore.SessionSecret(ctx)
			if err != nil {
				log.Fatalf("cannot load session secret: %v", err)
			}
			slog.Info("AUTH_SESSION_SECRET is not set, using the secret persisted in MongoDB")
		}
		sessions, err := auth.NewSessionManager(sessionSecret, authCfg.SessionTTL)
		if err != nil {
			log.Fatalf("cannot create session manager: %v", err)
		}

		bootstrap, err := identity.Bootstrap(ctx, userStore, teamStore, authCfg.AdminPassword)
		if err != nil {
			log.Fatalf("authentication bootstrap failed: %v", err)
		}
		if bootstrap.AdminCreated {
			if authCfg.AdminPassword == "" {
				slog.Warn("Initial admin account created. Run \"tracker admin-password\" next to the server to get its password.", "username", "admin")
			} else {
				slog.Info("Initial admin account created from AUTH_ADMIN_PASSWORD", "username", "admin")
			}
		}

		resolver := &identity.Resolver{
			Users:                userStore,
			Teams:                teamStore,
			Keys:                 keyStore,
			Sessions:             sessions,
			AnonymousPermissions: authCfg.AnonymousPermissions,
		}

		// Set up gRPC server
		// Every interface: a container is reached from outside
		grpcServerEndpoint := ":" + config.ConfigGeneral.GrpcPort
		grpcServer := grpc.NewServer(
			grpc.ChainUnaryInterceptor(server.RecoverUnary(), auth.UnaryInterceptor(resolver)),
			grpc.ChainStreamInterceptor(server.RecoverStream(), auth.StreamInterceptor(resolver)),
		)

		// register reflection API https://github.com/grpc/grpc/blob/master/doc/server-reflection.md
		reflection.Register(grpcServer)

		// register event service
		events := server.NewEvent()
		event.RegisterEventServiceServer(grpcServer, events)

		// register lock service
		locks := server.NewLock()
		lock.RegisterLockServiceServer(grpcServer, locks)

		// register catalog service
		catalogs := server.NewCatalog()
		catalog.RegisterCatalogServiceServer(grpcServer, catalogs)

		// register freeze service
		freezes := server.NewFreeze()
		freeze.RegisterFreezeServiceServer(grpcServer, freezes)

		// register auth service
		authService := server.NewAuth(userStore, teamStore, keyStore, authCfg)
		authv1.RegisterAuthServiceServer(grpcServer, authService)

		// register health checK service
		//healthCheckService := &server.HealthCheckService{}
		//health.RegisterHealthServer(grpcServer, healthCheckService)

		// Initialiser les index MongoDB après la première connexion
		db := server.GetDatabaseConnection()
		if db != nil {
			if err := server.EnsureIndexes(ctx, db); err != nil {
				slog.Warn("Failed to ensure database indexes", "error", err)
			}
			if os.Getenv("DEMO_SEED") == "true" {
				seedDemo(ctx, db, authCfg.DemoMode)
			}
		}
		mux := runtime.NewServeMux()

		// Register generated routes to mux
		err = event.RegisterEventServiceHandlerServer(ctx, mux, events)
		if err != nil {
			panic(err)
		}

		err = lock.RegisterLockServiceHandlerServer(ctx, mux, locks)
		if err != nil {
			panic(err)
		}

		err = catalog.RegisterCatalogServiceHandlerServer(ctx, mux, catalogs)
		if err != nil {
			panic(err)
		}

		err = freeze.RegisterFreezeServiceHandlerServer(ctx, mux, freezes)
		if err != nil {
			panic(err)
		}

		err = authv1.RegisterAuthServiceHandlerServer(ctx, mux, authService)
		if err != nil {
			panic(err)
		}

		// Cookie based auth endpoints (login, logout, password change)
		server.NewAuthHTTP(userStore, sessions, authCfg).Register(mux)

		// OpenID Connect login, only when AUTH_OIDC_ISSUER is set. Discovery is
		// lazy: an unreachable identity provider must not keep Tracker from
		// starting, the local admin account stays the way in.
		if authCfg.OIDC.Enabled() {
			codec, err := sso.NewTransactionCodec(sessionSecret)
			if err != nil {
				log.Fatalf("cannot create the OIDC transaction codec: %v", err)
			}
			provider := sso.NewOIDCProvider(authCfg.OIDC, authCfg.OIDCRedirectURL())
			go func() {
				// The error is not logged: go-oidc embeds the raw response body.
				if err := provider.Discover(context.Background()); err != nil {
					slog.Warn("OIDC discovery failed at startup, it is retried on the next login", "issuer", authCfg.OIDC.Issuer, "reason", "provider_unavailable")
				}
			}()
			server.NewOIDCHTTP(userStore, teamStore, sessions, provider, codec, authCfg).Register(mux)
			slog.Info("OIDC login enabled", "oidc", authCfg.OIDC, "redirect_uri", authCfg.OIDCRedirectURL())
		}

		// Register Homer proxy endpoint
		server.RegisterHomerHandler(mux, os.Getenv("HOMER_URL"))

		// Register custom links CRUD endpoints
		server.RegisterLinksHandler(mux)

		// Model Context Protocol endpoint for AI agents
		if config.ConfigGeneral.MCPEnabled {
			if err := server.RegisterMCPHandler(mux, events, catalogs, locks, freezes); err != nil {
				log.Fatalf("cannot register the MCP endpoint: %v", err)
			}
			slog.Info("MCP endpoint available at " + server.MCPPath)
		}

		// GitLab deployment webhook
		integrationsCfg, err := integrations.LoadConfig(os.LookupEnv)
		if err != nil {
			log.Fatalf("invalid integrations configuration: %v", err)
		}
		for _, warning := range integrationsCfg.Warnings {
			slog.Warn(warning)
		}
		if integrationsCfg.GitLabEnabled() {
			webhook := &server.GitLabWebhook{Config: integrationsCfg, Events: events, Catalogs: catalogs, Deployments: store.NewDeploymentStore(), Leases: store.NewLeaseStore()}
			if err := webhook.Register(mux); err != nil {
				log.Fatalf("cannot register the GitLab webhook: %v", err)
			}
			slog.Info("GitLab webhook available at "+server.GitLabWebhookPath, integrationsCfg.LogAttrs()...)
		}

		// Slack bot: commands, forms and messages
		slackCfg, err := slackbot.LoadConfig(os.LookupEnv)
		if err != nil {
			log.Fatalf("invalid Slack configuration: %v", err)
		}
		botCtx, stopBot := context.WithCancel(ctx)
		defer stopBot()
		var bot *slackbot.Bot
		if slackCfg.Enabled() {
			bot = slackbot.New(slackCfg, events, catalogs, store.NewLeaseStore(), server.RPCContext)
			events.OnUpdate = bot.EventUpdated
			if err := bot.Register(mux); err != nil {
				log.Fatalf("cannot register the Slack endpoints: %v", err)
			}
			if err := bot.Start(botCtx); err != nil {
				log.Fatalf("cannot start the Slack bot: %v", err)
			}
			slog.Info("Slack bot enabled", "path", slackbot.PathPrefix, "channels", len(slackCfg.Channels))
		}

		// Setup Swagger documentation with go-swagger
		sh := docui.SwaggerUI(nil, docui.WithSpecURL("/swagger.json"))

		// Serve swagger.json
		if err := mux.HandlePath("GET", "/swagger.json", func(w http.ResponseWriter, r *http.Request, pathParams map[string]string) {
			// Check if file exists before serving
			if _, err := os.Stat("generated/openapiv2/apidocs.swagger.json"); err != nil {
				slog.Error("Swagger JSON file not found", "error", err)
				http.Error(w, "Swagger documentation not available", http.StatusNotFound)
				return
			}
			http.ServeFile(w, r, "generated/openapiv2/apidocs.swagger.json")
		}); err != nil {
			slog.Error("Failed to register swagger.json handler", "error", err)
		}

		// Serve Swagger UI
		if err := mux.HandlePath("GET", "/docs", func(w http.ResponseWriter, r *http.Request, pathParams map[string]string) {
			// Swagger UI handler already handles errors internally
			sh.ServeHTTP(w, r)
		}); err != nil {
			slog.Error("Failed to register /docs handler", "error", err)
		}

		// Serve frontend configuration
		if err := mux.HandlePath("GET", "/config.js", func(w http.ResponseWriter, r *http.Request, pathParams map[string]string) {
			jiraDomain := os.Getenv("JIRA_DOMAIN")
			if jiraDomain == "" {
				jiraDomain = "your-domain.atlassian.net"
			}
			jiraProjectKey := os.Getenv("JIRA_PROJECT_KEY")

			slackWorkspace := os.Getenv("SLACK_WORKSPACE")
			if slackWorkspace == "" {
				slackWorkspace = "your-workspace"
			}

			slackEventsChannel := os.Getenv("SLACK_EVENTS_CHANNEL")

			// Demo mode configuration - validate boolean value
			demoMode := os.Getenv("DEMO_MODE")
			if demoMode != "true" && demoMode != "false" {
				demoMode = "false"
			}

			buyMeCoffeeURL := os.Getenv("BUY_ME_COFFEE_URL")
			if buyMeCoffeeURL == "" {
				buyMeCoffeeURL = "https://buymeacoffee.com/jplanckeel"
			}

			homerURL := os.Getenv("HOMER_URL")

			clarityProjectID := os.Getenv("CLARITY_PROJECT_ID")

			// Escape values to prevent XSS injection
			jiraDomain = html.EscapeString(jiraDomain)
			jiraProjectKey = html.EscapeString(jiraProjectKey)
			slackWorkspace = html.EscapeString(slackWorkspace)
			slackEventsChannel = html.EscapeString(slackEventsChannel)
			buyMeCoffeeURL = html.EscapeString(buyMeCoffeeURL)
			homerURL = html.EscapeString(homerURL)
			clarityProjectID = html.EscapeString(clarityProjectID)

			w.Header().Set("Content-Type", "application/javascript")
			w.Header().Set("Cache-Control", "no-cache, no-store, must-revalidate")

			// Handle potential write errors
			_, err := fmt.Fprintf(w, `window.TRACKER_CONFIG = {
  jira: {
    domain: "%s",
    projectKey: "%s"
  },
  slack: {
    workspace: "%s",
    eventsChannel: "%s"
  },
  demoMode: %s,
  buyMeCoffeeUrl: "%s",
  homerUrl: "%s",
  clarityProjectId: "%s"
};`, jiraDomain, jiraProjectKey, slackWorkspace, slackEventsChannel, demoMode, buyMeCoffeeURL, homerURL, clarityProjectID)
			if err != nil {
				slog.Error("Failed to write config.js response", "error", err)
				http.Error(w, "Internal server error", http.StatusInternalServerError)
				return
			}
		}); err != nil {
			slog.Error("Failed to register /config.js handler", "error", err)
		}

		//define logger for http server error
		handler := slog.NewJSONHandler(os.Stdout, nil)
		httplogger := slog.NewLogLogger(handler, slog.LevelError)

		// Determine HTTP handler based on frontend availability
		var httpHandler http.Handler
		frontendDir := "web/dist"
		if _, err := os.Stat(frontendDir); err == nil {
			slog.Info("Serving frontend from", "path", frontendDir)

			// Create a file server for static assets
			fileServer := http.FileServer(http.Dir(frontendDir))

			// Custom handler to serve index.html for SPA routes
			httpHandler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				// Check if path starts with /api/ or is a special route - if so, let the API handler deal with it
				if strings.HasPrefix(r.URL.Path, "/api/") ||
					strings.HasPrefix(r.URL.Path, "/swagger.json") ||
					strings.HasPrefix(r.URL.Path, "/docs") ||
					strings.HasPrefix(r.URL.Path, slackbot.PathPrefix) ||
					r.URL.Path == server.MCPPath ||
					r.URL.Path == "/config.js" {
					mux.ServeHTTP(w, r)
					return
				}

				// Get the absolute path to prevent directory traversal
				path := filepath.Join(frontendDir, r.URL.Path)

				// Check if file exists
				_, err := os.Stat(path)
				if os.IsNotExist(err) {
					// File does not exist, serve index.html for SPA routing
					w.Header().Set("Cache-Control", "no-cache")
					http.ServeFile(w, r, filepath.Join(frontendDir, "index.html"))
					return
				} else if err != nil {
					// Other error, return 500
					http.Error(w, err.Error(), http.StatusInternalServerError)
					return
				}

				// Vite names the bundled assets after their content: they never
				// change, everything else (index.html) is revalidated.
				if strings.HasPrefix(r.URL.Path, "/assets/") {
					w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
				} else {
					w.Header().Set("Cache-Control", "no-cache")
				}

				// File exists, serve it
				fileServer.ServeHTTP(w, r)
			})
		} else {
			slog.Warn("Frontend directory not found, serving API only", "path", frontendDir)
			httpHandler = mux
		}

		// Compress the SPA and the API responses. The MCP endpoint streams
		// (text/event-stream) and is left as is. The random jitter hides the
		// exact compressed size of responses that hold secrets (BREACH).
		gzipWrapper, err := gzhttp.NewWrapper(
			gzhttp.RandomJitter(32, 0, false),
			gzhttp.ExceptContentTypes([]string{"text/event-stream"}),
		)
		if err != nil {
			log.Fatalf("cannot create the gzip handler: %v", err)
		}
		uncompressed, compressed := httpHandler, gzipWrapper(httpHandler)
		httpHandler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path == server.MCPPath {
				uncompressed.ServeHTTP(w, r)
				return
			}
			compressed.ServeHTTP(w, r)
		})

		// Resolve the principal of every HTTP request (SPA, API and custom handlers)
		httpHandler = server.SecurityHeaders(auth.HTTPMiddleware(resolver, authCfg)(httpHandler))

		httpServer := &http.Server{
			Addr:              ":" + config.ConfigGeneral.HttpPort,
			ReadHeaderTimeout: 2 * time.Second, // Fix CWE-400 Potential Slowloris Attack because ReadHeaderTimeout is not configured in the http.Server
			Handler:           httpHandler,
			ErrorLog:          httplogger,
		}

		// Create a new mux for metrics
		muxMetrics := http.NewServeMux()

		// Add a handler for the /metrics endpoint
		muxMetrics.Handle("/metrics", promhttp.Handler())
		server.RegisterHealth(muxMetrics, func(ctx context.Context) error {
			return server.GetDatabaseConnection().Client().Ping(ctx, nil)
		})

		metricsServer := &http.Server{
			Addr:              ":" + config.ConfigGeneral.MetricsPort,
			ReadHeaderTimeout: 2 * time.Second, // Fix CWE-400 Potential Slowloris Attack because ReadHeaderTimeout is not configured in the http.Server
			Handler:           muxMetrics,
			ErrorLog:          httplogger,
		}

		// Start gRPC server in a separate goroutine
		go func() {
			// create socket to listen to requests
			listener, err := net.Listen("tcp", grpcServerEndpoint)
			if err != nil {
				log.Fatalf("cannot listen for gRPC on %s: %v", grpcServerEndpoint, err)
			}

			slog.Info("gRPC server listening on " + grpcServerEndpoint)
			// start listening
			if err := grpcServer.Serve(listener); err != nil {
				log.Fatal(fmt.Printf("Failed to serve gRPC server: %v\n", err))
				os.Exit(1)
			}

		}()

		// Start HTTP server in a separate goroutine
		go func() {
			slog.Info("HTTP server listening on " + httpServer.Addr)
			slog.Info("Swagger UI available at http://localhost" + httpServer.Addr + "/docs")
			slog.Info("Swagger JSON available at http://localhost" + httpServer.Addr + "/swagger.json")
			if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
				log.Fatal(fmt.Printf("Failed to serve HTTP server: %v\n", err))
				os.Exit(1)
			}
		}()

		go func() {
			// Exposer prometheus metrics
			slog.Info("metrics server listening on " + metricsServer.Addr)
			if err := metricsServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
				log.Fatal(fmt.Printf("Failed to serve metrics server: %v\n", err))
				os.Exit(1)
			}
		}()

		// Handle graceful shutdown
		stop := make(chan os.Signal, 1)
		signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
		<-stop

		slog.Info("shutting down servers...")

		// Leave the requests in flight shutdownTimeout to finish: Kubernetes
		// kills the pod after 30 seconds.
		shutdownCtx, cancelShutdown := context.WithTimeout(context.Background(), shutdownTimeout)
		defer cancelShutdown()
		forceStop := time.AfterFunc(shutdownTimeout, grpcServer.Stop)
		grpcStopped := make(chan struct{})
		go func() {
			grpcServer.GracefulStop()
			close(grpcStopped)
		}()
		for name, srv := range map[string]*http.Server{"http": httpServer, "metrics": metricsServer} {
			if err := srv.Shutdown(shutdownCtx); err != nil {
				slog.Warn("server stopped with requests in flight", "server", name, "error", err)
			}
		}
		<-grpcStopped
		forceStop.Stop()

		// No new Slack request can come in: let the pending messages go out
		stopBot()
		if bot != nil {
			done := make(chan struct{})
			go func() {
				bot.Wait()
				close(done)
			}()
			select {
			case <-done:
			case <-time.After(10 * time.Second):
				slog.Warn("pending Slack messages were dropped, they are posted at the next start")
			}
		}

		slog.Info("servers stopped")

	},
}

func init() {
	var level slog.Level
	err := level.UnmarshalText([]byte(config.ConfigGeneral.LogLevel))
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: level})))
	if err != nil {
		slog.Warn("LOG_LEVEL is not debug, info, warn or error: using info", "value", config.ConfigGeneral.LogLevel)
	}
	rootCmd.AddCommand(serv)

}
