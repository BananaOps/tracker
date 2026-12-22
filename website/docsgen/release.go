package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

// Release is the latest version of Tracker, as release-please recorded it.
type Release struct {
	Version string
	Date    time.Time
}

// ISODate is the date as 2006-01-02.
func (r Release) ISODate() string { return r.Date.Format("2006-01-02") }

// LongDate is the date as January 2, 2006.
func (r Release) LongDate() string { return r.Date.Format("January 2, 2006") }

// NotesURL is the GitHub page of the release.
func (r Release) NotesURL() string {
	return "https://github.com/BananaOps/tracker/releases/tag/tracker-" + r.Version
}

var changelogHeading = regexp.MustCompile(`(?m)^## \[([0-9][^\]]*)\]\([^)]*\) \((\d{4}-\d{2}-\d{2})\)`)

// readRelease takes the version from .release-please-manifest.json and its
// date from the matching CHANGELOG.md heading. No network: the image builds
// offline and always matches the commit it is built from.
func readRelease(repo string) (Release, error) {
	raw, err := os.ReadFile(filepath.Join(repo, ".release-please-manifest.json"))
	if err != nil {
		return Release{}, err
	}
	var manifest map[string]string
	if err := json.Unmarshal(raw, &manifest); err != nil {
		return Release{}, fmt.Errorf("release manifest: %w", err)
	}
	version := manifest["."]
	if version == "" {
		return Release{}, fmt.Errorf("release manifest: no version for the root package")
	}
	changelog, err := os.ReadFile(filepath.Join(repo, "CHANGELOG.md"))
	if err != nil {
		return Release{}, err
	}
	return releaseFrom(version, string(changelog))
}

func releaseFrom(version, changelog string) (Release, error) {
	for _, m := range changelogHeading.FindAllStringSubmatch(changelog, -1) {
		if m[1] == version {
			date, err := time.Parse("2006-01-02", m[2])
			return Release{Version: version, Date: date}, err
		}
	}
	return Release{}, fmt.Errorf("CHANGELOG.md has no entry for %s", version)
}
