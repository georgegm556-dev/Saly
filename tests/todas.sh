#!/bin/bash
# Corre todas las pruebas de interfaz en paralelo contra una copia fija de app/fuente.html y resume cuáles fallan.
# Uso: tests/todas.sh            (390 px, claro)     ANCHO=1280 TEMA=dark tests/todas.sh     tests/todas.sh t52 t54
cd "$(dirname "$0")/.." || exit 1
D=$(mktemp -d); cp app/fuente.html "$D/fuente.html"
W=${ANCHO:-390}; TT=${TEMA:-light}
L=${*:-$(ls tests/t[0-9][0-9].mjs | xargs -n1 basename | sed 's/.mjs//')}
echo $L | tr ' ' '\n' | xargs -P "${EN_PARALELO:-6}" -I{} sh -c "ANCHO=$W TEMA=$TT timeout 400 node tests/{}.mjs $D/fuente.html > $D/{}.log 2>&1; echo \$? > $D/{}.rc"
mal=0; for t in $L; do if [ "$(cat "$D/$t.rc")" = 0 ] && grep -q "TODO BIEN\|ERRS \[\]" "$D/$t.log"; then :; else mal=$((mal+1)); echo "✗ $t"; sed -n '/FALLOS/,$p' "$D/$t.log" | grep -v agent-proxy | head -8 | cut -c1-300; grep -m2 "Error:\|waiting for" "$D/$t.log" | cut -c1-200; fi; done
n=$(echo $L | wc -w); echo "$((n-mal)) de $n bien · $W px · $TT · registros en $D"; [ $mal = 0 ]
