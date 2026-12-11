#!/bin/sh
set -eu
umask 077
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
rev=91fa452993865b2f91ff5ed5b87fc28356796d0c
upstream=https://github.com/jazware/vlpds.git
cache=${AAK_BUILD_DIR:-"${XDG_CACHE_HOME:-$HOME/.cache}/agent-app-kit/local-at"}
mkdir -p "$cache"
cache=$(CDPATH= cd -- "$cache" && pwd)
scratch=$(mktemp -d "$cache/source.XXXXXXXX")
trap 'rm -rf "$scratch"' EXIT
trap 'exit 1' HUP INT TERM
if [ "$#" -gt 1 ]; then
  echo 'Usage: build.sh [vlpds-source-checkout]' >&2
  exit 2
fi
if [ "$#" -eq 1 ]; then
  source=$1
else
  source="$scratch/checkout"
  git init -q "$source"
  git -C "$source" fetch --depth 1 "$upstream" "$rev"
fi
git -C "$source" archive "$rev" > "$scratch/source.tar"
tar -xf "$scratch/source.tar" -C "$scratch"
rm "$scratch/source.tar"
cp "$here/harness.rs" "$scratch/tests/all/main.rs"
cp "$here/fixture.rs" "$scratch/tests/all/local_at_fixture.rs"
cd "$scratch"
patch -p1 < "$here/space-client-renewal.patch" >&2
export CARGO_TARGET_DIR="$cache/target"
export CARGO_PROFILE_TEST_OPT_LEVEL=0 CARGO_PROFILE_TEST_DEBUG=0 CARGO_PROFILE_TEST_STRIP=none
"${AAK_CARGO:-cargo}" test --locked --no-run --test all ${AAK_CARGO_OFFLINE:+--offline} --message-format=json |
  node --input-type=module -e '
    import {createInterface} from "node:readline";
    import {copyFileSync, renameSync} from "node:fs";
    let binary;
    for await (const line of createInterface({input:process.stdin})) {
      const event = JSON.parse(line);
      if (event.message?.rendered) process.stderr.write(event.message.rendered);
      if (event.target?.name === "all" && event.executable) binary = event.executable;
      if (event.reason === "build-finished" && !event.success) process.exit(1);
    }
    if (!binary) process.exit(1);
    const target = process.argv[1];
    const temporary = target + "." + process.pid;
    copyFileSync(binary, temporary);
    renameSync(temporary, target);
    console.log(target);
  ' "$cache/vlpds-harness"
