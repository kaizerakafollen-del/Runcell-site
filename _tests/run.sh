#!/bin/sh
# Собирает сайт во временную папку и прогоняет проверки из _tests.
# Нужен Jekyll (gem install jekyll kramdown-parser-gfm webrick).
set -e
cd "$(dirname "$0")/.."
out="$(mktemp -d)"
jekyll build --quiet -d "$out"
SITE_DIR="$out" python3 -m unittest discover -s _tests -v
