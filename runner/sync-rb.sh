#!/bin/sh
# Copies the Record Book's own vault/crypto code so the runner and the apps share one implementation.
cd "$(dirname "$0")" && for f in api.js crypto.js vault.js schema.js files.js sync.js; do cp ../client/src/$f rb/$f; done && cp ../command-center/src/team.js ../command-center/src/meta.js ../command-center/src/desks.js ../command-center/src/machines.js ../command-center/src/perf.js rb/
