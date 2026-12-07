package slackbot

import (
	"errors"
	"fmt"
	"strings"
	"time"
	_ "time/tzdata" // the container image may carry no time zone database

	eventv1 "github.com/bananaops/tracker/generated/proto/event/v1alpha1"
	"github.com/robfig/cron/v3"
)

const defaultDigestSchedule = "0 8 * * *"

// Config holds the settings of the Slack bot. The variables keep the names
// they had in tracker-slack, the separate application the bot replaces.
type Config struct {
	BotToken      string
	SigningSecret string
	Workspace     string
	// Channels maps an event type to the channel its messages go to. A type
	// without a channel is not posted.
	Channels map[eventv1.Type]string
	Location *time.Location
	// DigestSchedule is a cron expression read in Location. Empty: no digest.
	DigestSchedule string
}

// Enabled reports whether the bot is configured.
func (c Config) Enabled() bool { return c.BotToken != "" && c.SigningSecret != "" }

// LoadConfig reads the configuration of the bot from the environment. The bot
// is disabled, without error, when neither the token nor the secret is set.
func LoadConfig(lookup func(string) (string, bool)) (Config, error) {
	get := func(names ...string) string {
		for _, name := range names {
			if v, _ := lookup(name); strings.TrimSpace(v) != "" {
				return strings.TrimSpace(v)
			}
		}
		return ""
	}

	cfg := Config{
		BotToken:      get("SLACK_BOT_TOKEN"),
		SigningSecret: get("SLACK_SIGNING_SECRET"),
		Workspace:     get("TRACKER_SLACK_WORKSPACE", "SLACK_WORKSPACE"),
		Channels:      map[eventv1.Type]string{},
		Location:      time.UTC,
	}
	if cfg.BotToken == "" && cfg.SigningSecret == "" {
		return cfg, nil
	}
	if !cfg.Enabled() {
		return cfg, errors.New("SLACK_BOT_TOKEN and SLACK_SIGNING_SECRET must be set together")
	}

	for eventType, name := range map[eventv1.Type]string{
		eventv1.Type_deployment: "TRACKER_DEPLOYMENT_CHANNEL",
		eventv1.Type_operation:  "TRACKER_OPERATION_CHANNEL",
		eventv1.Type_drift:      "TRACKER_DRIFT_CHANNEL",
		eventv1.Type_incident:   "TRACKER_INCIDENT_CHANNEL",
		eventv1.Type_rpa_usage:  "TRACKER_RPA_USAGE_CHANNEL",
	} {
		if channel := get(name); channel != "" {
			cfg.Channels[eventType] = channel
		}
	}

	if name := get("TRACKER_TIMEZONE"); name != "" {
		location, err := time.LoadLocation(name)
		if err != nil {
			return cfg, fmt.Errorf("TRACKER_TIMEZONE: %w", err)
		}
		cfg.Location = location
	}

	switch schedule := get("TRACKER_SLACK_CRON_MESSAGE"); schedule {
	case "":
		cfg.DigestSchedule = defaultDigestSchedule
	case "off":
	default:
		if _, err := cron.ParseStandard(schedule); err != nil {
			return cfg, fmt.Errorf("TRACKER_SLACK_CRON_MESSAGE: %w", err)
		}
		cfg.DigestSchedule = schedule
	}
	return cfg, nil
}
