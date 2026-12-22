package main

import (
	"bytes"
	"fmt"
	"html"
	"html/template"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"unicode"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/renderer"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"
)

var markdown = goldmark.New(
	goldmark.WithExtensions(extension.GFM),
	goldmark.WithParserOptions(parser.WithAutoHeadingID()),
	goldmark.WithRendererOptions(
		// Raw HTML stays out: the pages are built from the repository only, and
		// the site's CSP allows no inline script.
		renderer.WithNodeRenderers(util.Prioritized(headingRenderer{}, 100)),
	),
)

// render parses a page, rewrites its links, takes its title, description and
// sections, and renders its body.
func (b *Builder) render(p *Page) error {
	src, err := os.ReadFile(filepath.Join(b.repo, filepath.FromSlash(p.Source))) // #nosec G304 -- repository files
	if err != nil {
		return err
	}
	p.Markdown = string(src)
	ids := &githubIDs{seen: map[string]int{}}
	doc := markdown.Parser().Parse(text.NewReader(src), parser.WithContext(parser.NewContext(parser.WithIDs(ids))))

	var title ast.Node
	err = ast.Walk(doc, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			return ast.WalkContinue, nil
		}
		switch n := n.(type) {
		case *ast.Heading:
			if n.Level == 1 && title == nil {
				title = n
				p.Title = plainText(n, src)
			} else if n.Level == 2 {
				if id, ok := n.AttributeString("id"); ok {
					p.TOC = append(p.TOC, Heading{ID: string(id.([]byte)), Text: plainText(n, src)})
				}
			}
		case *ast.Paragraph:
			if p.Description == "" && title != nil {
				p.Description = summary(plainText(n, src), 160)
			}
		case *ast.Link:
			n.Destination = []byte(b.resolve(p, string(n.Destination)))
		case *ast.Image:
			n.Destination = []byte(b.resolve(p, string(n.Destination)))
		}
		return ast.WalkContinue, nil
	})
	if err != nil {
		return err
	}
	if title == nil {
		return fmt.Errorf("no title: the page must start with a level 1 heading")
	}
	// The template shows the title above the body.
	title.Parent().RemoveChild(title.Parent(), title)
	if p.Description == "" {
		p.Description = p.Title
	}
	p.ids = ids.all

	var buf bytes.Buffer
	if err := markdown.Renderer().Render(&buf, src, doc); err != nil {
		return err
	}
	p.Body = template.HTML(buf.String()) // #nosec G203 -- goldmark output, raw HTML disabled
	return nil
}

// plainText is the text of a node without its markup.
func plainText(n ast.Node, src []byte) string {
	var sb strings.Builder
	_ = ast.Walk(n, func(c ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			return ast.WalkContinue, nil
		}
		switch c := c.(type) {
		case *ast.Text:
			sb.Write(c.Segment.Value(src))
			if c.SoftLineBreak() || c.HardLineBreak() {
				sb.WriteByte(' ')
			}
		case *ast.String:
			sb.Write(c.Value)
		case *ast.CodeSpan:
			for child := c.FirstChild(); child != nil; child = child.NextSibling() {
				if t, ok := child.(*ast.Text); ok {
					sb.Write(t.Segment.Value(src))
				}
			}
			return ast.WalkSkipChildren, nil
		}
		return ast.WalkContinue, nil
	})
	// Leading emoji and symbols are decoration, not text.
	return strings.Join(strings.Fields(strings.TrimLeftFunc(sb.String(), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r) && r != '`'
	})), " ")
}

// summary keeps the whole sentences of a text that fit in max bytes, or
// cuts the first one at a word boundary when it is longer.
func summary(s string, max int) string {
	if len(s) <= max {
		return s
	}
	end := 0
	for i := 0; i+1 < len(s) && i < max; i++ {
		if (s[i] == '.' || s[i] == '!' || s[i] == '?') && s[i+1] == ' ' {
			end = i + 1
		}
	}
	if end > 0 {
		return s[:end]
	}
	cut := strings.LastIndex(s[:max], " ")
	if cut < 0 {
		cut = max
	}
	return strings.TrimRight(s[:cut], ",;:") + "…"
}

// githubIDs makes heading anchors the way GitHub does, so links written for
// GitHub (#single-sign-on-openid-connect) keep working on the site.
type githubIDs struct {
	seen map[string]int
	all  map[string]bool
}

func (g *githubIDs) Generate(value []byte, _ ast.NodeKind) []byte {
	var sb strings.Builder
	for _, r := range strings.ToLower(string(value)) {
		switch {
		case unicode.IsLetter(r) || unicode.IsDigit(r) || r == '-' || r == '_':
			sb.WriteRune(r)
		case r == ' ':
			sb.WriteByte('-')
		}
	}
	id := sb.String()
	if id == "" {
		id = "section"
	}
	if n, ok := g.seen[id]; ok {
		g.seen[id] = n + 1
		id = id + "-" + strconv.Itoa(n+1)
	} else {
		g.seen[id] = 0
	}
	g.Put([]byte(id))
	return []byte(id)
}

func (g *githubIDs) Put(value []byte) {
	if g.all == nil {
		g.all = map[string]bool{}
	}
	g.all[string(value)] = true
}

// headingRenderer adds a link to each section, so a reader can share it.
type headingRenderer struct{}

func (headingRenderer) RegisterFuncs(reg renderer.NodeRendererFuncRegisterer) {
	reg.Register(ast.KindHeading, func(w util.BufWriter, _ []byte, node ast.Node, entering bool) (ast.WalkStatus, error) {
		n := node.(*ast.Heading)
		id := ""
		if v, ok := n.AttributeString("id"); ok {
			id = string(v.([]byte))
		}
		if entering {
			_, _ = fmt.Fprintf(w, `<h%d id="%s">`, n.Level, html.EscapeString(id))
			return ast.WalkContinue, nil
		}
		if id != "" && n.Level <= 3 {
			_, _ = fmt.Fprintf(w, `<a class="anchor" href="#%s" aria-label="Link to this section">#</a>`, html.EscapeString(id))
		}
		_, _ = fmt.Fprintf(w, "</h%d>\n", n.Level)
		return ast.WalkContinue, nil
	})
}
