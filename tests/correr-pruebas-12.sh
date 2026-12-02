#!/usr/bin/env bash
# Prueba la actualización 12 sobre una base con la 11 ya aplicada (usa correr-pruebas.sh primero).
set -u; cd "$(dirname "$0")"
psql -q -d hd_pruebas -c "select 1" >/dev/null
psql -q -v ON_ERROR_STOP=1 -d hd_pruebas -f ../actualizacion-12-revision-medicos.sql >/dev/null 2>&1 || { echo "FALLÓ la migración 12"; psql -q -v ON_ERROR_STOP=1 -d hd_pruebas -f ../actualizacion-12-revision-medicos.sql 2>&1 | grep -v NOTICE | head -5; exit 1; }
psql -q -v ON_ERROR_STOP=1 -d hd_pruebas -f ../actualizacion-12-revision-medicos.sql >/dev/null 2>&1 || { echo "FALLÓ al repetir la 12"; exit 1; }
psql -q -d hd_pruebas -f test12.sql 2>&1 | grep -v "^CONTEXT\|^SQL statement\|^PL/pgSQL\|^DETAIL\|^$" | sed 's/^psql:[a-z0-9.]*:[0-9]*: //' > resultado-test12.txt
echo "Resultados en resultado-test12.txt"
