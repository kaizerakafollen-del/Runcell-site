#!/bin/sh
# Собирает сайт во временную папку и прогоняет проверки из _tests.
# Нужен Jekyll (gem install jekyll kramdown-parser-gfm webrick).
set -e
cd "$(dirname "$0")/.."
out="$(mktemp -d)"
jekyll build --quiet -d "$out/site"
jekyll build --quiet --config _config.yml,_tests/merch-open.yml -d "$out/open"
SITE_DIR="$out/site" OPEN_DIR="$out/open" python3 -m unittest discover -s _tests -v
