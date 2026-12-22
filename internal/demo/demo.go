// Package demo fills a Tracker database with a coherent, made-up story for
// the public demo: a service catalog, a month of changes and incidents, an
// incident in progress, a lock and change freezes. Every date is relative to
// the time of the seed, so a demo reset in the morning always looks current.
package demo

import (
	"context"
	"errors"
	"fmt"
	"math/rand/v2"
	"time"

	catalogv1 "github.com/bananaops/tracker/generated/proto/catalog/v1alpha1"
	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	lockv1 "github.com/bananaops/tracker/generated/proto/lock/v1alpha1"
	store "github.com/bananaops/tracker/internal/stores"
	"github.com/google/uuid"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"google.golang.org/protobuf/types/known/durationpb"
	"google.golang.org/protobuf/types/known/timestamppb"
	"google.golang.org/protobuf/types/known/wrapperspb"
)

// Collections names the collections the seed empties and fills. Users, teams,
// API keys and settings are never touched.
type Collections struct {
	Events, Catalog, Locks, Freezes string
}

// Dataset is everything the seed writes.
type Dataset struct {
	Catalogs []*catalogv1.Catalog
	Events   []*eventv1.Event
	Locks    []*lockv1.Lock
	Freezes  []store.Freeze
}

// Seed replaces the demo data of db with a dataset built for now.
func Seed(ctx context.Context, db *mongo.Database, cols Collections, now time.Time) (Dataset, error) {
	if db == nil {
		return Dataset{}, errors.New("demo seed: no database")
	}
	data := Build(now)
	for _, name := range []string{cols.Events, cols.Catalog, cols.Locks, cols.Freezes} {
		if _, err := db.Collection(name).DeleteMany(ctx, bson.D{}); err != nil {
			return data, fmt.Errorf("demo seed: empty %s: %w", name, err)
		}
	}
	if err := insert(ctx, db.Collection(cols.Catalog), data.Catalogs); err != nil {
		return data, fmt.Errorf("demo seed: catalog: %w", err)
	}
	if err := insert(ctx, db.Collection(cols.Events), data.Events); err != nil {
		return data, fmt.Errorf("demo seed: events: %w", err)
	}
	if err := insert(ctx, db.Collection(cols.Locks), data.Locks); err != nil {
		return data, fmt.Errorf("demo seed: locks: %w", err)
	}
	if err := insert(ctx, db.Collection(cols.Freezes), data.Freezes); err != nil {
		return data, fmt.Errorf("demo seed: freezes: %w", err)
	}
	return data, nil
}

func insert[T any](ctx context.Context, coll *mongo.Collection, docs []T) error {
	if len(docs) == 0 {
		return nil
	}
	many := make([]interface{}, len(docs))
	for i, d := range docs {
		many[i] = d
	}
	_, err := coll.InsertMany(ctx, many)
	return err
}

// Build returns the demo dataset for now. The story is the same on every
// call; only the dates move.
func Build(now time.Time) Dataset {
	now = now.UTC().Truncate(time.Minute)
	// Fixed seed: the same story on every start. Not used for anything secret.
	rng := rand.New(rand.NewPCG(42, 2026)) // #nosec G404 -- demo data only
	b := &builder{now: now, rng: rng, deployed: map[string]string{}, deployedAt: map[string]time.Time{}}
	b.history()
	b.story()
	return Dataset{
		Catalogs: catalogs(now, b.deployed),
		Events:   b.events,
		Locks:    b.locks,
		Freezes:  freezes(now),
	}
}

type builder struct {
	now time.Time
	// deployed holds the version in production of each service.
	deployed   map[string]string
	deployedAt map[string]time.Time
	rng        *rand.Rand
	events     []*eventv1.Event
	locks      []*lockv1.Lock
}

type change struct {
	title, message, service, owner, source string
	typ                                    eventv1.Type
	status                                 eventv1.Status
	env                                    eventv1.Environment
	priority                               eventv1.Priority
	impact                                 bool
	start                                  time.Time
	end                                    *time.Time
	relatedID, pr, ticket                  string
	stakeHolders                           []string
}

func (b *builder) add(c change) *eventv1.Event {
	id := uuid.NewString()
	created := c.start
	if created.After(b.now) {
		created = b.now.Add(-2 * time.Hour)
	}
	e := &eventv1.Event{
		Title: c.title,
		Attributes: &eventv1.EventAttributes{
			Message:      c.message,
			Source:       c.source,
			Type:         c.typ,
			Priority:     c.priority,
			RelatedId:    c.relatedID,
			Service:      c.service,
			Status:       c.status,
			Environment:  c.env,
			Impact:       c.impact,
			StartDate:    timestamppb.New(c.start),
			Owner:        c.owner,
			StakeHolders: c.stakeHolders,
		},
		Links:    &eventv1.EventLinks{PullRequestLink: c.pr, Ticket: c.ticket},
		Metadata: &eventv1.EventMetadata{Id: id, CreatedAt: timestamppb.New(created)},
		Changelog: []*eventv1.ChangelogEntry{{
			Timestamp: timestamppb.New(created), User: c.owner, ChangeType: eventv1.ChangeType_created,
		}},
	}
	if c.end != nil {
		e.Attributes.EndDate = timestamppb.New(*c.end)
		e.Metadata.Duration = durationpb.New(c.end.Sub(c.start))
	}
	b.events = append(b.events, e)
	return e
}

func at(t time.Time) *time.Time { return &t }

// deployable services, with their owner team and the version a month ago.
// payment-api, checkout and auth-service stay below the releases of the day.
var deployable = []struct {
	name, owner string
	version     [3]int
}{
	{"payment-api", "payments", [3]int{2, 1, 0}},
	{"checkout", "payments", [3]int{4, 9, 0}},
	{"auth-service", "identity", [3]int{3, 5, 0}},
	{"user-service", "identity", [3]int{1, 12, 0}},
	{"api-gateway", "platform", [3]int{5, 0, 0}},
	{"web-frontend", "web", [3]int{8, 25, 0}},
	{"mobile-bff", "web", [3]int{2, 7, 0}},
	{"search", "discovery", [3]int{6, 2, 0}},
	{"catalog-api", "discovery", [3]int{3, 18, 0}},
	{"order-service", "fulfilment", [3]int{3, 1, 0}},
	{"inventory", "fulfilment", [3]int{2, 0, 0}},
	{"notification", "platform", [3]int{1, 20, 0}},
}

var operations = []struct{ service, title, message string }{
	{"search", "Reindex products", "Full reindex of the products index after the mapping change."},
	{"inventory", "Rotate database credentials", "Scheduled rotation of the inventory database password."},
	{"api-gateway", "Renew TLS certificates", "Renewal of the public certificates before expiry."},
	{"order-service", "Scale out workers", "Two more workers for the end-of-month peak."},
	{"notification", "Purge bounced emails", "Weekly cleanup of the bounced addresses."},
	{"infra-core", "Upgrade EKS node group", "Rolling upgrade of the production node group."},
}

var drifts = []struct{ service, title, message string }{
	{"infra-core", "Security group changed outside Terraform", "An ingress rule on sg-prod-api was added by hand."},
	{"infra-core", "RDS parameter group drift", "max_connections differs from the Terraform state."},
	{"notification", "SQS queue retention drift", "Message retention was changed in the console."},
}

var incidents = []struct {
	service, title, message string
	priority                eventv1.Priority
	impact                  bool
}{
	{"checkout", "Checkout errors on card payments", "5xx rate above 4% on POST /checkout.", eventv1.Priority_P2, true},
	{"search", "Search results are stale", "The indexer lags 40 minutes behind.", eventv1.Priority_P3, false},
	{"auth-service", "Login latency above SLO", "p95 login latency at 2.1 s.", eventv1.Priority_P2, true},
	{"inventory", "Stock sync job failing", "The nightly sync with the warehouse stops on a timeout.", eventv1.Priority_P3, false},
	{"notification", "Emails delayed", "The email queue holds 12k messages.", eventv1.Priority_P4, false},
	{"order-service", "Orders stuck in pending", "Payment callbacks are not consumed.", eventv1.Priority_P1, true},
}

var people = []string{"alice.martin", "bruno.diaz", "chloe.nguyen", "david.okafor", "emma.rossi", "farid.benali"}

// history spreads 30 days of ordinary activity before the story of the day.
func (b *builder) history() {
	day := b.now.Truncate(24 * time.Hour)
	versions := map[string][3]int{}
	for _, s := range deployable {
		versions[s.name] = s.version
	}
	for d := 30; d >= 1; d-- {
		date := day.AddDate(0, 0, -d)
		weekend := date.Weekday() == time.Saturday || date.Weekday() == time.Sunday
		deploys := 4 + b.rng.IntN(6)
		if weekend {
			deploys = b.rng.IntN(2)
		}
		var lastDeploy *eventv1.Event
		for range deploys {
			s := deployable[b.rng.IntN(len(deployable))]
			v := versions[s.name]
			v[2]++
			if b.rng.IntN(5) == 0 && v[1] < s.version[1]+2 {
				v[1], v[2] = v[1]+1, 0
			}
			versions[s.name] = v
			version := fmt.Sprintf("v%d.%d.%d", v[0], v[1], v[2])
			start := date.Add(time.Duration(8*60+b.rng.IntN(9*60)) * time.Minute)
			who := people[b.rng.IntN(len(people))]
			// A release goes through preproduction first.
			b.add(change{
				title: fmt.Sprintf("Deploy %s %s", s.name, version), message: "Release " + version,
				service: s.name, owner: who, source: "github-actions", typ: eventv1.Type_deployment,
				status: eventv1.Status_success, env: eventv1.Environment_preproduction, priority: eventv1.Priority_P3,
				start: start.Add(-90 * time.Minute), end: at(start.Add(-82 * time.Minute)),
			})
			status := eventv1.Status_success
			if b.rng.IntN(12) == 0 {
				status = eventv1.Status_failure
			}
			if last, ok := b.deployedAt[s.name]; status == eventv1.Status_success && (!ok || start.After(last)) {
				b.deployed[s.name], b.deployedAt[s.name] = version, start
			}
			lastDeploy = b.add(change{
				title: fmt.Sprintf("Deploy %s %s", s.name, version), message: "Release " + version,
				service: s.name, owner: who, source: "github-actions", typ: eventv1.Type_deployment,
				status: status, env: eventv1.Environment_production, priority: eventv1.Priority_P3,
				start: start, end: at(start.Add(time.Duration(4+b.rng.IntN(12)) * time.Minute)),
				pr:           fmt.Sprintf("https://github.com/acme/%s/pull/%d", s.name, 100+b.rng.IntN(800)),
				stakeHolders: []string{s.owner},
			})
		}
		if !weekend && b.rng.IntN(2) == 0 {
			op := operations[b.rng.IntN(len(operations))]
			start := date.Add(time.Duration(7*60+b.rng.IntN(10*60)) * time.Minute)
			b.add(change{
				title: op.title, message: op.message, service: op.service, owner: people[b.rng.IntN(len(people))],
				source: "runbook", typ: eventv1.Type_operation, status: eventv1.Status_done,
				env: eventv1.Environment_production, priority: eventv1.Priority_P3,
				start: start, end: at(start.Add(time.Duration(15+b.rng.IntN(90)) * time.Minute)),
			})
		}
		if b.rng.IntN(5) == 0 {
			dr := drifts[b.rng.IntN(len(drifts))]
			start := date.Add(time.Duration(6*60+b.rng.IntN(12*60)) * time.Minute)
			b.add(change{
				title: dr.title, message: dr.message, service: dr.service, owner: "terraform-drift-bot",
				source: "terraform", typ: eventv1.Type_drift, status: eventv1.Status_done,
				env: eventv1.Environment_production, priority: eventv1.Priority_P3,
				start: start, end: at(start.Add(time.Duration(2+b.rng.IntN(20)) * time.Hour)),
			})
		}
		if !weekend && b.rng.IntN(3) == 0 {
			b.add(change{
				title: "Invoice reconciliation robot", message: "Monthly invoices matched against payments.",
				service: "billing-robot", owner: "finance-ops", source: "uipath", typ: eventv1.Type_rpa_usage,
				status: eventv1.Status_success, env: eventv1.Environment_production, priority: eventv1.Priority_P5,
				start: date.Add(6 * time.Hour), end: at(date.Add(6*time.Hour + 35*time.Minute)),
			})
		}
		// An incident every few days, sometimes caused by the last deployment.
		if d%4 == 1 && lastDeploy != nil {
			inc := incidents[b.rng.IntN(len(incidents))]
			start := lastDeploy.Attributes.EndDate.AsTime().Add(time.Duration(5+b.rng.IntN(40)) * time.Minute)
			related := ""
			if lastDeploy.Attributes.Service == inc.service {
				related = lastDeploy.Metadata.Id
			}
			b.add(change{
				title: inc.title, message: inc.message, service: inc.service, owner: "on-call",
				source: "pagerduty", typ: eventv1.Type_incident, status: eventv1.Status_close,
				env: eventv1.Environment_production, priority: inc.priority, impact: inc.impact,
				start: start, end: at(start.Add(time.Duration(20+b.rng.IntN(180)) * time.Minute)),
				relatedID: related, ticket: fmt.Sprintf("INC-%d", 2000+d),
			})
		}
	}
}

// story is the incident of the day, the same as on the website: payment-api
// v2.4.0 went out twelve minutes before payments started to slow down.
func (b *builder) story() {
	n := b.now
	b.add(change{
		title: "Reindex products", message: "Full reindex of the products index after the mapping change.",
		service: "search", owner: "chloe.nguyen", source: "runbook", typ: eventv1.Type_operation,
		status: eventv1.Status_done, env: eventv1.Environment_production, priority: eventv1.Priority_P3,
		start: n.Add(-80 * time.Minute), end: at(n.Add(-45 * time.Minute)),
	})
	b.deployed["checkout"], b.deployed["payment-api"] = "v4.12.0", "v2.4.0"
	b.add(change{
		title: "Deploy checkout v4.12.0", message: "Release v4.12.0: new address form.",
		service: "checkout", owner: "bruno.diaz", source: "github-actions", typ: eventv1.Type_deployment,
		status: eventv1.Status_success, env: eventv1.Environment_production, priority: eventv1.Priority_P3,
		start: n.Add(-70 * time.Minute), end: at(n.Add(-62 * time.Minute)),
		pr: "https://github.com/acme/checkout/pull/812",
	})
	b.add(change{
		title: "Security group changed outside Terraform", message: "An ingress rule on sg-prod-api was added by hand.",
		service: "infra-core", owner: "terraform-drift-bot", source: "terraform", typ: eventv1.Type_drift,
		status: eventv1.Status_open, env: eventv1.Environment_production, priority: eventv1.Priority_P2,
		start: n.Add(-35 * time.Minute),
	})
	deploy := b.add(change{
		title: "Deploy payment-api v2.4.0", message: "Release v2.4.0: retry policy for the card provider.",
		service: "payment-api", owner: "alice.martin", source: "github-actions", typ: eventv1.Type_deployment,
		status: eventv1.Status_success, env: eventv1.Environment_production, priority: eventv1.Priority_P2,
		start: n.Add(-26 * time.Minute), end: at(n.Add(-18 * time.Minute)),
		pr:           "https://github.com/acme/payment-api/pull/123",
		stakeHolders: []string{"payments"},
	})
	incident := b.add(change{
		title: "payment-api answers slowly", message: "p95 latency at 3.4 s on POST /payments, card checkouts time out.",
		service: "payment-api", owner: "on-call", source: "pagerduty", typ: eventv1.Type_incident,
		status: eventv1.Status_open, env: eventv1.Environment_production, priority: eventv1.Priority_P1, impact: true,
		start: n.Add(-12 * time.Minute), relatedID: deploy.Metadata.Id, ticket: "INC-2431",
		stakeHolders: []string{"payments", "support"},
	})
	b.add(change{
		title: "Deploy auth-service v3.8.0", message: "Release v3.8.0: session store migration.",
		service: "auth-service", owner: "david.okafor", source: "github-actions", typ: eventv1.Type_deployment,
		status: eventv1.Status_planned, env: eventv1.Environment_production, priority: eventv1.Priority_P3,
		start: n.Add(30 * time.Minute), end: at(n.Add(45 * time.Minute)),
	})
	b.add(change{
		title: "Database maintenance window", message: "Minor version upgrade of the orders database.",
		service: "order-service", owner: "emma.rossi", source: "runbook", typ: eventv1.Type_operation,
		status: eventv1.Status_waiting_approval, env: eventv1.Environment_production, priority: eventv1.Priority_P2,
		start: n.Add(26 * time.Hour), end: at(n.Add(28 * time.Hour)),
	})
	// Nobody deploys payment-api while the incident is open.
	b.locks = append(b.locks, &lockv1.Lock{
		Id: uuid.NewString(), Service: "payment-api", Who: "on-call", CreatedAt: timestamppb.New(n.Add(-10 * time.Minute)),
		Environment: "production", Resource: "deployment", EventId: incident.Metadata.Id,
		ExpiresAt: timestamppb.New(n.Add(4 * time.Hour)),
	})
	b.locks = append(b.locks, &lockv1.Lock{
		Id: uuid.NewString(), Service: "search", Who: "chloe.nguyen", CreatedAt: timestamppb.New(n.Add(-2 * time.Hour)),
		Environment: "preproduction", Resource: "operation",
	})
}

func freezes(now time.Time) []store.Freeze {
	day := now.Truncate(24 * time.Hour)
	// Fridays 16:00 to Mondays 08:00, every week.
	friday := day
	for friday.Weekday() != time.Friday {
		friday = friday.AddDate(0, 0, -1)
	}
	until := day.AddDate(0, 6, 0)
	return []store.Freeze{
		{
			ID: uuid.NewString(), Title: "Weekend freeze", Description: "No production change over the weekend.",
			Environments: []string{"production"}, StartsAt: friday.Add(16 * time.Hour), EndsAt: friday.AddDate(0, 0, 3).Add(8 * time.Hour),
			CreatedBy: "platform", RepeatWeeks: 1, RepeatUntil: &until, TimeZone: "UTC",
		},
		{
			ID: uuid.NewString(), Title: "Quarter close", Description: "Finance closes the quarter: billing and payments stay as they are.",
			Strict: true, Environments: []string{"production"}, Services: []string{"payment-api", "checkout", "billing-robot"},
			StartsAt: day.AddDate(0, 0, 3), EndsAt: day.AddDate(0, 0, 6), CreatedBy: "finance-ops", TimeZone: "UTC",
		},
	}
}

func catalogs(now time.Time, deployed map[string]string) []*catalogv1.Catalog {
	created := timestamppb.New(now.AddDate(0, -8, 0))
	updated := timestamppb.New(now.AddDate(0, 0, -2))
	sla := func(level catalogv1.SLALevel, uptime float64) *catalogv1.SLA {
		return &catalogv1.SLA{Level: level, UptimePercentage: wrapperspb.Double(uptime)}
	}
	slack := func(team string) []*catalogv1.CommunicationChannel {
		return []*catalogv1.CommunicationChannel{{Type: catalogv1.CommunicationType_slack, Name: "#team-" + team, Url: "https://slack.com/app_redirect?channel=team-" + team}}
	}
	grafana := func(name string) []*catalogv1.DashboardLink {
		return []*catalogv1.DashboardLink{{Type: catalogv1.DashboardType_grafana, Name: name + " overview", Url: "https://grafana.example.com/d/" + name}}
	}
	uses := func(chart, lib string) []*catalogv1.UsedDeliverable {
		return []*catalogv1.UsedDeliverable{
			{Name: "service-chart", Type: catalogv1.Type_chart, VersionUsed: chart},
			{Name: "go-common", Type: catalogv1.Type_library, VersionUsed: lib},
		}
	}
	svc := func(name, owner, desc string, lang catalogv1.Languages, level catalogv1.SLALevel, uptime float64, version string, needs []string, chart, lib string) *catalogv1.Catalog {
		return &catalogv1.Catalog{
			Name: name, Type: catalogv1.Type_project, Languages: lang, Owner: owner, Version: version,
			Description: desc, Repository: "https://github.com/acme/" + name, CreatedAt: created, UpdatedAt: updated,
			DependenciesIn: needs, Sla: sla(level, uptime), Platform: catalogv1.Platform_kubernetes,
			UsedDeliverables: uses(chart, lib), CommunicationChannels: slack(owner), DashboardLinks: grafana(name),
		}
	}
	deliverable := func(name, owner, desc string, typ catalogv1.Type, lang catalogv1.Languages, versions []string, reference string) *catalogv1.Catalog {
		latest := versions[len(versions)-1]
		return &catalogv1.Catalog{
			Name: name, Type: typ, Languages: lang, Owner: owner, Version: latest, Description: desc,
			Repository: "https://github.com/acme/" + name, CreatedAt: created, UpdatedAt: updated,
			AvailableVersions: versions, LatestVersion: latest, ReferenceVersion: reference,
		}
	}
	G, K, T, P := catalogv1.Languages_golang, catalogv1.Languages_kotlin, catalogv1.Languages_typescript, catalogv1.Languages_python
	C, H, M := catalogv1.SLALevel_critical, catalogv1.SLALevel_high, catalogv1.SLALevel_medium
	list := []*catalogv1.Catalog{
		svc("auth-service", "identity", "Sign-in, sessions and tokens.", G, C, 99.95, "v3.7.2", nil, "2.3.0", "1.9.0"),
		svc("payment-api", "payments", "Card payments through the payment provider.", G, C, 99.95, "v2.4.0", []string{"auth-service"}, "2.3.0", "1.9.0"),
		svc("checkout", "payments", "Cart to order: address, delivery, payment.", K, C, 99.9, "v4.12.0", []string{"auth-service", "payment-api", "inventory"}, "2.2.1", "1.8.4"),
		svc("user-service", "identity", "Profiles and preferences.", G, H, 99.9, "v1.15.3", []string{"auth-service"}, "2.3.0", "1.9.0"),
		svc("api-gateway", "platform", "Public API entry point and rate limiting.", G, C, 99.95, "v5.2.0", []string{"auth-service", "catalog-api", "search"}, "2.3.0", "1.9.0"),
		svc("web-frontend", "web", "The shop website.", T, H, 99.9, "v8.31.0", []string{"api-gateway"}, "2.1.0", ""),
		svc("mobile-bff", "web", "Backend for the mobile apps.", T, H, 99.9, "v2.9.1", []string{"api-gateway"}, "2.3.0", ""),
		svc("order-service", "fulfilment", "Orders and their lifecycle.", K, H, 99.9, "v3.3.0", []string{"checkout", "notification"}, "2.2.1", "1.8.4"),
		svc("inventory", "fulfilment", "Stock levels and reservations.", K, M, 99.5, "v2.0.7", nil, "1.9.0", "1.7.0"),
		svc("search", "discovery", "Product search.", P, H, 99.5, "v6.4.2", []string{"catalog-api"}, "2.3.0", ""),
		svc("catalog-api", "discovery", "Products, prices and media.", G, H, 99.9, "v4.1.0", nil, "2.3.0", "1.9.0"),
		svc("notification", "platform", "Emails, SMS and push notifications.", G, M, 99.5, "v1.22.0", nil, "2.0.0", "1.6.2"),
		deliverable("service-chart", "platform", "Helm chart every service is deployed with.", catalogv1.Type_chart, catalogv1.Languages_helm, []string{"1.9.0", "2.0.0", "2.1.0", "2.2.1", "2.3.0"}, "2.3.0"),
		deliverable("go-common", "platform", "Shared Go library: logging, tracing, config.", catalogv1.Type_library, G, []string{"1.6.2", "1.7.0", "1.8.4", "1.9.0"}, "1.9.0"),
		deliverable("terraform-aws-eks", "platform", "Terraform module of the EKS clusters.", catalogv1.Type_module, catalogv1.Languages_terraform, []string{"19.0.0", "20.1.0", "20.2.0"}, "20.2.0"),
	}
	infra := &catalogv1.Catalog{
		Name: "infra-core", Type: catalogv1.Type_module, Languages: catalogv1.Languages_terraform, Owner: "platform",
		Version: "v12.4.0", Description: "Network, clusters and databases of production.", Repository: "https://github.com/acme/infra-core",
		CreatedAt: created, UpdatedAt: updated, Platform: catalogv1.Platform_multi_cloud,
		UsedDeliverables: []*catalogv1.UsedDeliverable{{Name: "terraform-aws-eks", Type: catalogv1.Type_module, VersionUsed: "20.1.0"}},
	}
	// Drop empty library references for services that do not use Go, and
	// show the version that the history left in production.
	for _, c := range list {
		if v, ok := deployed[c.Name]; ok {
			c.Version = v
		}
		kept := c.UsedDeliverables[:0]
		for _, u := range c.UsedDeliverables {
			if u.VersionUsed != "" {
				kept = append(kept, u)
			}
		}
		c.UsedDeliverables = kept
	}
	return append(list, infra)
}
