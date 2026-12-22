package main

import (
	"bufio"
	"bytes"
	"embed"
	"encoding/json"
	"fmt"
	"html/template"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	texttemplate "text/template"
)

//go:embed templates/*.html templates/*.txt templates/*.xml
var templateFS embed.FS

const (
	repoURL  = "https://github.com/BananaOps/tracker"
	blobURL  = repoURL + "/blob/main/"
	docsRoot = "docs"
	docsHome = "docs/README.md"
)

// Section is a group of pages in the navigation, as docs/README.md lists them.
type Section struct {
	Title string
	Pages []*Page
}

// Page is one Markdown file of the repository published under /docs/.
type Page struct {
	Source      string // repository path, such as docs/LOCKS.md
	Slug        string // locks; empty for the documentation home
	NavTitle    string // the title docs/README.md gives it
	Title       string // its first heading
	Description string
	Section     string
	Body        template.HTML
	TOC         []Heading
	Markdown    string
	ids         map[string]bool
	links       []link
	Prev, Next  *Page
	Dates       Dates
}

// Heading is an entry of the "On this page" list.
type Heading struct {
	ID, Text string
}

type link struct{ page, fragment, raw string }

// URL is the path of the page on the site.
func (p *Page) URL() string {
	if p.Slug == "" {
		return "/docs/"
	}
	return "/docs/" + p.Slug + "/"
}

// EditURL is the source of the page on GitHub.
func (p *Page) EditURL() string { return blobURL + p.Source }

// Builder renders the site.
type Builder struct {
	repo, site, out, base string
	release               Release
	sections              []Section
	pages                 []*Page          // navigation order
	bySource              map[string]*Page // repository path → page
	home                  *Page
	assets                map[string]bool        // repository paths copied under /docs/
	tmpl                  *template.Template     // pages
	text                  *texttemplate.Template // sitemap.xml, llms.txt: no HTML escaping
	dates                 map[string]Dates       // repository path → dates
	DatesFile             string                 // dates saved by -write-dates, for a build without git
}

// descriptions describe the pages whose source has no introduction to take
// one from, such as the changelog that release-please writes.
var descriptions = map[string]string{
	"CHANGELOG.md": "Release notes of BananaOps Tracker: the features, fixes and breaking changes of every version, newest first.",
}

// NewBuilder reads the release and the navigation.
func NewBuilder(repo, site, out, base string) (*Builder, error) {
	rel, err := readRelease(repo)
	if err != nil {
		return nil, err
	}
	b := &Builder{repo: repo, site: site, out: out, base: strings.TrimSuffix(base, "/"), release: rel,
		bySource: map[string]*Page{}, assets: map[string]bool{}}
	b.tmpl, err = template.New("").Funcs(template.FuncMap{
		"json": func(v any) (template.JS, error) {
			raw, err := json.Marshal(v)
			return template.JS(raw), err // #nosec G203 -- json.Marshal escapes <, > and &
		},
	}).ParseFS(templateFS, "templates/*.html")
	if err != nil {
		return nil, err
	}
	b.text, err = texttemplate.ParseFS(templateFS, "templates/*.txt", "templates/*.xml")
	if err != nil {
		return nil, err
	}
	return b, b.readNavigation()
}

var navItem = regexp.MustCompile(`^\s*[-*]\s+\[([^\]]+)\]\(([^)\s]+)\)`)

// readNavigation turns the sections and links of docs/README.md into the
// navigation. Links to Markdown files of the repository become pages; the
// rest stay links.
func (b *Builder) readNavigation() error {
	f, err := os.Open(filepath.Join(b.repo, docsHome))
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()
	b.home = &Page{Source: docsHome, NavTitle: "Overview"}
	b.bySource[docsHome] = b.home
	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := scanner.Text()
		if title, ok := strings.CutPrefix(line, "## "); ok {
			b.sections = append(b.sections, Section{Title: strings.TrimSpace(title)})
			continue
		}
		m := navItem.FindStringSubmatch(line)
		if m == nil || len(b.sections) == 0 || !strings.HasSuffix(strings.SplitN(m[2], "#", 2)[0], ".md") {
			continue
		}
		source := path.Clean(path.Join(docsRoot, m[2]))
		if !b.publishable(source) {
			continue
		}
		p := &Page{Source: source, Slug: slugFor(source), NavTitle: m[1], Section: b.sections[len(b.sections)-1].Title}
		sec := &b.sections[len(b.sections)-1]
		sec.Pages = append(sec.Pages, p)
		b.pages = append(b.pages, p)
		b.bySource[source] = p
	}
	if err := scanner.Err(); err != nil {
		return err
	}
	if len(b.pages) == 0 {
		return fmt.Errorf("%s lists no page", docsHome)
	}
	for i, p := range b.pages {
		if i > 0 {
			p.Prev = b.pages[i-1]
		}
		if i < len(b.pages)-1 {
			p.Next = b.pages[i+1]
		}
	}
	return nil
}

// publishable keeps the design system on GitHub: it documents the web
// interface's code, not the product.
func (b *Builder) publishable(source string) bool {
	return !strings.HasPrefix(source, "docs/design-system/")
}

// slugFor names the page of a Markdown file: docs/MCP_SERVER.md is
// mcp-server, helm/tracker/README.md is helm, CONTRIBUTING.md is contributing.
func slugFor(source string) string {
	name := strings.TrimSuffix(path.Base(source), ".md")
	if strings.EqualFold(name, "README") {
		dir := path.Dir(source)
		if dir == "helm/tracker" {
			return "helm"
		}
		name = path.Base(dir)
	}
	return strings.ReplaceAll(strings.ToLower(name), "_", "-")
}

// Build writes the whole site and returns the number of documentation pages.
func (b *Builder) Build() (int, error) {
	if err := os.MkdirAll(b.out, 0o750); err != nil {
		return 0, err
	}
	if err := b.copySite(); err != nil {
		return 0, err
	}
	b.loadDates(b.DatesFile)
	all := append([]*Page{b.home}, b.pages...)
	for _, p := range all {
		p.Dates = b.dates[p.Source]
		p.Description = descriptions[p.Source]
		if err := b.render(p); err != nil {
			return 0, fmt.Errorf("%s: %w", p.Source, err)
		}
	}
	if err := b.checkLinks(all); err != nil {
		return 0, err
	}
	for _, p := range all {
		if err := b.writePage(p); err != nil {
			return 0, err
		}
	}
	for source := range b.assets {
		if err := copyFile(filepath.Join(b.repo, source), filepath.Join(b.out, source)); err != nil {
			return 0, err
		}
	}
	for name, data := range map[string]any{
		"404.html":      b.pageData(nil, "Page not found"),
		"sitemap.xml":   b.pageData(nil, ""),
		"llms.txt":      b.pageData(nil, ""),
		"llms-full.txt": b.pageData(nil, ""),
	} {
		if err := b.execute(name, filepath.Join(b.out, name), data); err != nil {
			return 0, err
		}
	}
	return len(all), nil
}

// copySite copies the landing page and fills in the release.
func (b *Builder) copySite() error {
	replacer := strings.NewReplacer(
		"{{VERSION}}", b.release.Version,
		"{{RELEASE_DATE}}", b.release.ISODate(),
		"{{RELEASE_DATE_LONG}}", b.release.LongDate(),
		"{{RELEASE_URL}}", b.release.NotesURL(),
	)
	return filepath.WalkDir(b.site, func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		rel, err := filepath.Rel(b.site, p)
		if err != nil {
			return err
		}
		dst := filepath.Join(b.out, rel)
		if strings.HasSuffix(p, ".html") {
			raw, err := os.ReadFile(p) // #nosec G304 -- site files from the repository
			if err != nil {
				return err
			}
			if err := os.MkdirAll(filepath.Dir(dst), 0o750); err != nil {
				return err
			}
			return os.WriteFile(dst, []byte(replacer.Replace(string(raw))), 0o644) // #nosec G306 -- read-only files served by nginx
		}
		return copyFile(p, dst)
	})
}

// resolve turns a link of a Markdown file into a link of the site: a page of
// the documentation, a file copied with it, or the file on GitHub.
func (b *Builder) resolve(from *Page, dest string) string {
	if dest == "" || strings.HasPrefix(dest, "#") {
		if dest != "" {
			from.links = append(from.links, link{page: from.Source, fragment: dest[1:], raw: dest})
		}
		return dest
	}
	if strings.Contains(dest, "://") || strings.HasPrefix(dest, "mailto:") {
		return dest
	}
	target, fragment, _ := strings.Cut(dest, "#")
	source := path.Clean(path.Join(path.Dir(from.Source), target))
	suffix := ""
	if fragment != "" {
		suffix = "#" + fragment
	}
	if p, ok := b.bySource[source]; ok {
		from.links = append(from.links, link{page: source, fragment: fragment, raw: dest})
		return p.URL() + suffix
	}
	if strings.HasPrefix(source, docsRoot+"/") && !strings.HasSuffix(source, ".md") && fileExists(filepath.Join(b.repo, source)) {
		b.assets[source] = true
		return "/" + source
	}
	return blobURL + source + suffix
}

// checkLinks fails on a link to a missing section of a published page: a
// broken anchor on the site is a broken promise in the docs.
func (b *Builder) checkLinks(pages []*Page) error {
	var broken []string
	for _, p := range pages {
		for _, l := range p.links {
			target := b.bySource[l.page]
			if l.fragment != "" && !target.ids[l.fragment] {
				broken = append(broken, fmt.Sprintf("%s: %s (no such section)", p.Source, l.raw))
			}
		}
	}
	if len(broken) > 0 {
		sort.Strings(broken)
		return fmt.Errorf("broken links:\n  %s", strings.Join(broken, "\n  "))
	}
	return nil
}

func (b *Builder) writePage(p *Page) error {
	name := "page.html"
	if p == b.home {
		name = "home.html"
	}
	return b.execute(name, filepath.Join(b.out, filepath.FromSlash(strings.TrimPrefix(p.URL(), "/")), "index.html"), b.pageData(p, p.Title))
}

func (b *Builder) execute(name, dst string, data any) error {
	var buf bytes.Buffer
	exec := b.tmpl.ExecuteTemplate
	if !strings.HasSuffix(name, ".html") {
		exec = b.text.ExecuteTemplate
	}
	if err := exec(&buf, name, data); err != nil {
		return fmt.Errorf("%s: %w", name, err)
	}
	if err := os.MkdirAll(filepath.Dir(dst), 0o750); err != nil {
		return err
	}
	return os.WriteFile(dst, buf.Bytes(), 0o644) // #nosec G306 -- read-only files served by nginx
}

// PageData is what the templates see.
type PageData struct {
	Base     string
	Release  Release
	Sections []Section
	Pages    []*Page
	Home     *Page
	Page     *Page
	Title    string
	Landing  Dates
}

// Canonical is the absolute URL of the page.
func (d PageData) Canonical() string {
	if d.Page == nil {
		return d.Base + "/"
	}
	return d.Base + d.Page.URL()
}

// LD is the structured data of a documentation page: the article and where
// it sits in the site.
func (d PageData) LD() map[string]any {
	crumbs := []map[string]any{
		{"@type": "ListItem", "position": 1, "name": "Tracker", "item": d.Base + "/"},
		{"@type": "ListItem", "position": 2, "name": "Documentation", "item": d.Base + "/docs/"},
	}
	if d.Page != d.Home {
		crumbs = append(crumbs, map[string]any{"@type": "ListItem", "position": 3, "name": d.Page.Title, "item": d.Canonical()})
	}
	return map[string]any{
		"@context": "https://schema.org",
		"@graph": []map[string]any{
			{
				"@type": "TechArticle", "@id": d.Canonical() + "#article", "headline": d.Page.Title,
				"description": d.Page.Description, "url": d.Canonical(), "inLanguage": "en",
				"isPartOf":         map[string]string{"@id": d.Base + "/#website"},
				"about":            map[string]string{"@id": d.Base + "/#software"},
				"author":           map[string]string{"@id": d.Base + "/#org"},
				"publisher":        map[string]string{"@id": d.Base + "/#org"},
				"version":          d.Release.Version,
				"datePublished":    d.Page.Dates.Published,
				"dateModified":     d.Page.Dates.Modified,
				"image":            d.Base + "/img/og.png",
				"mainEntityOfPage": d.Canonical(),
			},
			{"@type": "BreadcrumbList", "itemListElement": crumbs},
		},
	}
}

func (b *Builder) pageData(p *Page, title string) PageData {
	return PageData{Base: b.base, Release: b.release, Sections: b.sections, Pages: b.pages, Home: b.home, Page: p, Title: title, Landing: b.dates[landingSource]}
}

func fileExists(p string) bool {
	info, err := os.Stat(p)
	return err == nil && !info.IsDir()
}

func copyFile(src, dst string) error {
	raw, err := os.ReadFile(src) // #nosec G304 -- repository files
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(dst), 0o750); err != nil {
		return err
	}
	return os.WriteFile(dst, raw, 0o644) // #nosec G306 -- read-only files served by nginx
}
