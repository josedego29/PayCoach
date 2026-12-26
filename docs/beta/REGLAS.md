# Flexivo: reglas de agenda y cobro (lo que hace hoy el demo)

Para: Diego (dueño del producto) y Bryan (coach).
Objetivo: que revisés cada regla antes de construir la beta real con Supabase.

- Esto describe **lo que hace el código hoy**, no lo que nos gustaría que hiciera. Donde difiere de `docs/DEMO_SPEC.md` vas a ver una nota **Diferencia**.
- Los nombres entre paréntesis son solo referencia para quien programa.
- Los textos entre comillas son los que ve la persona. El demo usa al coach "Andrés"; en los ejemplos, ese nombre cambia según el coach.
- Todo el demo es simulado: no se cobra plata real, no sale ningún WhatsApp y los datos viven en el teléfono.

## 1. Glosario

| Palabra | Qué significa |
|---|---|
| Paquete (o paquete ofrecido) | Lo que el coach vende: cantidad de sesiones, ritmo, semanas de vigencia y precio. Se cobra una sola vez. |
| Paquete del cliente | Copia del paquete ofrecido al momento de comprarlo. Si el coach cambia precios después, la copia no cambia. |
| Vigencia | Hasta qué día sirve el paquete. El último día incluido. |
| Sesión | Una cita con fecha y hora. Puede estar sin marcar, "Asistió" o "No asistió". |
| Sesiones usadas | Asistidas más las faltas que descuentan. |
| Sesiones que quedan | Total del paquete (con extras) menos las usadas. |
| Por agendar | Las que quedan menos las ya agendadas sin marcar. |
| Espacio libre | Hora que el coach ofrece y que un cliente puede tomar. |
| Horario fijo | Día de la semana y hora reservados para un cliente; el demo agenda solo esas sesiones. |
| Reagendar | El cliente mueve una sesión ya agendada a otro espacio libre. |
| Falta | Sesión marcada "No asistió". |
| SINPE por confirmar | El cliente avisó que hizo un SINPE y el coach todavía no lo revisó. |
| Membresía | Lo que el coach le paga a Flexivo por usar la app. |
| Racha | Sesiones asistidas en el paquete actual. No son días seguidos. |

## 2. Paquetes y precios

### 2.1 Qué puede vender el coach

| Dato | Límite | Mensaje si no cumple |
|---|---|---|
| Sesiones | 1 a 50 | "Las sesiones deben ser de 1 a 50." |
| Por semana | "A tu ritmo" o 1 a 7 | "Las sesiones por semana deben ser de 1 a 7." |
| Semanas de vigencia | 1 a 26 | "Las semanas de vigencia deben ser de 1 a 26." |
| Precio | ₡1.000 a ₡2.000.000, sin céntimos | "El precio debe estar entre ₡1.000 y ₡2.000.000." |
| Cantidad de paquetes a la venta | Máximo 8 | "Podés tener hasta 8 paquetes. Quitá uno para agregar otro." |
| Último paquete | No se puede quitar | "Necesitás al menos un paquete a la venta." |
| Sesión extra | ₡1.000 a ₡200.000 (por defecto ₡12.000) | "La sesión extra debe costar entre ₡1.000 y ₡200.000." |

- "Por semana" es informativo para el agendado: no impide agendar más sesiones en una misma semana. Solo se usa para mostrarlo y para el tope de horarios fijos.
- Quitar o editar un paquete ofrecido no toca los paquetes ya comprados (`createPackageOffer`, `updatePackageOffer`, `deletePackageOffer`).
- Paquetes de ejemplo: 8 sesiones, 2 por semana, 4 semanas, ₡45.000; 12 sesiones, 3 por semana, 4 semanas, ₡60.000; 10 sesiones a tu ritmo, 8 semanas, ₡55.000.

### 2.2 Cómo compra el cliente

El cliente puede tener **un solo pago SINPE en espera**. Mientras exista, no puede pagar nada más: ni con tarjeta, ni otro SINPE, ni sesión extra. "Ya tenés un SINPE por confirmar. Esperá a que tu coach lo revise."

- **Con tarjeta** (simulada): un solo cobro a la tarjeta guardada y el paquete queda pagado al instante.
- **Con SINPE**: el paquete queda "pendiente" hasta que el coach confirme (detalle en la sección 5).
- El demo **no tiene pantalla para que el cliente guarde una tarjeta**. Solo tienen tarjeta los clientes de ejemplo y los que el coach crea con "tarjeta".
- **Cliente nuevo creado por el coach** (`createClient`): el paquete inicial queda **registrado como pagado de una vez**, sin cobrar nada ni pedir comprobante, con cualquiera de los dos métodos. Si es con tarjeta, se le asigna la tarjeta ficticia 4242 y se registran comisiones; si es SINPE, se inventa una referencia. Pide nombre ("Ponele el nombre al cliente.") y WhatsApp de 8 dígitos ("El WhatsApp no es válido. Usá 8 dígitos, por ejemplo 8888-7777."). No revisa clientes repetidos.

### 2.3 Cuándo empieza la vigencia

- Último día válido = día de inicio + (semanas × 7) − 1. Ejemplo: 4 semanas desde el 1 de diciembre sirve hasta el 28 de diciembre.
- **Tarjeta**: empieza el día del pago.
- **SINPE**: empieza el día en que **el coach confirma**, no el día en que el cliente pagó. Conserva la misma duración.

### 2.4 Qué pasa con las sesiones que sobran al renovar

Se revisa el último paquete pagado **el día en que se activa el nuevo** (`activatePackage`):

- Si sigue vigente ese día: las sesiones que le quedaban se suman al nuevo como extras. Las sesiones agendadas que todavía no empiezan pasan al nuevo.
- Si ya venció: las sesiones que sobraban **se pierden**. Esto aplica aunque el cliente haya reportado el SINPE antes del vencimiento y el coach lo confirme después.
- Las sesiones sumadas se pueden volver a arrastrar en la siguiente renovación, sin tope.
- **Caso dudoso**: una sesión que ya empezó pero no está marcada cuenta como "sobrante" (se suma al nuevo) y además se queda en el paquete viejo. Si después se marca, se descuenta del viejo, así que el cliente gana esa sesión. Ver pregunta 3.

### 2.5 Estados del cliente

El demo evalúa en este orden y usa la primera que se cumpla (`evaluateStatus`, `DUE_SOON_DAYS` = 2):

| Orden | Condición | Estado | Texto en la lista del coach |
|---|---|---|---|
| 1 | Tiene un SINPE en espera (paquete o sesión extra) | Pendiente | "SINPE por confirmar" |
| 2 | No tiene paquete | Vencido | "Sin paquete" |
| 3 | El último día ya pasó | Vencido | "Vencido hace 1 día" / "Vencido hace N días" |
| 4 | No le quedan sesiones | Vencido | "Terminó su paquete" |
| 5 | Vence hoy, mañana o en 2 días | Pendiente | "Vence hoy" / "Vence mañana" / "Vence en 2 días" |
| 6 | Le queda 1 sesión | Pendiente | "Le queda 1 sesión" |
| 7 | Cualquier otro caso | Al día | "Al día" |

"Paquete actual" es el último pagado; solo si no hay ninguno pagado se usa el pendiente. Por eso, mientras se confirma una renovación, se sigue agendando contra el paquete anterior.

### 2.6 Cuánto debe y próximo pago

- **Monto adeudado** (lo ve el coach): solo para pendientes y vencidos sin SINPE en espera. Es el **precio vigente** del primer paquete ofrecido con **la misma cantidad de sesiones**. Si no existe, el precio que pagó la última vez; si nunca tuvo paquete, el del primer paquete ofrecido (`amountDueCRC`).
- Ojo: el cliente, en su Inicio, ve el **precio que pagó la última vez**, no el vigente. Si el coach subió precios, ven montos distintos. En "Tu paquete" sí ve los precios vigentes.
- **Próximo pago** (cliente): el último día del paquete. Si está vencido o sin paquete, el Inicio dice "Pagá para seguir". Con un SINPE en espera dice "SINPE por confirmar".

## 3. Agenda

### 3.1 Espacios libres

Valores de ejemplo (el demo **no tiene pantalla** para cambiar horas, días ni duración):

- Horas (`freeSlotTimes`): 6:00, 7:30, 9:00, 10:30, 16:00 y 17:30.
- Días (`workDays`): lunes a sábado.
- Duración (`sessionMinutes`): 60 minutos (permitido: 15 a 180).

Un espacio se ofrece al cliente solo si (`listFreeSlots`):

- es un día que el coach atiende y no está bloqueado;
- todavía no empezó;
- no se cruza con **ninguna** sesión del coach, de cualquier cliente;
- no se cruza con el horario fijo de **otro** cliente. El suyo se muestra destacado ("Tu horario fijo").

No hay anticipación mínima para agendar: se puede tomar un espacio que empieza en un minuto. La pantalla del cliente muestra **7 días** (desde hoy si queda algo hoy; si no, desde mañana). No hay festivos automáticos.

### 3.2 Agendar (cliente)

Agendar no descuenta sesión. No hay límite de cuántas por día o por semana; el tope es "por agendar". Condiciones (`bookSession`), con su mensaje:

| Falla si | Mensaje |
|---|---|
| No hay paquete pagado | "Tu paquete todavía no está pagado. Cuando tu coach confirme el pago podés agendar." |
| La fecha pasa la vigencia | "Esa fecha es después del vencimiento de tu paquete." |
| No le quedan sesiones | "Ya usaste todas las sesiones de tu paquete. Renovalo para agendar más." |
| Ya las agendó todas | "Ya agendaste todas las sesiones de tu paquete." |
| La hora ya pasó | "Ese horario ya pasó. Elegí otro." |
| Día bloqueado | "Andrés bloqueó el 1 de enero (Feriado)." |
| Horario fijo de otro | "Ese horario está reservado para otro cliente." |
| Espacio no disponible | "Ese espacio ya no está disponible. Elegí otro." |

El cliente **no puede cancelar** una sesión; solo reagendarla. Caso dudoso: con el paquete vencido y una renovación por confirmar, la pantalla deja elegir horario pero al confirmar falla por vencimiento.

### 3.3 Días bloqueados

- El coach bloquea un rango (`blockDays`): máximo 60 días seguidos, no en el pasado, motivo opcional de hasta 40 caracteres. Mensajes: "No podés bloquear días que ya pasaron.", "Podés bloquear hasta 60 días seguidos.", "El motivo puede tener hasta 40 caracteres.", "La fecha final no puede ser antes de la inicial."
- En esos días no se ofrece espacio y nadie puede agendar ni mover. El cliente ve "Andrés no atiende ese día (motivo)."
- Las sesiones agendadas a mano **no se cancelan**: la app le avisa al coach para que las mueva o cancele. Las del horario fijo (sin marcar y sin empezar) **se quitan solas** y no gastan sesión.
- Al cliente **no le llega ningún aviso**.

**Diferencia** (v10 dice "al desbloquear vuelve"): solo vuelve si el cliente todavía tiene una sesión por agendar. Al quitarse, el horario fijo puede agendar de una vez **una fecha posterior** en su lugar (si la hay dentro de la vigencia y de las 4 semanas); en ese caso, desbloquear no la recupera.

### 3.4 Horario fijo

Quién y cuánto (`addRecurringSlot`):

- Lo reserva el coach. El día debe ser laborable y la hora una de sus horas. "Ese día no atendés. Elegí uno de tus días de trabajo." / "Elegí una de las horas de tus espacios."
- No puede cruzarse con el fijo de otro ("Ese horario ya es fijo de Daniel.") ni repetirse ("Daniel ya tiene ese horario.").
- Máximo por cliente: las sesiones por semana de su paquete; **3** si es "a tu ritmo" o no tiene paquete. "Daniel puede tener hasta 3 horarios fijos por semana. Quitá uno para cambiarlo."
- Se puede reservar **sin paquete**: no agenda nada, pero igual les quita ese espacio a los demás, sin fecha límite.
- Si después el cliente compra un paquete con menos sesiones por semana, los horarios de más se quedan.

Cómo agenda solo (`materializeRecurring`):

1. Solo con paquete pagado.
2. Desde hoy (si la hora no pasó), mirando 28 días contando hoy, y nunca después del vencimiento.
3. Nunca más sesiones que las que quedan por agendar.
4. Salta: días no laborables, días bloqueados, fechas canceladas o movidas, y horas ya ocupadas por cualquier sesión del coach. El salto es **silencioso**: nadie recibe aviso.
5. Se actualiza cuando se abre la app y después de cada cambio. Si la app queda abierta sin tocar nada, no aparecen fechas nuevas.

Cambios:

- **Cancelar o mover** una sesión de horario fijo: esa fecha no se vuelve a crear. Como la sesión vuelve a estar "por agendar", el demo puede agendar de inmediato la siguiente fecha disponible.
- **Sin paquete, vencido o agotado**: deja de agendar; al renovar, retoma solo.
- **Quitar** (`removeRecurringSlot`): borra las sesiones automáticas futuras sin marcar. Las marcadas y las que se habían movido se quedan. "Ese horario fijo ya no existe."
- El cliente ve "Tu horario fijo: ... (se agenda solo)". No puede pedirlo ni quitarlo.

### 3.5 Reagendar (cliente)

Reglas (`rescheduleMySession`, `canRescheduleMySession`):

- Solo sesiones propias, sin marcar y que no han empezado.
- **Cupo mensual**: 0 a 10 cambios por mes calendario (por defecto **2**). Cuenta cada cambio en el mes en que se hace, no en el mes de la sesión. Se renueva el día 1.
- **Límite de horas**: Sin límite, 2, 4, 6, 12, 24 o 48 horas antes (por defecto **12**). Justo en el borde todavía se puede. Con "Sin límite", se puede hasta que empiece.
- El límite de horas se mide contra la sesión **actual**, no contra la nueva: se puede mover a un espacio que empieza en minutos.
- Destino: solo un espacio libre (mismas condiciones de 3.1), dentro de la vigencia del paquete de esa sesión.
- Un intento rechazado no gasta cupo. Los cambios que hace el coach tampoco.
- Al coach **no le llega aviso** cuando el cliente reagenda.

| Caso | Mensaje |
|---|---|
| Ya marcada | "Esa sesión ya tiene la asistencia marcada." |
| Ya empezó | "Esa sesión ya empezó, así que no se puede cambiar." |
| Cupo en 0 | "Andrés no permite reagendar desde la app. Escribile para cambiar tu sesión." |
| Cupo agotado | "Ya reagendaste 2 sesiones este mes, el máximo que permite Andrés. Se renueva el 1 de enero." |
| Muy tarde | "Ya no podés reagendar esta sesión: Andrés pide hacerlo con al menos 12 horas de anticipación. Escribile si tenés un imprevisto." |
| Pasado de vigencia | "Esa fecha es después del vencimiento de tu paquete." |
| Otros | "Ese horario ya pasó. Elegí otro." / "Andrés bloqueó el ... ." / "Ese horario está reservado para otro cliente." / "Ese espacio ya no está disponible. Elegí otro." / "No encontramos esa sesión." |

Se revisa primero el cupo y después las horas. Cuando el motivo es el cupo o las horas, aparece "Escribirle a Andrés": abre WhatsApp al **número de SINPE** del coach con "Hola Andrés, tengo un imprevisto con mi sesión del jue 24 a las 6:00 a. m.". Antes del límite, el cliente ve "Podés moverla hasta el ...".

### 3.6 Lo que puede hacer el coach

| Acción | Reglas |
|---|---|
| Agregar (`addSessionForClient`) | Cliente con paquete pagado, con sesiones por agendar y dentro de la vigencia. |
| Mover (`rescheduleSession`) | Solo sin marcar. No puede correrla más allá de la vigencia (una que ya estaba después sí se puede adelantar). Sin cupo ni límite de horas. |
| Cancelar (`cancelSession`) | Solo sin marcar. **No descuenta**: la sesión vuelve a estar por agendar. No hay plazo. |

Para agregar y mover: entre las **5:00 a. m. y las 9:00 p. m.** (hora de inicio), en pasos de 15 minutos, no en el pasado, no en día bloqueado y sin cruzarse con otra sesión. El coach **sí** puede usar días que no atiende, horas fuera de su lista y horarios fijos de otros.

Mensajes: "Elegí una hora entre las 5:00 a. m. y las 9:00 p. m.", "Elegí una hora en pasos de 15 minutos, por ejemplo 7:00 o 7:15.", "Ese horario ya pasó. Elegí otro.", "Ese día está bloqueado.", "Ese horario se cruza con la sesión de Valeria a las 6:00 a. m.. Elegí otro.", "Esa fecha es después del vencimiento de su paquete.", "Esa sesión ya tiene la asistencia marcada. Quitá la marca para cambiarla.", "Este cliente todavía no tiene un paquete pagado.", "Ya usó todas las sesiones de su paquete. Tiene que renovarlo.", "Ya tiene agendadas todas las sesiones de su paquete."

Se puede cancelar o mover una sesión que **ya pasó** si nadie la marcó. Al cliente no le llega aviso de ningún cambio del coach.

## 4. Asistencia y faltas

- El coach marca "Asistió" o "No asistió" desde que la sesión **empieza** (`markAttendance`). Antes: "Esa sesión todavía no empieza."
- Se puede corregir o deshacer en cualquier momento, sin plazo.
- En Notificaciones, la pregunta "¿Valeria asistió?" aparece **10 minutos** después de terminar (`askAttendanceAfterMin`; en Ajustes: 0, 5, 10, 15 o 30; el sistema acepta de 0 a 120).
- **Si nadie marca**, la sesión sigue contando como "agendada" para siempre: no se descuenta, pero ocupa un cupo por agendar. No hay marcado automático.
- "Asistió" descuenta 1 y suma a la racha.
- "No asistió" descuenta **solo si** el ajuste lo dice. Manda el ajuste del cliente; si no tiene, el del coach (por defecto: **sí descuenta**). Se decide al momento de marcar; cambiar el ajuste después no cambia faltas ya marcadas.
- En la pantalla, el ajuste por cliente es un interruptor sí/no: una vez tocado, ese cliente ya no vuelve a seguir el ajuste del coach.
- **Racha**: sesiones asistidas en el paquete actual. Arranca en 0 con cada paquete nuevo. Una falta no la borra.

### Ánimo de la mascota

Mira las sesiones marcadas del paquete actual (`moodFor`):

| Ánimo | Cuándo |
|---|---|
| Tranquila | No hay sesiones marcadas, o la última fue hace más de 7 días |
| Triste | La última fue falta |
| Celebrando | La última fue asistida y el total asistido es un hito: completo, la mitad (redondeada hacia arriba) o múltiplo de 3 |
| Feliz | La última fue asistida, sin hito |

El mensaje cambia cada día.

### Sugerencia de quitar el horario fijo

- Aparece con **2 faltas seguidas** en sesiones de su horario fijo (descuenten o no). Una asistencia reinicia la cuenta; las sesiones sin marcar no cuentan.
- Se ve en el Panel, en Notificaciones y en el detalle del cliente: "Mariana faltó 2 veces seguidas a su horario fijo (Vie 9:00 a. m.). ¿Le quitás el horario fijo para que busque su espacio?"
- **Quitar horario fijo** quita todos los horarios de ese cliente (pide confirmación). **Mantener** la oculta hasta otras 2 faltas seguidas. Nunca se quita solo y al cliente no se le avisa.

## 5. Cobros

### 5.1 SINPE

El cliente ve el número del coach (solo lectura), copia número y monto, hace el SINPE en su banco y lo reporta.

- **En la pantalla el comprobante es obligatorio** y la referencia opcional.
- **Diferencia**: por dentro, el sistema acepta comprobante **o** referencia. "Subí el comprobante de tu SINPE o escribí la referencia."
- Referencia: 6 a 30 letras o números, sin espacios ni guiones. "La referencia debe tener entre 6 y 30 letras o números."
- Una referencia ya usada por el coach (confirmada o en espera, de cualquier cliente, sin importar mayúsculas) se rechaza: "Esa referencia ya fue usada. Revisá el comprobante de tu SINPE." La de un pago rechazado se puede volver a usar.
- Las fotos **no** se comparan: la misma imagen se puede subir dos veces.
- Imagen: PNG, JPG o WebP de hasta **300 KB**. El teléfono la achica a máximo 1280 px antes de enviarla. Mensajes: "El comprobante tiene que ser una imagen PNG, JPG o WebP.", "El comprobante pesa más de 300 KB. Probá con una imagen más liviana.", "No pudimos leer esa imagen. Probá con otra.", "Esa imagen pesa demasiado. Probá con otra."
- El monto queda fijado al momento de reportar.
- El cliente **no puede anular** un reporte, y un reporte no vence: queda en espera hasta que el coach lo revise.

El coach tiene dos opciones (`confirmSinpe`, `rejectSinpe`). Ninguna se puede deshacer; si ya se resolvió: "Este pago ya no está por confirmar."

| Acción | Qué pasa |
|---|---|
| Confirmar | El pago queda cobrado con la fecha de hoy. El paquete se activa hoy (o se suma la sesión extra). |
| No llegó | El pago queda fallido, se **borra el comprobante** y se **descarta el paquete pendiente**. El cliente puede volver a pagar. No recibe mensaje. |

Comprobantes que se conservan: los de todos los pagos en espera y solo los de los **5 confirmados más recientes** (para no llenar el teléfono). Si no hay espacio: "No hay espacio en este teléfono para guardar el comprobante. Probá con una foto más liviana." y no se guarda nada.

### 5.2 Tarjeta (simulada)

- Se cobra a la tarjeta guardada; solo se guardan los últimos 4 dígitos. Nunca número, vencimiento ni código.
- La "pasarela" simulada avisa que el pago salió bien con un mensaje firmado, y el sistema revisa firma, cliente, monto y cuenta del coach antes de darlo por pagado. El mismo aviso repetido no cobra ni activa dos veces.
- Dos toques seguidos no cobran dos veces: "Ya estamos procesando tu pago. Esperá un momento."
- Otros mensajes: "Todavía no tenés una tarjeta guardada. Pagá por SINPE.", "La tarjeta rechazó el cobro. Probá con SINPE."
- **Comisiones simuladas** (no son tarifas reales): 3,5 % de la pasarela más 1 % de Flexivo, cada una redondeada al colón. Ejemplo con ₡45.000: ₡1.575 + ₡450; al coach le quedan ₡42.975. SINPE no tiene comisión.
- No existen devoluciones, anulaciones ni contracargos.

### 5.3 Sesión extra

- Suma 1 sesión al paquete actual y **no alarga la vigencia**. Requiere paquete pagado: "Necesitás un paquete pagado para sumar una sesión extra."
- Con tarjeta se suma al instante; con SINPE, cuando el coach confirma, al paquete que sea el actual **en ese momento**. Si ya venció, se suma a un paquete vencido y no se puede usar.
- En la pantalla el botón está apagado si el cliente está "vencido", lo que incluye **haber usado todas las sesiones**: quien terminó su paquete no puede comprar una extra, aunque la vigencia siga.

### 5.4 Cobrado del mes, reporte y CSV

- Un pago cuenta en el mes en que se **confirmó** (hora de Costa Rica), no en el que se reportó.
- Se suma el monto completo (sin restar comisiones). Fallidos y en espera no cuentan.
- El Panel compara con el mes anterior (si el anterior fue ₡0, no muestra porcentaje).
- Cobros por mes: hasta 24 meses, con desglose por método (tarjeta / SINPE) y por tipo (paquete / sesión extra) (`listMonthCollections`).
- CSV de un mes: Fecha, Cliente, Tipo, Monto (CRC), Método, Referencia, Comisión pasarela (CRC), Comisión plataforma (CRC), Neto (CRC). Archivo `flexivo-AAAA-MM.csv`, preparado para abrir en Excel con tildes. **No es factura electrónica.**

## 6. Membresía del coach

- **3 meses de prueba gratis**, contados desde la primera vez que se cargan los datos. El día que se cumplen los 3 meses ya no es gratis.
- Precio: **$19,99 al mes**, en dólares (los clientes pagan en colones).
- Tarjeta: solo los 4 últimos dígitos. "Ingresá solo los últimos 4 dígitos de tu tarjeta."
- Al terminar la prueba: si hay tarjeta y no pidió "No renovar", se cobra solo (simulado) y después cada mes. Si no, queda **vencida**.
- **Pagar ahora**: requiere tarjeta ("Primero guardá una tarjeta."). Si está en prueba, **la prueba termina ese día y se pierden los días gratis que quedaban**; el siguiente cobro es en un mes. Si ya está activa: "Tu membresía ya está pagada."
- **No renovar**: sigue hasta el final del período y después vence sin cobrar. Se puede volver a activar la renovación.
- Guardar la tarjeta estando vencida no cobra solo; hay que tocar "Pagar ahora".
- **Vencida no bloquea nada** en el demo: solo muestra "Vencida" y "Activala para seguir usando Flexivo."

## 7. Mensajes y notificaciones

**Mensajes sugeridos al coach** (él decide si enviarlos; el cliente los ve en su Inicio y puede darles un corazón):

- Felicitación: al llegar a un hito del paquete (mitad, múltiplo de 3 o completo), hasta 2 días después de la última asistencia.
- Recordatorio: tras una falta de hoy, ayer o antier, si no ha asistido después.
- Banco: 7 felicitaciones y 5 recordatorios, más los propios del coach (5 a 200 caracteres). Se pueden quitar de la rotación, pero debe quedar al menos uno de cada tipo.
- **Problema conocido**: el demo recuerda "ya enviado" por cliente y por texto del motivo. Si meses después el mismo cliente vuelve a "Faltó el sábado" o "Completó 4 de 8 sesiones", aparece como "Enviado" y no se puede mandar.

**Notificaciones del coach**: preguntar asistencia; pago recibido (dura 7 días); faltas al horario fijo; deuda (todo cliente vencido); "casi termina" (le queda 1 sesión).

**Cobro vencido**: con "Aviso por WhatsApp si no paga" activo (así viene), la notificación muestra un ejemplo del mensaje: "Hola Esteban, soy Andrés. Tu paquete venció; podés renovarlo desde la app cuando querás." **No se envía nada.** El ejemplo dice "venció" aunque el cliente solo haya terminado sus sesiones o nunca haya tenido paquete.

**Diferencia**: la notificación dice "Ya recibió los avisos de cobro", pero el demo no manda ningún aviso de cobro, y el interruptor "Recordatorios de pago" del cliente no tiene ningún efecto.

El cliente no recibe avisos de sesiones agendadas, movidas o canceladas, ni de pagos rechazados. No hay notificaciones al teléfono.

## 8. Zona horaria y reloj

- "Hoy" es la fecha en **Costa Rica (UTC−6, sin cambio de horario)**, sin importar en qué zona esté configurado el teléfono (`crDate`). Las horas de las sesiones también son de Costa Rica.
- Pero el "ahora" sale del **reloj del teléfono**. Quien cambie la fecha del teléfono cambia vencimientos, plazos y cupos.
- A medianoche de Costa Rica: un paquete cuyo último día era ayer pasa a "vencido"; el día 1 se renueva el cupo de reagendados y cambia el mes del cobrado.
- Las pantallas se ponen al día cuando hay un cambio o al recargar (algunas refrescan la hora cada 30 segundos). El horario fijo agrega fechas solo al abrir la app o al haber un cambio.
- **Reloj de la demo**: se puede adelantar 1, 7 o 30 días (nunca atrasar) y congelar una hora del día. "Restablecer" vuelve a los datos de ejemplo y a la hora real. En la beta esto no existe.

## 9. Preguntas abiertas para Bryan y Diego

Prioridad = qué tan probable es que un cliente real reclame.

### Alta

1. **(Alta)** Si el cliente no pudo reagendar (cupo o límite de horas) y no llega, ¿se le descuenta? Hoy depende solo del ajuste "descontar si no asiste". ¿Querés poder perdonar una falta puntual sin cambiar el ajuste?
2. **(Alta)** SINPE reportado a tiempo pero confirmado después del vencimiento: hoy se **pierden** las sesiones que sobraban. ¿Debería contar la fecha del reporte?
3. **(Alta)** Sesión pasada sin marcar al renovar: se suma al paquete nuevo y además queda en el viejo, o sea que el cliente gana una sesión. ¿Cómo debe contarse?
4. **(Alta)** El SINPE activa el paquete el día que **el coach confirma**. Si tarda 3 días, el cliente no puede agendar mientras tanto (si no tenía otro paquete). ¿Está bien? ¿Debe haber un plazo para confirmar?
5. **(Alta)** Las sesiones sobrantes de un paquete vencido se pierden sin aviso previo. ¿Hay días de gracia? ¿El cliente lo aceptó al comprar?
6. **(Alta)** Descontar faltas viene **activado**. ¿Es lo que querés para clientes nuevos? ¿Cómo se le informa al cliente? Hoy no lo ve en ninguna parte.
7. **(Alta)** Si el coach cancela, mueve o bloquea días, al cliente **no le llega aviso**. ¿Con qué canal se le avisa en la beta?
8. **(Alta)** Si el coach bloquea días o se enferma, ¿se alarga la vigencia del paquete? Hoy no.
9. **(Alta)** No hay devoluciones, ni forma de anular un pago confirmado por error, ni de corregir un "No llegó". ¿Qué hace el coach en esos casos?
10. **(Alta)** El cliente ve el precio viejo en su Inicio y el coach ve el vigente. ¿Cuál se le cobra y cuál se muestra? ¿Hay aviso de cambio de precio?

### Media

11. **(Media)** El cliente no puede cancelar, solo reagendar. ¿Debe poder cancelar (con o sin descuento)?
12. **(Media)** ¿2 reagendados por mes y 12 horas son los valores correctos? ¿Cuenta cada cambio o cada sesión movida?
13. **(Media)** El límite de horas se mide solo contra la sesión actual: se puede mover a un espacio que empieza en minutos. ¿Debe haber anticipación mínima para agendar y reagendar?
14. **(Media)** ¿Horario fijo sin paquete o con paquete vencido? Hoy bloquea el espacio a todos sin límite de tiempo.
15. **(Media)** ¿2 faltas seguidas es el umbral correcto para sugerir quitar el horario fijo? ¿Se le avisa al cliente?
16. **(Media)** Si el horario fijo choca con otra sesión, se salta sin avisar. ¿El coach y el cliente deben enterarse?
17. **(Media)** Sesiones que nadie marca: ¿se marcan solas después de cierto tiempo? ¿Como asistida o sin descontar?
18. **(Media)** ¿Quien ya usó todas sus sesiones debe poder comprar una sesión extra? Hoy la pantalla no lo deja.
19. **(Media)** Sesión extra por SINPE confirmada con el paquete ya vencido: el cliente paga y no puede usarla. ¿Se alarga la vigencia, se guarda o se devuelve?
20. **(Media)** El comprobante es la única prueba y se pueden repetir fotos; además se borra al rechazar y después de 5 pagos confirmados. ¿Cuánto tiempo hay que guardarlos? ¿La referencia debe ser obligatoria?
21. **(Media)** Cliente vencido: ¿se le puede agendar igual "para pagar después"? Hoy no, ni el coach.
22. **(Media)** El coach puede cancelar sesiones que ya pasaron (si no estaban marcadas), lo que las devuelve al cliente. ¿Está bien? ¿Debe quedar registro de quién hizo qué?
23. **(Media)** Los recordatorios de cobro no existen todavía aunque la app dice que sí. ¿Cuáles van en la beta, cuándo y con qué permiso del cliente?
24. **(Media)** El WhatsApp al coach usa su número de SINPE. ¿Hace falta un número de WhatsApp aparte?

### Baja

25. **(Baja)** Membresía en dólares ($19,99): ¿se cobra en dólares a un coach en Costa Rica? ¿Con impuesto? ¿Y la factura?
26. **(Baja)** "Pagar ahora" durante la prueba hace perder los días gratis que quedaban. ¿Debería sumarlos?
27. **(Baja)** Membresía vencida no bloquea nada. ¿Qué se bloquea en la beta y qué les pasa a los clientes de ese coach?
28. **(Baja)** Horas, días y duración de los espacios no se pueden cambiar desde la app. ¿Qué necesita Bryan? ¿Horas distintas por día?
29. **(Baja)** "2 por semana" no limita cuántas se agendan en una semana. ¿Debería?
30. **(Baja)** Los avisos "ya enviado" se quedan pegados entre paquetes y faltas (sección 7). ¿Se corrige en la beta?
31. **(Baja)** Comisiones de 3,5 % + 1 %: son inventadas. ¿Quién las paga y cuáles son las reales?
32. **(Baja)** Clientes que se van: no se pueden borrar ni archivar. ¿Qué pasa con sus datos y su horario fijo?

## 10. Lo que cambia en la beta real

Hoy **todo se calcula en el navegador** y se guarda en el teléfono. Quien sepa abrir las herramientas del navegador puede cambiar precios, sesiones o marcarse como pagado. En la beta el teléfono solo pide; el servidor decide.

| Regla | Hoy | En la beta, en el servidor | Por qué |
|---|---|---|---|
| Quién ve qué | Filtro simulado; el enlace del cliente es la llave | Permisos por coach y cliente en la base de datos; enlace que se pueda revocar | Que nadie vea datos de otro |
| Reloj y "hoy" | Reloj del teléfono | Hora del servidor, convertida a Costa Rica | Vencimientos y plazos no se pueden falsear |
| Precios y monto a cobrar | Los calcula el navegador | El servidor los toma de la base | Que nadie elija cuánto paga |
| Confirmar pagos | Simulado | Solo el coach autenticado confirma SINPE; la tarjeta solo por aviso firmado de la pasarela, con secreto que nunca llega al teléfono | El secreto actual está a la vista |
| Cliente nuevo "ya pagado" | Automático | Registrar como pago manual del coach, identificado como tal | Trazabilidad |
| Comprobantes | Dentro del teléfono | Almacenamiento privado, con validación de tipo y tamaño | Datos bancarios personales |
| Cupos, vigencia y sesiones | Navegador | Operaciones que revisan y guardan en un solo paso | Dos personas no pueden tomar el mismo espacio a la vez |
| Límite de reagendados y horas | Navegador | Servidor | Si no, se salta fácil |
| Horario fijo | Se genera al abrir la app | Tarea programada en el servidor | Que no dependa de que alguien abra la app |
| Vencimientos, membresía y recordatorios | Se calculan al mirar | Tareas programadas que además avisen | Los avisos tienen que salir solos |
| Asistencia y cambios de agenda | Sin historial | Registro de quién, qué y cuándo | Resolver reclamos |
| Tarjetas | Últimos 4 ficticios | La pasarela guarda la tarjeta; nosotros solo su identificador y los últimos 4 | Nunca tocar datos de tarjeta |

### Nota sobre la especificación anterior

Las primeras secciones de `docs/DEMO_SPEC.md` (mensualidades, plan gratis, tarea diaria de recordatorios, páginas de pago) describen versiones ya reemplazadas. Para la beta, tomá este documento y revisá las respuestas de la sección 9.
