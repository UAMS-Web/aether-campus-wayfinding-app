# aether-campus-wayfinding-app
Generic campus wayfinding app engine: a thin client for the aether-campus-wayfinding route contract, with on-device positioning

Try [Aether Walk](examples/walk/README.md) or see the [shared engine](packages/engine/README.md), which other apps [install from a release](packages/engine/README.md#install).

## Checks

Every pull request and push to `main` runs the unit, package and UI tests from `examples/walk`, plus lint, the engine's types and the shared checks on prose and synced files. The check named `CI` passes only when all of them do, and a pull request cannot merge without it. macOS is tested after a merge, not on a pull request, so read the run on `main` too, above all before a release.

In `examples/walk`, `npm run lint` checks the repository's own JavaScript, except the old experiment in `spike/`, with ESLint's recommended rules, and `npm run types` checks the engine with TypeScript in strict mode. The types are JSDoc comments in the engine's two files, so there is no build step.

## Release the engine

The engine's version and the repository's tag are the same number, and each release has the packed engine attached.

1. In a pull request, set the new `version` in `packages/engine/package.json` and in the install command of its README. `npm test` in `examples/walk` fails while they differ.
2. Tag the merged commit `v<version>` and push the tag.
3. Pack it from a new clone of the tag, so that nothing local gets in:

   ```sh
   git clone --depth 1 --branch v<version> https://github.com/UAMS-Web/aether-campus-wayfinding-app.git engine-release
   cd engine-release/packages/engine
   npm pack
   ```

4. Publish a GitHub release for the tag with the packed `aether-wayfinding-<version>.tgz` attached.
5. In an empty folder, follow the engine README's install steps and check that it installs that version.
