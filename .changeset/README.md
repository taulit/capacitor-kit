# Changesets

Every change to a package gets a changeset: `pnpm changeset`, pick the packages and the bump, write one line for
the changelog. A breaking change (a major bump; a minor one while a package is below 1.0) also gets an entry in
`MIGRATION.md`.

Release: `pnpm version` (applies the changesets, writes the changelogs), commit, push. The release workflow then
publishes every package whose version is not on npm yet.
