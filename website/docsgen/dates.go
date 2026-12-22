package main

import (
	"bufio"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// landingSource is the landing page, dated like a documentation page.
const landingSource = "website/public/index.html"

// Dates are when a page first appeared and when it last changed, as
// YYYY-MM-DD.
type Dates struct{ Published, Modified string }

// gitDates reads the dates of a file from the git history of the repository.
// It fails without git or outside a clone.
func gitDates(repo, source string) (Dates, error) {
	out, err := exec.Command("git", "-C", repo, "log", "--follow", "--format=%cs", "--", source).Output() // #nosec G204 -- fixed command, repository paths
	if err != nil {
		return Dates{}, err
	}
	lines := strings.Fields(string(out))
	if len(lines) == 0 {
		return Dates{}, fmt.Errorf("%s has no history", source)
	}
	return Dates{Published: lines[len(lines)-1], Modified: lines[0]}, nil
}

// readDatesFile reads the dates that -write-dates saved: the image is built
// without the git history, so CI writes them before the build.
func readDatesFile(name string) (map[string]Dates, error) {
	f, err := os.Open(name) // #nosec G304 -- file named on the command line
	if err != nil {
		return nil, err
	}
	defer func() { _ = f.Close() }()
	dates := map[string]Dates{}
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		fields := strings.Split(scanner.Text(), "\t")
		if len(fields) == 3 {
			dates[fields[0]] = Dates{Published: fields[1], Modified: fields[2]}
		}
	}
	return dates, scanner.Err()
}

// loadDates dates every page: from git when the repository is a clone, else
// from the dates file, else the release date.
func (b *Builder) loadDates(file string) {
	saved, _ := readDatesFile(file) // missing outside CI: fall back to the release
	b.dates = map[string]Dates{}
	for _, source := range b.sources() {
		d, err := gitDates(b.repo, source)
		if err != nil {
			var ok bool
			if d, ok = saved[source]; !ok {
				d = Dates{Published: b.release.ISODate(), Modified: b.release.ISODate()}
			}
		}
		b.dates[source] = d
	}
}

// WriteDates saves the git dates of every page, for a build without git.
func (b *Builder) WriteDates(name string) error {
	var sb strings.Builder
	for _, source := range b.sources() {
		d, err := gitDates(b.repo, source)
		if err != nil {
			return err
		}
		fmt.Fprintf(&sb, "%s\t%s\t%s\n", source, d.Published, d.Modified)
	}
	return os.WriteFile(filepath.Clean(name), []byte(sb.String()), 0o600)
}

func (b *Builder) sources() []string {
	all := []string{landingSource, b.home.Source}
	for _, p := range b.pages {
		all = append(all, p.Source)
	}
	return all
}
