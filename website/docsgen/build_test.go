package main

import (
	"encoding/json"
	"html"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/yuin/goldmark/ast"
)

func TestSlugFor(t *testing.T) {
	for source, want := range map[string]string{
		"docs/LOCKS.md":             "locks",
		"docs/MCP_SERVER.md":        "mcp-server",
		"docs/api-specification.md": "api-specification",
		"helm/tracker/README.md":    "helm",
		"CONTRIBUTING.md":           "contributing",
	} {
		if got := slugFor(source); got != want {
			t.Errorf("slugFor(%q) = %q, want %q", source, got, want)
		}
	}
}

func TestReleaseFrom(t *testing.T) {
	changelog := "# Changelog\n\n## [0.23.0](https://x/compare/v0.22.0...v0.23.0) (2026-12-10)\n\n## [0.22.0](https://x) (2026-11-12)\n"
	r, err := releaseFrom("0.22.0", changelog)
	if err != nil {
		t.Fatal(err)
	}
	if r.ISODate() != "2026-11-12" || r.LongDate() != "November 12, 2026" {
		t.Errorf("got %s / %s", r.ISODate(), r.LongDate())
	}
	if _, err := releaseFrom("9.9.9", changelog); err == nil {
		t.Error("a version missing from the changelog must fail")
	}
}

func TestGitHubIDs(t *testing.T) {
	ids := &githubIDs{seen: map[string]int{}}
	for value, want := range []struct{ in, out string }{
		{"Single sign-on (OpenID Connect)", "single-sign-on-openid-connect"},
		{"🔐 Authentification", "-authentification"},
		{"Use `DEMO_MODE`", "use-demo_mode"},
		{"Examples", "examples"},
		{"Examples", "examples-1"},
	} {
		if got := string(ids.Generate([]byte(want.in), ast.KindHeading)); got != want.out {
			t.Errorf("%d: Generate(%q) = %q, want %q", value, want.in, got, want.out)
		}
	}
}

// fakeRepo writes a small repository with the given files.
func fakeRepo(t *testing.T, files map[string]string) (repo, site string) {
	t.Helper()
	repo = t.TempDir()
	defaults := map[string]string{
		".release-please-manifest.json": `{".": "1.2.3"}`,
		"CHANGELOG.md":                  "## [1.2.3](https://x) (2026-12-01)\n",
		"site/index.html":               "<p>{{VERSION}} {{RELEASE_DATE}}</p>",
	}
	for name, body := range defaults {
		if _, ok := files[name]; !ok {
			files[name] = body
		}
	}
	for name, body := range files {
		p := filepath.Join(repo, name)
		if err := os.MkdirAll(filepath.Dir(p), 0o750); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	return repo, filepath.Join(repo, "site")
}

func TestLinksAreRewritten(t *testing.T) {
	repo, site := fakeRepo(t, map[string]string{
		"docs/README.md": "# Docs\n\n## Use\n\n- [Locks](./LOCKS.md)\n- [Helm](../helm/tracker/README.md)\n- [Design](./design-system/README.md)\n",
		"docs/LOCKS.md": "# Locks\n\nTake one. See the [chart](../helm/tracker/README.md#values), the [manifest](./app.yaml), " +
			"the [code](../server/lock.go) and [below](#expiry).\n\n## Expiry\n\nText.\n",
		"docs/app.yaml":          "a: 1\n",
		"helm/tracker/README.md": "# Chart\n\n## Values\n\nSee [locks](../../docs/LOCKS.md#expiry).\n",
	})
	out := t.TempDir()
	b, err := NewBuilder(repo, site, out, "https://example.org/")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := b.Build(); err != nil {
		t.Fatal(err)
	}
	page := read(t, out, "docs/locks/index.html")
	for _, want := range []string{
		`href="/docs/helm/#values"`,
		`href="/docs/app.yaml"`,
		`href="https://github.com/BananaOps/tracker/blob/main/server/lock.go"`,
		`href="#expiry"`,
		`<h2 id="expiry">`,
		`<link rel="canonical" href="https://example.org/docs/locks/">`,
	} {
		if !strings.Contains(page, want) {
			t.Errorf("locks page has no %s", want)
		}
	}
	if !strings.Contains(read(t, out, "docs/helm/index.html"), `href="/docs/locks/#expiry"`) {
		t.Error("the chart page does not link to the locks page")
	}
	if strings.Contains(read(t, out, "docs/index.html"), `href="/docs/design-system`) {
		t.Error("the design system must stay on GitHub")
	}
	if read(t, out, "docs/app.yaml") != "a: 1\n" {
		t.Error("linked files of docs/ are copied")
	}
	if got := read(t, out, "index.html"); got != "<p>1.2.3 2026-12-01</p>" {
		t.Errorf("landing page: %q", got)
	}
}

func TestBrokenAnchorFails(t *testing.T) {
	repo, site := fakeRepo(t, map[string]string{
		"docs/README.md": "# Docs\n\n## Use\n\n- [A](./A.md)\n- [B](./B.md)\n",
		"docs/A.md":      "# A\n\nSee [B](./B.md#nowhere).\n",
		"docs/B.md":      "# B\n\n## Somewhere\n",
	})
	b, err := NewBuilder(repo, site, t.TempDir(), "https://example.org")
	if err != nil {
		t.Fatal(err)
	}
	_, err = b.Build()
	if err == nil || !strings.Contains(err.Error(), "docs/A.md: ./B.md#nowhere") {
		t.Fatalf("want a broken link error, got %v", err)
	}
}

// TestRepository builds the real site: every page renders, every link
// between pages resolves, and the landing page's structured data stays
// valid and in step with the visible FAQ.
func TestRepository(t *testing.T) {
	out := t.TempDir()
	b, err := NewBuilder("../..", "../public", out, "https://tracker.bananaops.cloud")
	if err != nil {
		t.Fatal(err)
	}
	n, err := b.Build()
	if err != nil {
		t.Fatal(err)
	}
	if n < 10 {
		t.Fatalf("only %d pages", n)
	}

	landing := read(t, out, "index.html")
	if strings.Contains(landing, "{{") {
		t.Error("the landing page keeps a placeholder")
	}
	m := regexp.MustCompile(`(?s)<script type="application/ld\+json">(.*?)</script>`).FindStringSubmatch(landing)
	if m == nil {
		t.Fatal("no JSON-LD on the landing page")
	}
	var ld struct {
		Graph []map[string]any `json:"@graph"`
	}
	if err := json.Unmarshal([]byte(m[1]), &ld); err != nil {
		t.Fatalf("JSON-LD: %v", err)
	}
	faqs := 0
	for _, node := range ld.Graph {
		switch node["@type"] {
		case "SoftwareApplication":
			if node["softwareVersion"] != b.release.Version {
				t.Errorf("softwareVersion %v, want %s", node["softwareVersion"], b.release.Version)
			}
		case "FAQPage":
			for _, q := range node["mainEntity"].([]any) {
				q := q.(map[string]any)
				answer := q["acceptedAnswer"].(map[string]any)["text"].(string)
				for _, text := range []string{q["name"].(string), answer} {
					if !strings.Contains(landing, html.EscapeString(text)) {
						t.Errorf("FAQPage text not visible on the page: %q", text)
					}
				}
				faqs++
			}
		}
	}
	if faqs == 0 {
		t.Error("no FAQ in the structured data")
	}

	sitemap := read(t, out, "sitemap.xml")
	for _, p := range b.pages {
		if !strings.Contains(sitemap, "https://tracker.bananaops.cloud"+p.URL()) {
			t.Errorf("sitemap misses %s", p.URL())
		}
		if !strings.Contains(read(t, out, "llms.txt"), p.URL()) {
			t.Errorf("llms.txt misses %s", p.URL())
		}
	}
	for _, name := range []string{"404.html", "llms-full.txt", "docs/index.html", "robots.txt", "site.webmanifest"} {
		if read(t, out, name) == "" {
			t.Errorf("%s is empty", name)
		}
	}
	if _, err := time.Parse("2006-01-02", b.release.ISODate()); err != nil {
		t.Error(err)
	}
}

func read(t *testing.T, dir, name string) string {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(dir, name)) // #nosec G304 -- test output
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestSummaryKeepsWholeSentences(t *testing.T) {
	long := strings.Repeat("word ", 40)
	for in, want := range map[string]string{
		"Short.":                         "Short.",
		"One sentence. " + long:          "One sentence.",
		"First one. Second one. " + long: "First one. Second one.",
		long:                             strings.TrimSpace(long[:strings.LastIndex(long[:160], " ")]) + "…",
	} {
		if got := summary(strings.TrimSpace(in), 160); got != want {
			t.Errorf("summary(%.30q) = %q, want %q", in, got, want)
		}
	}
}

func TestDates(t *testing.T) {
	repo, site := fakeRepo(t, map[string]string{
		"docs/README.md": "# Docs\n\n## Use\n\n- [A](./A.md)\n",
		"docs/A.md":      "# A\n\nText.\n",
		"dates.tsv":      "docs/A.md\t2025-01-02\t2026-03-04\n",
	})
	out := t.TempDir()
	b, err := NewBuilder(repo, site, out, "https://example.org")
	if err != nil {
		t.Fatal(err)
	}
	b.DatesFile = filepath.Join(repo, "dates.tsv")
	if _, err := b.Build(); err != nil {
		t.Fatal(err)
	}
	page := read(t, out, "docs/a/index.html")
	for _, want := range []string{`"datePublished":"2025-01-02"`, `"dateModified":"2026-03-04"`, `<time datetime="2026-03-04">`} {
		if !strings.Contains(page, want) {
			t.Errorf("page has no %s", want)
		}
	}
	// Without git nor a saved date, the release date.
	if !strings.Contains(read(t, out, "sitemap.xml"), "<loc>https://example.org/docs/</loc><lastmod>2026-12-01</lastmod>") {
		t.Error("the documentation home falls back to the release date")
	}
}

func TestRepositoryDatesComeFromGit(t *testing.T) {
	d, err := gitDates("../..", "docs/LOCKS.md")
	if err != nil {
		t.Skip("no git history:", err)
	}
	if d.Published > d.Modified || d.Published < "2024" {
		t.Errorf("dates %+v", d)
	}
}
