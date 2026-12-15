<!-- Keep this short. Delete sections that do not apply. -->

## What & why

<!-- One or two sentences: what this changes and the reason. -->

## Checklist

- [ ] Tests added/updated and passing (`npm run verify:fast`)
- [ ] **Help center**: updated (`src/lib/help/items.ts`, EN + DE) for any change to what a role asks or how the app answers it — or N/A
- [ ] User-facing copy goes through i18n (`t('...')` / catalogs), no hardcoded strings; German uses "Du", no em dashes
- [ ] Changelog + version bumped if user-facing (`public/changelog.md`, `package.json`, `APP_META.VERSION`)
- [ ] **Run of show public link**: no new snapshot field, download or artist names unless share link tokens are hashed first (spec, Public share function), or N/A
