#!/bin/sh
# Pobiera gotowe biblioteki do renderer/vendor (bez kroku budowania): silnik edytora ProseMirror, markdown-it
# i krój Newsreader. Źródło: paczki npm przez cdn.jsdelivr.net, w wersjach wpisanych niżej.
# Uruchamiaj tylko przy zmianie wersji: sh scripts/pobierz-biblioteki.sh — potem popraw tabelę w ARCHITEKTURA.md.
set -e
cd "$(dirname "$0")/../renderer/vendor"
CDN=https://cdn.jsdelivr.net/npm
get() { mkdir -p "$(dirname "$2")"; curl -fsSL "$CDN/$1" -o "$2"; echo "$2"; }

# ProseMirror (MIT) — moduły ES, łączone mapą importów w renderer/index.html
for p in prosemirror-model@1.25.13 prosemirror-state@1.4.4 prosemirror-view@1.44.0 prosemirror-transform@1.12.7 \
         prosemirror-commands@1.7.2 prosemirror-history@1.5.2 prosemirror-keymap@1.2.3 prosemirror-inputrules@1.7.0 \
         prosemirror-schema-list@1.6.1 prosemirror-markdown@1.14.0 orderedmap@2.1.1 rope-sequence@1.3.4; do
  n=${p%@*}
  get "$p/dist/index.js" "prosemirror/$n.js"
done
get w3c-keyname@2.2.8/index.js prosemirror/w3c-keyname.js
get prosemirror-view@1.44.0/style/prosemirror.css prosemirror/prosemirror.css
get prosemirror-view@1.44.0/LICENSE prosemirror/LICENSE
get orderedmap@2.1.1/LICENSE prosemirror/LICENSE.orderedmap
get rope-sequence@1.3.4/LICENSE prosemirror/LICENSE.rope-sequence
get w3c-keyname@2.2.8/LICENSE prosemirror/LICENSE.w3c-keyname

# markdown-it (MIT) — jedna paczka z zależnościami w środku
get markdown-it@15.0.3/dist/browser/markdown-it.esm.min.mjs markdown-it/markdown-it.js
get markdown-it@15.0.3/LICENSE markdown-it/LICENSE

# Newsreader (SIL OFL 1.1) — krój zmienny (grubość i wielkość optyczna), znaki łacińskie i środkowoeuropejskie
for f in latin-opsz-normal latin-opsz-italic latin-ext-opsz-normal latin-ext-opsz-italic; do
  get "@fontsource-variable/newsreader@5.3.0/files/newsreader-$f.woff2" "newsreader/newsreader-$f.woff2"
done
get @fontsource-variable/newsreader@5.3.0/LICENSE newsreader/LICENSE
