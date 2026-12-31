# Contributing to Cloudink

Thank you for your interest in contributing to Cloudink!

## Code of Conduct

This project follows the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md). By taking part, you agree to uphold it. Please report unacceptable behavior as described there.

## Where to Start

- **Questions and ideas**: ask in [Discussions](https://github.com/shellmann/nextcloud-cloudink/discussions)
- **Bugs and feature requests**: open an issue with one of the [issue forms](https://github.com/shellmann/nextcloud-cloudink/issues/new/choose)
- **Security vulnerabilities**: never in a public issue, see [SECURITY.md](SECURITY.md)

## Development

You need PHP 8.3 or newer, Node.js 26 (see `.nvmrc`) and, to try the app, a Nextcloud 35. See the
[README](README.md#development) for how to set it up.

```bash
npm ci
npm run lint
npm test              # JavaScript tests
npm run test:php      # PHP checks, no Nextcloud needed
npm run build
```

CI runs all of these on every pull request.

## Pull Requests

- Keep changes focused, and add tests for new behaviour
- Follow the existing code style (`declare(strict_types=1)` in PHP, ESLint for JavaScript and Vue)
- Texts are written in English in the code; add the German text to `l10n/de-source.json` and run `npm run l10n`
- Add an entry under `[Unreleased]` in [CHANGELOG.md](CHANGELOG.md) for changes users notice
- With a new version, add what people notice to `src/utils/releaseNotes.js`; the app shows it once after the update

Cloudink is a journal. Never put real journal entries, photos or places into tests, issues or screenshots.

## License

By contributing, you agree that your contributions will be licensed under the AGPL-3.0-or-later license.
