#!/bin/sh
# `bun run macos:build [-- --release]`: builds the app. A Debug build is then given the dev
# identity (scripts/dev-identity.sh), so it never collides with an installed release copy.
set -eu
cd "$(dirname "$0")/.."
bunx nitro-ui-macos build "$@"
case " $* " in
  *" --release "*) ;;
  *) sh scripts/dev-identity.sh "macos/build/debug/Audio Nook.app" ;;
esac
