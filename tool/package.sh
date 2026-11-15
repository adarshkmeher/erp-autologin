#!/usr/bin/env bash
# Build the Chrome Web Store upload: dist/erp-auto-login-<version>.zip
#
# The zip holds only the files the extension loads. The "key" field is removed
# from manifest.json because the Chrome Web Store rejects uploads that contain
# it; the store assigns the extension ID itself.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

node --test otp.test.mjs vault.test.mjs learn.test.mjs >/dev/null

version="$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' manifest.json)"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT

# Every extension script ships, at any depth, so an import can never point at
# a file that exists in the repo but was left out of the zip. Tests are *.mjs
# and stay out, as do the build tool, the website and the store assets.
mapfile -t scripts < <(find . -name '*.js' -type f \
  -not -path './.git/*' -not -path './dist/*' -not -path './tool/*' \
  -not -path './site/*' -not -path './store/*' -not -path '*/node_modules/*' \
  | sed 's#^\./##' | sort)
files=("${scripts[@]}" options.html icons/icon16.png icons/icon32.png icons/icon48.png icons/icon128.png)
for f in "${files[@]}"; do
  install -D -m 644 "$f" "$stage/$f"
done

python3 -I - manifest.json "$stage/manifest.json" <<'EOF'
import json, sys
src, dst = sys.argv[1], sys.argv[2]
manifest = json.load(open(src))
manifest.pop("key", None)
with open(dst, "w") as out:
    json.dump(manifest, out, indent=2)
    out.write("\n")
EOF

# Every file the manifest names must be in the zip.
python3 -I - "$stage" <<'EOF'
import json, os, sys
stage = sys.argv[1]
m = json.load(open(os.path.join(stage, "manifest.json")))
paths = [m["background"]["service_worker"], m["options_ui"]["page"]]
paths += list(m["icons"].values()) + list(m["action"]["default_icon"].values())
for cs in m["content_scripts"]:
    paths += cs.get("js", []) + cs.get("css", [])
# Plus every module those scripts import, followed recursively. This is a
# best-effort check for imports of files that do not exist at all; the file
# list above already ships every script in the repo.
import re
page = open(os.path.join(stage, m["options_ui"]["page"])).read()
page_scripts = re.findall(r"""<script[^>]*\ssrc=["']([^"']+)["']""", page)
paths += page_scripts
seen, queue = set(), [p for p in paths if p.endswith(".js")]
while queue:
    path = queue.pop()
    if path in seen or not os.path.isfile(os.path.join(stage, path)):
        continue
    seen.add(path)
    text = open(os.path.join(stage, path)).read()
    for spec in re.findall(r"""(?<![\w$.])(?:from|import)\s*\(?\s*(?:/\*.*?\*/\s*)*['"`](\.{1,2}/[^'"`$]+)['"`]""", text, re.S):
        dep = os.path.normpath(os.path.join(os.path.dirname(path), spec))
        if dep.startswith(".."):
            sys.exit(f"{path} imports {spec}, outside the package")
        paths.append(dep)
        queue.append(dep)
missing = [p for p in paths if not os.path.isfile(os.path.join(stage, p))]
if missing:
    sys.exit("missing from package: " + ", ".join(missing))
EOF

mkdir -p dist
out="$root/dist/erp-auto-login-$version.zip"
rm -f "$out"
(cd "$stage" && zip -q -X -r "$out" .)
echo "$out"
