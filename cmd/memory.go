package cmd

import (
	"os"
	"runtime/debug"
	"strconv"
	"strings"
)

// limitMemory tells the Go runtime about the memory limit of the container, so
// that it collects garbage before the kernel kills the process. 10 % is left
// to what the runtime does not count. GOMEMLIMIT wins when it is set.
func limitMemory() {
	if os.Getenv("GOMEMLIMIT") != "" {
		return
	}
	raw, err := os.ReadFile("/sys/fs/cgroup/memory.max")
	if err != nil {
		return // not in a container, or cgroup v1
	}
	// "max" means no limit
	if limit, err := strconv.ParseInt(strings.TrimSpace(string(raw)), 10, 64); err == nil {
		debug.SetMemoryLimit(limit / 10 * 9)
	}
}
