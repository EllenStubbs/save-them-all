# Save Them All (prototype)

A clickable prototype for **Operation Save Them All**: one search for every adoptable dog and cat, merged from rescue data feeds, shelter software, Facebook Pages and a rescue posting tool.

All animals and rescues in this demo are fictional sample data.

## What it shows

- **Adopt:** search and filters (age, size, good with, source), favorites, and animal pages that show which sources were merged into one listing.
- **For rescues:** paste a Facebook post, and the listing builder fills in the details to check and publish.
- **How it works:** gather, match, refresh, connect.

## Real animals, refreshed nightly

A GitHub Action (`.github/workflows/refresh-animals.yml`) runs every night, pulls adoptable dogs and cats within 250 miles of Louisville from the [RescueGroups.org](https://rescuegroups.org) API, and saves them to `data/animals.json`. The site shows those real animals; until the first refresh it shows the sample animals.

To turn it on:

1. Get a free API key from RescueGroups.org.
2. In this repo, go to **Settings → Secrets and variables → Actions → New repository secret**. Name it `RESCUEGROUPS_API_KEY` and paste the key.
3. Go to **Actions → Refresh adoptable animals → Run workflow** to load animals right away.

The key stays in GitHub's secret storage and never appears in the site. Change the area by editing `SEARCH_POSTAL` and `SEARCH_MILES` in the workflow file.

## Run it

It's a single static page. Open `index.html` in a browser, or publish with GitHub Pages:

1. Push this folder to a GitHub repository.
2. In the repo, go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.

The site appears at `https://<your-username>.github.io/<repo-name>/` within a minute or two.
