# Security Policy

## Supported Versions

Security fixes go into the latest release. Please update to it before you report an issue.

## Reporting a Vulnerability

1. **Do not** open a public issue, discussion or pull request for a security vulnerability.
2. Report it privately through GitHub's [private vulnerability reporting form](https://github.com/shellmann/nextcloud-cloudink/security/advisories/new)
   (Security tab → "Report a vulnerability"). Only the maintainer can see the report.
3. Please include a description, steps to reproduce, the Cloudink and Nextcloud versions and the possible impact.
   Do not include real journal entries.

This is a personal hobby project maintained in spare time, so response and fix times cannot be guaranteed.

## Good to Know

- Entries are stored unencrypted in the Nextcloud database, attachments as files in your Nextcloud. Whoever
  administers the server can read them. There is no end-to-end encryption.
- Until the server has them, drafts of entries and voice recordings are kept in the browser.
- Outside services are asked only when switched on: open-meteo.com for the weather and openstreetmap.org for the
  map and place names.
