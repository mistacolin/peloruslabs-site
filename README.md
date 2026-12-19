# peloruslabs.co

The public website for Pelorus Labs LLC. It is about the company; the product story for Aelos lives at https://aelos.app (the `aelos-site` repo). Plain HTML and CSS in `public/`, no build step.

| URL | File | Used as |
|---|---|---|
| `/` | `public/index.html` | Company home page |
| `/aelos` | `public/aelos.html` | Redirect stub to https://aelos.app |
| `/privacy` | `public/privacy.html` | Redirect stub to https://aelos.app/privacy |
| `/support` | `public/support.html` | Redirect stub to https://aelos.app/support |

## Preview locally

```bash
node dev.mjs
```

Then open http://127.0.0.1:4173. The dev server resolves `/privacy` to `privacy.html` the same way GitHub Pages does.

## Hosting

GitHub Pages, deployed by `.github/workflows/deploy.yml` on every push to `main`. The workflow publishes the `public/` folder as is. DNS stays at the domain registrar; only the web records point at GitHub Pages.

## To do before go-live

- [x] `support@` and `privacy@` receive mail (confirmed 2026-12-19).
- [ ] Copy review of the home page.
- [x] Point the `peloruslabs.co` web records (apex A records and `www`) at GitHub Pages. Leave every mail record exactly as it is.
- [x] Set the custom domain on the repo, wait for the certificate, turn on "Enforce HTTPS".
- [ ] The store listing URLs are on aelos.app (`/`, `/privacy`, `/support`); see the `aelos-site` repo. Nothing on this site goes into App Store Connect or Play Console.

## To do at app release

- [ ] Update the "Coming soon" line on the Aelos card on `/`.

## Rules

- No em dashes in copy (house rule from the Aelos store listing).
- The company is Pelorus Labs LLC. The app is Aelos; never call the app "Pelorus".
- The Aelos privacy policy and support page live on aelos.app. `/privacy` and `/support` here only redirect.
- Fonts are Geist and Geist Mono (SIL Open Font License), the same faces the app uses.
