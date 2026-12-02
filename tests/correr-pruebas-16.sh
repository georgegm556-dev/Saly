#!/usr/bin/env bash
# Prueba la actualización 16 (puntos) sobre una base con la 15 ya aplicada.
set -u; cd "$(dirname "$0")"
psql -q -d hd_pruebas -c "select 1" >/dev/null
psql -q -v ON_ERROR_STOP=1 -d hd_pruebas -f ../actualizacion-16-puntos.sql >/dev/null 2>&1 || { echo "FALLÓ la migración 16"; psql -q -v ON_ERROR_STOP=1 -d hd_pruebas -f ../actualizacion-16-puntos.sql 2>&1 | grep -v NOTICE | head -5; exit 1; }
psql -q -v ON_ERROR_STOP=1 -d hd_pruebas -f ../actualizacion-16-puntos.sql >/dev/null 2>&1 || { echo "FALLÓ al repetir la 16"; exit 1; }
psql -q -d hd_pruebas -f test16.sql 2>&1 | grep -v "^CONTEXT\|^SQL statement\|^PL/pgSQL\|^DETAIL\|^$" | sed 's/^psql:[a-z0-9.]*:[0-9]*: //' > resultado-test16.txt
echo "Resultados en resultado-test16.txt"
