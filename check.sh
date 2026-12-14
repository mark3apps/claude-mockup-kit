#!/usr/bin/env bash
# Builds every starter and example through pagekit, checks each standalone (shot.js) and as the board
# frames it (shot.js --hosted), checks the generated .html starters are current, then the add-on tests.
# Run it before a kit PR. Needs Python 3 with Pillow, Node and Playwright with Chromium.
#   ./check.sh [OUTDIR]     screenshots land in OUTDIR (default: a temp folder, kept and printed)
set -euo pipefail
KIT=$(cd "$(dirname "$0")" && pwd)
OUT=${1:-$(mktemp -d)}
mkdir -p "$OUT"
cd "$KIT"
# The kit's own pages build without any project's add-on, wherever this clone sits.
export MOCKUP_ADDONS=
python3 -m unittest -q test_build test_pagekit

# The template needs a capture: a plain stand-in picture.
mkdir -p "$OUT/template-assets/shots"
python3 -c "from PIL import Image; Image.new('RGB', (1440, 900), (10, 12, 30)).save('$OUT/template-assets/shots/01-today.png')"
# The Polish starter needs a render per view: plain stand-ins.
mkdir -p "$OUT/polish-assets/shots"
python3 -c "from PIL import Image; [Image.new('RGB', (500, 280), (10, 12, 30)).save(f'$OUT/polish-assets/shots/{k}.png') for k in ('cruise', 'burn', 'turn', 'weave')]"

# The Ideas starter lays its UI ideas over a still of today's screen: a plain stand-in.
mkdir -p "$OUT/ideas-assets/shots"
python3 -c "from PIL import Image; Image.new('RGB', (1440, 900), (10, 12, 30)).save('$OUT/ideas-assets/shots/today.png')"

# The questions starter needs its finalized answer's picture, a render for three polishing combinations and a film
# for the fourth: stand-ins of different shades, so a shot shows the preview following the lit answer.
mkdir -p "$OUT/questions-assets/shots"
python3 -c "from PIL import Image; Image.new('RGB', (500, 280), (40, 60, 90)).save('$OUT/questions-assets/shots/a2.png'); [Image.new('RGB', (960, 540), (10 + 20 * i, 12, 30 + 25 * i)).save(f'$OUT/questions-assets/shots/{k}.png') for i, k in enumerate(('b1-1', 'b1-2', 'b2-1'))]"
# B1's first preview carries its tools: a capture of today, two more angles; Q9's live panel sits over a capture of the HUD.
python3 -c "from PIL import Image; [Image.new('RGB', (960, 540), rgb).save(f'$OUT/questions-assets/shots/{k}.png') for k, rgb in (('today', (60, 30, 40)), ('side', (30, 70, 60)), ('back', (70, 60, 30)))]; Image.new('RGB', (1440, 900), (20, 24, 50)).save('$OUT/questions-assets/shots/hud.png')"
# Q11's size lineup: the sizes example's sprites stand in.
cp -R examples/sizes/sprites.json examples/sizes/s "$OUT/questions-assets/"
# One combination is a game film: the components example's clip stands in.
cp examples/components/clips/lap.mp4 "$OUT/questions-assets/shots/b2-2.mp4"
# Each render and film carries the capture record the capture step would write beside it (README: Questions), so its stamp shows.
python3 -c "import hashlib, json, pathlib; [pathlib.Path(f'$OUT/questions-assets/shots/{k}.real.json').write_text(json.dumps({'kind': kind, 'sha256': hashlib.sha256(pathlib.Path(f'$OUT/questions-assets/shots/{k}').read_bytes()).hexdigest(), 'by': 'check.sh stand-in', 't': 0})) for k, kind in (('b1-1.png', 'game-render'), ('b1-2.png', 'game-render'), ('b2-1.png', 'game-render'), ('b2-2.mp4', 'game-film'), ('today.png', 'game-render'), ('side.png', 'game-render'), ('back.png', 'game-render'), ('hud.png', 'game-render'))]"

# The report starter shows one picture: a plain stand-in.
mkdir -p "$OUT/report-assets/shots"
python3 -c "from PIL import Image; Image.new('RGB', (1440, 600), (10, 12, 30)).save('$OUT/report-assets/shots/a.png')"

# name, make script, the folder its pictures and files are read from
pages=(
  "template template.py $OUT/template-assets"
  "ideas ideas.py $OUT/ideas-assets"
  "polish polish.py $OUT/polish-assets"
  "questions questions.py $OUT/questions-assets"
  "report report.py $OUT/report-assets"
  "webapp webapp.py $KIT"
  "costs costs.py $KIT"
  "perf perf.py $KIT/examples/perf"
  "sizes sizes.py $KIT/examples/sizes"
  "pitch examples/pitch/make.py $KIT/examples/pitch"
  "components examples/components/make.py $KIT/examples/components"
  "mixer examples/mixer/make.py $KIT/examples/mixer"
  "report-sample examples/report/make.py $KIT/examples/report"
)
fail=0
for row in "${pages[@]}"; do
  read -r name make assets <<<"$row"
  src="$OUT/$name.html"
  (cd "$assets" && python3 "$KIT/$make" --out "$src" >/dev/null && python3 "$KIT/$make" --hosted "$OUT/$name-hosted" >/dev/null)
  python3 build.py "$src" --assets "$assets" --out "$OUT/$name.built.html" >/dev/null
  # Framed as the board frames it, under a <base> (shot.js serves the frame's folder at /), so a link that would follow it fails.
  python3 hosted.py "$OUT/$name-hosted/content.html" "$OUT/$name-hosted/frame.html" --base /
  for mode in standalone hosted; do
    if [ $mode = standalone ]; then args=("$OUT/$name.built.html" "$OUT/$name"); else args=(--hosted "$OUT/$name-hosted/frame.html" "$OUT/$name-hosted"); fi
    if node shot.js "${args[@]}" >"$OUT/$name-$mode.log" 2>&1 && tail -1 "$OUT/$name-$mode.log" | grep -q '^no errors'; then
      echo "ok    $name ($mode)"
    else
      echo "FAIL  $name ($mode)"; tail -5 "$OUT/$name-$mode.log"; fail=1
    fi
  done
done

# The .html starters are generated from the .py ones (python3 template.py --out template.html, ...).
for s in template perf sizes costs ideas polish questions report webapp; do
  if ! (python3 "$s.py" --out "$OUT/$s.fresh.html" >/dev/null && cmp -s "$OUT/$s.fresh.html" "$s.html"); then
    echo "FAIL  $s.html is not what $s.py writes: python3 $s.py --out $s.html"; fail=1
  fi
done
echo "shots in $OUT"
exit $fail
