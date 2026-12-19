# peloruslabs.co

The public website for Pelorus Labs LLC. It is about the company; the product story for Aelos lives at https://aelos.app (the `aelos-site` repo). Plain HTML and CSS in `public/`, no build step.

| URL | File | Used as |
|---|---|---|
| `/` | `public/index.html` | Marketing URL (App Store Connect, Play Console) |
| `/aelos` | `public/aelos.html` | Redirect stub to https://aelos.app |
| `/privacy` | `public/privacy.html` | Privacy URL |
| `/support` | `public/support.html` | Support URL |

## Preview locally

```bash
node dev.mjs
```

Then open http://127.0.0.1:4173. The dev server resolves `/privacy` to `privacy.html` the same way GitHub Pages does.

## Hosting

GitHub Pages, deployed by `.github/workflows/deploy.yml` on every push to `main`. The workflow publishes the `public/` folder as is. DNS stays at the domain registrar; only the web records point at GitHub Pages.

## To do before go-live

- [x] `support@` and `privacy@` receive mail (confirmed 2026-12-19).
- [ ] **Privacy policy placeholders.** Three values are highlighted in yellow on `/privacy` (search `class="confirm"`): effective date, Supabase region, backup retention.
- [ ] Copy review of the home, privacy and support pages.
- [x] Point the `peloruslabs.co` web records (apex A records and `www`) at GitHub Pages. Leave every mail record exactly as it is.
- [x] Set the custom domain on the repo, wait for the certificate, turn on "Enforce HTTPS".
- [ ] Confirm `https://peloruslabs.co`, `/privacy` and `/support` load over HTTPS, then enter the three URLs in App Store Connect and Play Console.

## To do at app release

- [ ] Update the "Coming soon" line on the Aelos card on `/`.

## Rules

- No em dashes in copy (house rule from the Aelos store listing).
- The company is Pelorus Labs LLC. The app is Aelos; never call the app "Pelorus".
- `public/privacy.html` mirrors `docs/store/privacy-policy.md` in the Aelos repo, and its "what we collect" content must match `docs/store/privacy-forms.md`. Change them together.
- Fonts are Geist and Geist Mono (SIL Open Font License), the same faces the app uses.
