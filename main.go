package main

import (
	// The runtime image has no time zone database: freezes and the Slack bot
	// keep their hours in a named zone.
	_ "time/tzdata"

	"github.com/bananaops/tracker/cmd"
)

func main() {
	cmd.Execute()
}
