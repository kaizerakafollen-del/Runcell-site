#!/bin/sh
# Собирает strings.js из _data/clans.yml.
cd "$(dirname "$0")" && LANG=C.UTF-8 ruby -ryaml -rjson -e '
puts "// Собрано из _data/clans.yml скриптом strings.sh"
puts "export default " + JSON.pretty_generate(YAML.load_file("../../_data/clans.yml")) + ";"' > strings.js
