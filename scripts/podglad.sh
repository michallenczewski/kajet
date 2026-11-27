#!/bin/sh
# Kopiuje renderer/ do folderu tymczasowego dla podglądu w przeglądarce (na Macu serwer podglądu nie ma dostępu do Dokumentów).
# sh scripts/podglad.sh <folder docelowy>
set -e
cd "$(dirname "$0")/.."
mkdir -p "$1" && rsync -a --delete renderer/ "$1/"
