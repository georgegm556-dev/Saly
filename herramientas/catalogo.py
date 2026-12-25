#!/usr/bin/env python3
"""Genera diseno/catalogo.html: catálogo navegable de tokens y componentes de Saly con sus estados.
Usa el mismo CSS de app/fuente.html (fuente única); no copia valores. Uso: python3 herramientas/catalogo.py"""
import re, html, pathlib
R=pathlib.Path(__file__).resolve().parent.parent
src=(R/'app/fuente.html').read_text(encoding='utf-8')
css=src[src.index('<style>')+7:src.index('</style>')].replace('url(fuentes/','url(../fuentes/')
root=re.search(r':root\{(.*?)\n\}',css,re.S).group(1)
dark=re.search(r':root\[data-theme="dark"\]\{(.*?)\n\}',css,re.S).group(1)
def vars_(b): return re.findall(r'--([a-z0-9-]+):([^;]+);(?:\s*/\*\s*(.*?)\s*\*/)?',b)
D={k:v.strip() for k,v,_ in vars_(dark)}
filas=[]
for k,v,c in vars_(root):
    if k in ('burbuja','ok-mask'): continue
    v=v.strip(); col=re.match(r'^#|^rgba?\(',v)
    sw=f'<span class="sw" style="background:var(--{k})"></span>' if col else ''
    filas.append(f'<tr><td><code>--{k}</code></td><td>{sw}<code>{html.escape(v[:70])}</code></td><td><code>{html.escape(D.get(k,"—")[:40])}</code></td><td class="small muted">{html.escape(c or "")}</td></tr>')
ex=lambda t,b:f'<section class="cat-sec"><h2>{t}</h2>{b}</section>'
estado=lambda n,b:f'<figure class="cat-est"><figcaption class="small muted">{n}</figcaption>{b}</figure>'
ficha=lambda dens,tag,cls,extra='':f'''<section class="ficha ficha-{dens}" aria-label="Cita de ejemplo"><div class="fx-fecha" aria-hidden="true"><span class="fx-dow">mar</span><b class="fx-num num">22</b><span class="fx-mes">dic</span></div>
<div class="fx-cuerpo"><div class="fx-cab"><p class="fx-hora num">10:00<span class="fx-dur"> · 30 min</span></p><span class="tag {cls}">{tag}</span></div><p class="fx-dia">Martes, 22 de diciembre</p>
<div class="fx-quien"><div class="avatar fx-av" aria-hidden="true">PE</div><div class="fx-q"><p class="fx-nombre">Profesional de ejemplo</p><p class="fx-sub">Medicina General</p></div></div>
<dl class="fx-dl"><div class="fx-f"><dt>Servicio</dt><dd>Consulta (ejemplo)</dd></div><div class="fx-f"><dt>Lugar</dt><dd>Consultorio de ejemplo, CDMX</dd></div><div class="fx-f"><dt>Pago</dt><dd>$000 en consultorio</dd></div><div class="fx-f"><dt>Folio</dt><dd><span class="num">HD000000</span></dd></div></dl>{extra}</div></section>'''
body=''.join([
ex('Botones',''.join([estado('Principal','<button class="btn btn-primary">Confirmar cita</button>'),estado('Suave','<button class="btn btn-soft">Ver detalles</button>'),estado('Fantasma','<button class="btn btn-ghost">Cancelar</button>'),
  estado('Peligro','<button class="btn btn-danger">Sí, cancelar</button>'),estado('Foco (teclado)','<button class="btn btn-primary cat-foco">Confirmar cita</button>'),estado('Deshabilitado','<button class="btn btn-primary" disabled>Confirmar cita</button>'),
  estado('Cargando','<button class="btn btn-primary" aria-busy="true" disabled>Guardando…</button>'),estado('Enlace','<button class="link small">Todos los horarios</button>')])),
ex('Campos',''.join([estado('Normal','<div class="field"><label for="c1">Nombre del paciente</label><input class="input" id="c1" value="Paciente de ejemplo"></div>'),
  estado('Error asociado','<div class="field"><label for="c2">Precio</label><input class="input" id="c2" value="900.5" aria-invalid="true" aria-describedby="c2e"><p class="err-campo small" id="c2e" role="alert">Escribe pesos enteros, sin centavos (por ejemplo 900).</p></div>'),
  estado('Deshabilitado','<div class="field"><label for="c3">Cédula profesional</label><input class="input" id="c3" value="00000000" disabled></div>'),
  estado('Selector','<div class="field"><label for="c4">Especialidad</label><select class="input" id="c4"><option>Medicina General</option></select></div>')])),
ex('Selección',''.join([estado('Segmentado','<div class="seg" role="group"><button aria-pressed="true">Próximas</button><button aria-pressed="false">Historial</button></div>'),
  estado('Filtros','<div class="row wrap" style="gap:8px"><button class="chip">Hoy</button><button class="chip filtro-on">Esta semana</button></div>'),
  estado('Especialidad normal / seleccionada','<div class="row" style="gap:12px"><button class="chip esp-chip" aria-pressed="false"><span class="esp-ic">GE</span><span class="esp-l">General</span></button><button class="chip esp-chip" aria-pressed="true"><span class="esp-ic">GE</span><span class="esp-l">General</span></button></div>'),
  estado('Horarios: próxima opción, normal y no disponible','<ul class="dc-horas" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;list-style:none;padding:0"><li><button class="hora hora-prim"><small>Hoy</small><span class="num">09:00</span></button></li><li><button class="hora"><small>Hoy</small><span class="num">10:00</span></button></li><li><button class="hora" disabled><small>Hoy</small><span class="num">10:30</span></button></li></ul>')])),
ex('Estados y avisos',''.join([estado('Etiquetas de estado','<div class="row wrap" style="gap:6px"><span class="tag ok">Confirmada</span><span class="tag warn">Por confirmar asistencia</span><span class="tag danger">Cancelada</span><span class="tag blue">Cédula verificada</span></div>'),
  estado('Nota','<div class="note"><span>Tu profesional no ha agregado indicaciones de preparación.</span></div>'),
  estado('Error recuperable','<div class="msg err" role="alert"><b>No se guardó la asistencia.</b><span>Tus cambios siguen aquí: revisa tu conexión y vuelve a intentar.</span><button class="btn btn-sm btn-ghost">Reintentar</button></div>'),
  estado('Vacío','<div class="card empty"><h3>No encontramos horarios con esos filtros</h3><p class="muted small">Prueba con otro día o quita algún filtro.</p><button class="btn btn-soft btn-sm">Quitar filtros</button></div>'),
  estado('Éxito persistido','<p class="save" role="status">Guardado: atendida</p>')])),
ex('Ficha de cita (pieza propia de Saly)',''.join([estado('Completa · confirmación y centro de cita',ficha('completa','Confirmada','ok')),estado('Lista · Mis citas',ficha('lista','Por confirmar asistencia','warn')),
  estado('Cancelada',f'<div class="cita cita-danger">{ficha("lista","Cancelada por el profesional","danger")}</div>'),estado('Compacta · agenda médica',ficha('compacta','Próxima',''))])),
ex('Agenda médica',''.join([estado('Días','<nav class="ag-dias" aria-label="Días"><button class="ag-dia" aria-pressed="true"><span class="ag-dia-d">Hoy</span><b class="num">25</b><span class="ag-dia-n num">3</span></button><button class="ag-dia" aria-pressed="false"><span class="ag-dia-d">sáb</span><b class="num">26</b><span class="ag-dia-n num">·</span></button></nav>'),
  estado('Mi perfil: secciones','<nav class="pf-ir mp" style="position:static" aria-label="Secciones"><button aria-pressed="true">Perfil público</button><button aria-pressed="false">Servicios</button><button aria-pressed="false">Disponibilidad y sedes</button></nav>')])),
ex('Retrato y respaldo',estado('Sin foto: iniciales sobrias, nunca una persona inventada','<div class="dc"><div class="dc-id"><div class="avatar retrato" aria-hidden="true">PE</div><div class="dc-txt"><h3 class="dc-nombre">Profesional de ejemplo</h3><p class="dc-esp"><span class="dc-esp-n">Medicina General</span></p></div></div></div>')),
])
out=f'''<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Saly · catálogo del sistema visual</title>
<style>{css}
.cat{{max-width:1160px;margin:0 auto;padding:24px 16px 64px;display:flex;flex-direction:column;gap:32px}}
.cat-sec{{display:flex;flex-direction:column;gap:16px}} .cat-sec>h2{{border-bottom:1px solid var(--hair);padding-bottom:8px}}
.cat-sec{{}} .cat-est{{margin:0;display:flex;flex-direction:column;gap:8px;padding:16px;background:var(--bg);border:1px dashed var(--line);border-radius:12px}}
@media (min-width:900px){{.cat-sec{{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}} .cat-sec>h2{{grid-column:1/-1}}}}
.cat-foco{{outline:3px solid color-mix(in srgb,var(--brand) 70%,transparent);outline-offset:2px}}
.sw{{display:inline-block;width:14px;height:14px;border-radius:4px;vertical-align:-2px;margin-right:6px;box-shadow:0 0 0 1px var(--line)}}
table{{border-collapse:collapse;width:100%;font-size:.875rem}} td{{border-bottom:1px solid var(--hair);padding:6px 8px;vertical-align:top}} code{{font-size:.8rem}}
</style></head><body><div class="cat"><header class="row" style="justify-content:space-between;gap:16px;flex-wrap:wrap"><div><h1>Sistema visual de Saly</h1><p class="muted">Generado desde <code>app/fuente.html</code> con <code>herramientas/catalogo.py</code>. Los datos son de ejemplo.</p></div>
<div class="seg" role="group" aria-label="Tema"><button aria-pressed="true" onclick="document.documentElement.dataset.theme='light';this.parentNode.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b===this))">Claro</button><button aria-pressed="false" onclick="document.documentElement.dataset.theme='dark';this.parentNode.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b===this))">Oscuro</button></div></header>
{body}
<section class="cat-sec" style="display:block"><h2>Tokens (claro · oscuro)</h2><div style="overflow-x:auto"><table><thead><tr><td><b>Token</b></td><td><b>Claro</b></td><td><b>Oscuro</b></td><td><b>Uso</b></td></tr></thead><tbody>{"".join(filas)}</tbody></table></div></section>
</div></body></html>'''
(R/'diseno').mkdir(exist_ok=True); (R/'diseno/catalogo.html').write_text(out,encoding='utf-8'); print('diseno/catalogo.html',len(out))
