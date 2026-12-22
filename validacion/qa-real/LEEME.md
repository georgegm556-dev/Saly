# Guiones usados en la prueba real del 21 dic 2026 (solo Supabase de pruebas)

Cada guion se niega a correr si el proyecto no tiene `entorno = pruebas` y `proyecto_ref = vysqslajstqbqivlenni`.

1. `1-preparar.sql`: marca `qa-saly-prueba-36wx` como verificado (antes false) y enciende `recorrido_activo` en QA.
2. `2-asociar-cuenta-medica-temporal.sql`: asocia ese perfil a una cuenta médica desechable creada el mismo día. Exige exactamente una cuenta así. Además se movió `medicos.user_id` con la misma guarda.
3. `3-limpiar-y-comprobar.sql`: devuelve el perfil y `medicos` a `f1302b5d…`, apaga `recorrido_activo` y muestra el estado final. Antes se revirtió `verificado` a false; después se pasaron a `omitida` los avisos en cola de las citas de prueba y se quitó la extensión `http`.

Las citas se crearon, reprogramaron y cancelaron desde las sesiones reales (interfaz y API pública con JWT de cada cuenta), no por SQL.
