# Chrome Web Store submission checklist

Done in this package
- [x] Icons 16/48/128 (icons/)
- [x] Zero permissions, zero host permissions, no remote code
- [x] Single purpose, clearly described
- [x] PRIVACY.md written (host it at a public URL; the store requires a URL)

You must still do
- [ ] **Verify the ZIP dataset license.** It was exported from the PyPI `zipcodes` package (MIT code; upstream data provenance is not stated by that package). If you need clean provenance, rebuild from GeoNames postal codes (CC-BY 4.0, needs attribution) or the US Census ZCTA gazetteer (public domain, but ZCTA names are less city-like).
- [ ] Host PRIVACY.md and add the URL + your contact email
- [ ] Take at least one 1280×800 screenshot and a 440×280 promo tile
- [ ] Privacy tab: declare "does not collect user data"; tick the three certifications
- [ ] Store description: state "US only, miles only, offline, max radius 100 miles"
- [ ] Pay the one-time $5 developer registration fee
