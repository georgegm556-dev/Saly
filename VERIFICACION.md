# Health Digital · Cómo verificar a un médico

Un médico aparece en el directorio solo cuando tiene **cédula** e **identidad** aprobadas, más su **tarjeta** registrada en Stripe. Cada revisión queda guardada: quién la hizo, cuándo y con qué evidencia.

Necesitas la actualización 8 (`actualizacion-8-verificacion.sql`) corrida en Supabase.

## Cómo te enteras y qué se publica solo (desde el 30 de diciembre de 2026)

**Correo al equipo.** Cada 2 minutos la base revisa si hay algo nuevo. Junta lo que sube un doctor y manda un solo correo cuando deja de subir. El botón abre justo eso y pide la cuenta del equipo. A las 9 a. m. recuerda lo que lleva casi un día esperando.

| Qué pasa | ¿Se publica solo? | Qué haces |
|---|---|---|
| Se registra un doctor | No | Cédula en la SEP y llamada de identidad |
| Cambia su especialidad | No: deja de verse | Revisas su cédula de nuevo |
| Sube un documento | Nunca se publica | Lo abres y apruebas la insignia |
| Foto de un doctor nuevo, cirugía, «otra foto», video | No | Aprobar o pedir un cambio |
| Foto de consultorio, retrato, equipo o congreso de un doctor **de confianza** | Sí | «Está bien» o «Quitarla» |
| Foto de perfil o portada | Sí, como siempre | «Está bien» o «Quitarla» |

**De confianza** quiere decir: identidad confirmada, no está pausado y la última foto que revisó el equipo se aprobó. Si le quitas una, la siguiente vuelve a esperar. Aunque sea de confianza, esperan las fotos que dicen mostrar accesibilidad o que traen precios, teléfonos, enlaces, promociones o la palabra «paciente».

**Quién ve qué.** Los documentos están en una carpeta privada: solo ese doctor y la cuenta del equipo. El paciente ve el número de cédula y el resultado («Cédula verificada», «Identidad por confirmar» y las insignias). Una foto que nadie ha visto no dice «revisada por Saly».

**Por qué la cédula no es automática.** Se probó el 30 de diciembre: la SEP protege su búsqueda con reCAPTCHA, su servidor rechaza el enlace directo con número (`?cedula=`) y la Constancia de Situación Profesional se comprueba por folio, pero solo confirma el nombre y si está vigente, no el número ni la carrera. Un PDF editado pasaría. Por eso la cédula se busca por número en la SEP.

**Avisarles algo a los doctores.** Panel del equipo › **Avisos a doctores**: título, texto (hasta 400 letras) y un botón que abre una parte de Saly. En «Cuándo sale» eliges ahora, mañana a las 9:00 u otro día y hora (hasta 60 días); lo programado se puede cancelar antes de que salga. Pide confirmar antes de publicar. Cada doctor lo ve arriba de su agenda hasta que toca «Entendido»; el panel dice quién lo vio. Le llega a los que ya estaban registrados y no están pausados, y deja de salir a los 60 días o al quitarlo. «Quién firma» pone tu nombre en el aviso y en los mensajes (se guarda en tu aparato). **Un mensaje para cada quien:** en «Quién lo vio y escribirles», WhatsApp y Correo abren el texto ya escrito con su nombre, tu firma y, si el aviso es de fotos, lo que le falta a ese doctor (foto, portada o más fotos); léelo y envíalo tú. No manda correos solo: «Un solo correo para todos» va sin nombre y en copia oculta, para enviarlo desde `saly.avisos@gmail.com`. Para que ese correo salga a cierta hora: en Gmail, flecha junto a «Enviar» › «Programar envío». Máximo uno o dos al mes. (Actualizaciones 32 y 33. Primer aviso: 31 de diciembre de 2026, 9:00, «Ya puedes subir tus fotos a Saly», en la app y por correo.)

**Apagar algo:** `update config_plataforma set valor='false' where clave='avisos_equipo'` (o `'fotos_confianza'`).

## 1. Ver quién está esperando

En Supabase → **SQL Editor → New query**:

```sql
select * from medicos_por_verificar();
```

Muestra a cada médico pendiente con:
- nombre, especialidad, cédula, teléfono y correo;
- cómo va su cédula y su identidad;
- cuántos documentos ha subido.

**Meta:** responder en menos de 24 horas hábiles. Es lo que le promete la app al médico.

## 2. Cédula profesional (obligatorio · lo haces tú, el médico no sube nada)

1. Entra a **cedulaprofesional.sep.gob.mx** y busca por número de cédula o por nombre.
2. Revisa que coincidan:
   - el **nombre completo**, igual al de su perfil;
   - la **profesión**: Médico Cirujano (o la carrera que corresponda: Psicología, Nutrición…);
   - que la cédula esté **vigente**.
3. Anota la institución y el año. Si te mandó su **Constancia de Situación Profesional**, escanea el QR y anota el folio.
4. Regístralo:

```sql
select * from registrar_verificacion(
  '12345678',            -- cédula del médico
  'cedula_sep',          -- paso
  'aprobado',            -- 'aprobado' o 'rechazado'
  'Arumi',               -- quién revisó
  'SEP: Médico Cirujano, UNAM 2012, cédula vigente. Constancia folio ABC123'  -- evidencia
);
```

Si no coincide, usa `'rechazado'` y agrega un mensaje para el médico como sexto dato:

```sql
select * from registrar_verificacion('12345678','cedula_sep','rechazado','Arumi',
  'El nombre en SEP es Ana López Pérez, en el perfil dice Ana López Ruiz',
  'El nombre de tu cédula no coincide con tu perfil. Corrígelo o escríbenos.');
```

El médico ve ese mensaje en su pantalla.

## 3. Llamada de bienvenida · identidad (obligatorio · 5 minutos)

1. Llama o escribe al teléfono o correo que muestra `medicos_por_verificar()` y agenden una videollamada corta.
2. En la llamada:
   - Pídele que muestre su **INE** a la cámara y compara foto y nombre con la persona y con la cédula. **No guardes foto de la INE**: solo anota que coincidió.
   - Ayúdale a revisar horarios, servicios y precios.
   - Explícale la comisión: 10% + IVA de cada consulta atendida que llegó por la app, cobrado una vez al mes (día 10), y nada si el paciente no llega o cancela.
   - Muéstrale **su enlace y su QR** (en Mi perfil): los pacientes que reserven con ellos son suyos y no paga comisión.
   - Si le interesa crecer, menciónale a Health Digital Marketing (aliado opcional, 10% de descuento). Deja claro que no contratarlo no cambia nada en la app.
3. Regístralo:

```sql
select * from registrar_verificacion('12345678','identidad','aprobado','Arumi',
  'Videollamada 12/11/2026, INE coincide con nombre y foto');
```

Cuando **cédula** e **identidad** están aprobadas, la columna `verificado` pasa a `true` sola. En cuanto registre su tarjeta, el médico aparece en el directorio.

## 4. Insignias opcionales (cuando el médico sube un documento)

Los documentos están en Supabase → **Storage → documentos-medicos**, en la carpeta del médico. Es una carpeta privada: solo la ven el médico y quien administra Supabase.

| Insignia | Qué revisas | Paso |
|---|---|---|
| Especialidad verificada | Su **cédula de especialidad** existe en la SEP con su nombre y dice esa especialidad | `especialidad` |
| Certificado por su consejo | Certificado vigente de su consejo (por ejemplo, Consejo Mexicano de Cardiología). Confírmalo en la página del consejo | `consejo` |
| Consultorio verificado | Foto de la placa con su nombre o comprobante de domicilio, y la dirección coincide | `consultorio` |

```sql
select * from registrar_verificacion('12345678','especialidad','aprobado','Arumi',
  'Cédula de especialidad 9988776 en SEP: Cardiología, UNAM 2016');
```

## 5. Reglas automáticas

- Si el médico cambia **nombre o cédula**, vuelve a "en verificación" y deja de verse en el directorio hasta que lo revises otra vez.
- Si cambia de **especialidad**, también pierde las insignias de especialidad y de consejo.
- Si cambia la **dirección o el consultorio**, pierde la insignia de consultorio.
- El médico **no puede** encender ninguna insignia ni su verificación desde la app.

## 6. Ver el historial de un médico

```sql
select paso, resultado, revisor, evidencia, creado
  from verificaciones_medico v join doctores d on d.id = v.doctor_id
 where d.cedula = '12345678' order by creado;
```

Nada de este historial se borra. Si te equivocaste, registra la revisión correcta y la más reciente es la que cuenta.
