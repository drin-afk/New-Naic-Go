# Security and release checks

Keep database, mail, signing and routing credentials in backend environment
variables. Copy `server/.env.example` only for a new installation and replace its
placeholders. Generate a unique signing key with a cryptographically secure
random generator. The server rejects placeholder signing keys in production.
Development without a configured key uses a new random key for each process.
Use the patched Node.js version in `.node-version`.

Only browser-safe configuration belongs in `client/.env`. Every `VITE_` value is
public. Database backups, exports, complaint evidence, local settings, logs and
browser traces contain private material and must stay outside published source.
The committed PostgreSQL SQL files contain schema and vehicle-type reference
data; synthetic account and transport fixtures are restricted to tests.

From a new checkout, install locked dependencies using `npm ci --prefix server`
and `npm ci --prefix client`. With PostgreSQL configured, run:

```sh
npm run lint --prefix server
npm test --prefix server
npm run verify:build --prefix client
npm audit --prefix server
npm audit --prefix client
npm run test:e2e:all --prefix client
```

Database integration and browser tests create randomly named disposable
databases. Use a separate local test PostgreSQL instance with database-creation
permission. They must never use production credentials. The browser fixture
creates its own ignored diagnostic directory on a fresh checkout.

`server/tests/route-finder-records.test.js` is an optional acceptance check that
depends on existing staff-managed transportation records. It is skipped by
default. Run it explicitly with `NAICGO_LIVE_ACCEPTANCE=true` only against the
intended existing database, using read-only database permissions. No private
records are included in the repository to satisfy this test.

Review the complete staged file list and contents before each release. Run a
redacted secret scan against both files and commits. Public research identifiers
named `key`, such as OSM feature IDs, can trigger generic API-key rules; review
each finding rather than disabling secret scanning or GitHub push protection.
Rotate any real credential that has appeared in source, logs or shared output.
