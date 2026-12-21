# peloruslabs.co

The public website for Pelorus Labs LLC. It is about the company; the product story for Aelos lives at https://aelos.app (the `aelos-site` repo). Plain HTML and CSS in `public/`, no build step.

| URL | File | Used as |
|---|---|---|
| `/` | `public/index.html` | Company home page |

## Preview locally

```bash
node dev.mjs
```

Then open http://127.0.0.1:4173. The dev server serves `public/` the same way GitHub Pages does, with `404.html` for unknown paths.

## Hosting

GitHub Pages, deployed by `.github/workflows/deploy.yml` on every push to `main`. The workflow publishes the `public/` folder as is. DNS is hosted at Cloudflare (moved from GoDaddy on 2026-12-21; the domain registration and email stay at GoDaddy). Every record is DNS only, not proxied, so GitHub Pages keeps issuing the certificate.

## To do before go-live

- [x] `support@` and `privacy@` receive mail (confirmed 2026-12-19).
- [ ] Copy review of the home page.
- [x] Point the `peloruslabs.co` web records (apex A records and `www`) at GitHub Pages. Leave every mail record exactly as it is.
- [x] Set the custom domain on the repo, wait for the certificate, turn on "Enforce HTTPS".
- [ ] The store listing URLs are on aelos.app (`/`, `/privacy`, `/support`); see the `aelos-site` repo. Nothing on this site goes into App Store Connect or Play Console.

## Cache busting

GitHub Pages lets browsers keep each file for ten minutes. The pages link `site.css` and `theme.js` with a `?v=N` suffix so a deploy is not shown with an old stylesheet. When you change either file, raise the number in `public/index.html` and `public/404.html`.

The hero photo has two sizes: `hero-sailboat.webp` (2000px) for wide screens and `hero-sailboat-1400.webp` for narrow ones. Replace both together.

## Rules

- No em dashes in copy (house rule from the Aelos store listing).
- The company is Pelorus Labs LLC. The app is Aelos; never call the app "Pelorus".
- The Aelos privacy policy and support page live on aelos.app. This site has no privacy or support page of its own; it links to those.
- Fonts are Geist and Geist Mono (SIL Open Font License), the same faces the app uses.
