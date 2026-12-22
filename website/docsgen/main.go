// Command docsgen builds the Tracker website: it copies the landing page,
// renders the Markdown documentation of the repository into pages styled
// like the site, and writes the files search engines and AI systems read
// (sitemap.xml, llms.txt, llms-full.txt).
//
//	go run . -repo ../.. -site ../public -out /tmp/site
package main

import (
	"flag"
	"fmt"
	"log"
	"os"
)

func main() {
	repo := flag.String("repo", "../..", "root of the Tracker repository")
	site := flag.String("site", "../public", "static files of the landing page")
	out := flag.String("out", "dist", "output directory")
	base := flag.String("base", "https://tracker.bananaops.cloud", "public URL of the site, without trailing slash")
	flag.Parse()

	b, err := NewBuilder(*repo, *site, *out, *base)
	if err != nil {
		log.Fatal(err)
	}
	n, err := b.Build()
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("built %d documentation pages for Tracker %s into %s\n", n, b.release.Version, *out)
	os.Exit(0)
}
