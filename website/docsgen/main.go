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
	dates := flag.String("dates", "dates.tsv", "dates of the pages, used when the repository has no git history")
	writeDates := flag.String("write-dates", "", "save the git dates of the pages to this file, and build nothing")
	flag.Parse()

	b, err := NewBuilder(*repo, *site, *out, *base)
	if err != nil {
		log.Fatal(err)
	}
	if *writeDates != "" {
		if err := b.WriteDates(*writeDates); err != nil {
			log.Fatal(err)
		}
		return
	}
	b.DatesFile = *dates
	n, err := b.Build()
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("built %d documentation pages for Tracker %s into %s\n", n, b.release.Version, *out)
	os.Exit(0)
}
