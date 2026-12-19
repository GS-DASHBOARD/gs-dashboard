/* ─────────────────────────────────────────────────────────────────────────
   GS-OS · Informes a clientes (2026-12-18)
   Informe Inicial · Informe Mensual de Servicio · Informe Técnico · Anexo

   Un solo archivo, sin dependencias, que el portal carga con <script src>.
   Está separado de gs-dashboard-portal.html a propósito:
     - la parte de DATOS y de DOCUMENTOS son funciones puras (reciben datos,
       devuelven datos o HTML), así se prueban en Node con datos reales
       sin necesidad de loguearse;
     - la parte de PANTALLA (al final) es la única que toca el DOM y `sb`.
   Si este archivo no se publica, el portal sigue andando: solo falla la
   pestaña Informes.

   Reglas de impresión (las mismas que los presupuestos): A4, logos GS y
   Grupo Emdegys arriba y pie de contacto abajo en TODAS las hojas, filas de
   tabla que no se cortan entre dos hojas.
   ───────────────────────────────────────────────────────────────────────── */
(function (root) {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════
  // Metas de referencia del informe mensual. Son las de un servicio de
  // mantenimiento de clase mundial; son un valor de partida que Sebastián
  // puede ajustar acá (y que deberían coincidir con las metas de la Política
  // de Gestión de Activos cuando esté firmada).
  // ═══════════════════════════════════════════════════════════════════════
  const METAS = {
    cumplimiento: 90,      // % de preventivas cerradas a tiempo
    disponibilidad: 98,    // % estimada
    planificado: 80,       // % de OT que son preventivas (mantenimiento planificado)
    satisfaccion: 4.5,     // promedio sobre 5
    backlog: 0,            // OT abiertas hace más de 7 días
  };

  // ═══════════════════════════════════════════════════════════════════════
  // Utilidades de fecha. Todas las fechas son 'YYYY-MM-DD' (sin pasar por UTC:
  // new Date('2026-12-18') da el 17 en Argentina).
  // ═══════════════════════════════════════════════════════════════════════
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const MESES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  function esc(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function utc(s) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; }
  function dias(a, b) { return Math.round((utc(b) - utc(a)) / 86400000); }
  function sumarDias(s, n) { const d = new Date(utc(s) + n * 86400000); return d.toISOString().slice(0, 10); }
  function hoyISO() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fecha(s) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : '—'; }
  function fechaLarga(s) { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? (+m[3]) + ' de ' + MESES[+m[2] - 1] + ' de ' + m[1] : ''; }
  function mesLargo(ym) { const m = /^(\d{4})-(\d{2})/.exec(ym || ''); return m ? MESES[+m[2] - 1] + ' de ' + m[1] : ''; }
  function mesCorto(ym) { const m = /^(\d{4})-(\d{2})/.exec(ym || ''); return m ? MESES_CORTO[+m[2] - 1] + '-' + m[1].slice(2) : ''; }
  function rangoMes(ym) {
    const m = /^(\d{4})-(\d{2})$/.exec(ym); if (!m) throw new Error('Período inválido: ' + ym);
    const y = +m[1], mo = +m[2];
    const ultimo = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    return { desde: ym + '-01', hasta: ym + '-' + String(ultimo).padStart(2, '0') };
  }
  function sumarMeses(ym, n) {
    const m = /^(\d{4})-(\d{2})$/.exec(ym); const t = (+m[1]) * 12 + (+m[2] - 1) + n;
    return Math.floor(t / 12) + '-' + String((t % 12) + 1).padStart(2, '0');
  }
  const maxS = (a, b) => (a > b ? a : b);
  const minS = (a, b) => (a < b ? a : b);
  function solape(d1, h1, d2, h2) { const a = maxS(d1, d2), b = minS(h1, h2); return a > b ? 0 : dias(a, b) + 1; }
  function redondear(n, dec) { const f = Math.pow(10, dec == null ? 1 : dec); return Math.round(n * f) / f; }
  function numFmt(n, dec) { return n == null || isNaN(n) ? '—' : Number(n).toLocaleString('es-AR', { minimumFractionDigits: dec || 0, maximumFractionDigits: dec == null ? 1 : dec }); }

  // ═══════════════════════════════════════════════════════════════════════
  // Datos de dominio
  // ═══════════════════════════════════════════════════════════════════════
  const esCorrectiva = (o) => o.tipo === 'correctivo' || o.tipo === 'emergencia';
  // "Cierre sin ejecutar" reutiliza CANCELADA con motivo escrito: no cuenta como hecha
  // (no suma al cumplimiento ni cierra una falla) y tampoco como orden abierta.
  const noEjecutada = (o) => o.estado === 'CANCELADA';
  // Una sola respuesta por OT, la última: la de verificación (seguimiento tras reabrir la OT y resolver la NC)
  // reemplaza a la original, así una misma orden no pesa doble. Se evalúa "al corte": en el mes del reclamo cuenta el reclamo.
  function encuestasVigentes(encs, hasta) {
    const ord = (e) => String(e.fecha) + '|' + (e.es_verificacion ? '1' : '0') + '|' + String(e.created_at || '');
    const ultima = {};
    (encs || []).filter((e) => e.ot_id && (!hasta || e.fecha <= hasta)).forEach((e) => { const u = ultima[e.ot_id]; if (!u || ord(e) > ord(u)) ultima[e.ot_id] = e; });
    return (encs || []).filter((e) => !e.ot_id || (hasta && e.fecha > hasta) || ultima[e.ot_id] === e);
  }
  // Partes (activos.activo_padre_id): un equipo es lo que no tiene padre. Las órdenes de una
  // parte cuentan para el equipo del que cuelga.
  const esEquipo = (a) => !a.activo_padre_id;
  function raizDe(activos) {
    const por = {}; activos.forEach((a) => { por[a.id] = a; });
    const r = {};
    activos.forEach((a) => { let x = a, n = 0; while (x.activo_padre_id && por[x.activo_padre_id] && n < 10) { x = por[x.activo_padre_id]; n++; } r[a.id] = x.id; });
    return r;
  }
  const rangoTxt = (t) => (t && (t.valor_min != null || t.valor_max != null) ? ' — medir: ' + (t.valor_min != null ? t.valor_min : '…') + ' a ' + (t.valor_max != null ? t.valor_max : '…') + (t.unidad ? ' ' + t.unidad : '') : '');
  const esPreventiva = (o) => o.tipo === 'preventivo';

  // Fecha desde la que un equipo cuenta como "en servicio" para GS: la más
  // antigua entre el relevamiento (catastro) y el alta en el sistema. No se usa
  // fecha_instalacion: es la edad del equipo, no desde cuándo lo atiende GS.
  function altaActivo(a) {
    const f = a.ficha_tecnica || {};
    const c = [f.fecha_catastro, String(a.created_at || '').slice(0, 10)].filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x || '')).sort();
    return c[0] || null;
  }

  // Número de OT para el cliente. Si la migración que numera las OT todavía no
  // está aplicada, cae a una referencia derivada del id para no mostrar vacío.
  function otNumero(ot) {
    if (ot && ot.nro != null) return 'OT N° ' + String(ot.nro).padStart(4, '0');
    const id = String((ot && ot.id) || '');
    // Preventivas generadas por el cron: OT-PREV-<id del activo>-<AAAAMMDD>.
    const pv = /^OT-PREV-ACT-(\d+)-(\d{8})$/.exec(id);
    if (pv) return 'OT-PV-' + pv[2].slice(2) + '-' + pv[1].slice(-4);
    return 'OT-' + id.replace(/\D/g, '').slice(-6);
  }

  // "OT N° 0106, OT N° 0107, ... OT N° 0117" -> "OT N° 0106 al 0117"
  function rangoOT(lista) {
    const nums = lista.map((x) => { const m = /^OT N° (\d+)$/.exec(x); return m ? Number(m[1]) : null; });
    if (nums.some((n) => n == null)) return lista.slice().sort().join(', ');
    const ord = nums.slice().sort((a, b) => a - b); const partes = []; let ini = ord[0], ant = ord[0];
    const p4 = (n) => String(n).padStart(4, '0');
    for (let i = 1; i <= ord.length; i++) {
      if (i < ord.length && ord[i] === ant + 1) { ant = ord[i]; continue; }
      partes.push(ini === ant ? 'OT N° ' + p4(ini) : (ant === ini + 1 ? 'OT N° ' + p4(ini) + ' y ' + p4(ant) : 'OT N° ' + p4(ini) + ' al ' + p4(ant)));
      ini = ord[i]; ant = ord[i];
    }
    return partes.join(', ');
  }

  function tipoOT(o) { return esPreventiva(o) ? 'Preventivo' : o.tipo === 'emergencia' ? 'Emergencia' : 'Correctivo'; }

  // ───────────────────────────────────────────────────────────────────────
  // Indicadores de gestión de activos
  // Todo se calcula desde las OT y la fecha de alta de cada equipo; nada se
  // carga a mano. Las definiciones están al pie del informe, para que el
  // cliente (y un auditor) sepan exactamente qué se midió.
  // ───────────────────────────────────────────────────────────────────────
  function calcularIndicadores(p) {
    const hoy = p.hoy || hoyISO();
    const desde = p.desde, hasta = p.hasta;
    const corte = minS(hasta, hoy);                       // mes en curso: se mide hasta hoy
    const ids = new Set(p.activos.map((a) => a.id));
    const raiz = raizDe(p.activos);
    const ots = (p.ots || []).filter((o) => ids.has(o.activo_id));

    // Días-equipo en servicio dentro del período (solo equipos; las partes cuentan en su equipo)
    let diasEquipo = 0, equipos = 0;
    const diasPorActivo = {};
    p.activos.filter(esEquipo).forEach((a) => {
      const alta = altaActivo(a);
      if (!alta || (a.estado && a.estado !== 'ACTIVO')) return;
      const dd = solape(desde, corte, alta, corte);
      if (dd > 0) { diasEquipo += dd; equipos++; diasPorActivo[a.id] = dd; }
    });

    const enPeriodo = (s) => s && s >= desde && s <= hasta;
    const preventivas = ots.filter((o) => esPreventiva(o) && enPeriodo(o.fecha_apertura));
    const fallas = ots.filter((o) => esCorrectiva(o) && !noEjecutada(o) && enPeriodo(o.fecha_apertura));
    const noEjecutadas = ots.filter((o) => noEjecutada(o) && enPeriodo(o.fecha_cierre || o.fecha_apertura));

    // Cumplimiento del plan preventivo: cerradas a más tardar en su vencimiento
    // (o al fin del período si no tienen) sobre las programadas del período.
    const aTiempo = preventivas.filter((o) => o.estado === 'CERRADA' && o.fecha_cierre && o.fecha_cierre <= (o.fecha_vencimiento || hasta));
    const cumplimiento = preventivas.length ? redondear(aTiempo.length / preventivas.length * 100, 0) : null;

    // MTBF: días-equipo en servicio / cantidad de fallas.
    const mtbf = fallas.length ? redondear(diasEquipo / fallas.length, 0) : null;

    // MTTR: de las correctivas cerradas en el período, horas reales si están
    // cargadas y si no, los días entre apertura y cierre.
    const reparadas = ots.filter((o) => esCorrectiva(o) && o.estado === 'CERRADA' && enPeriodo(o.fecha_cierre));
    const horasRep = reparadas.map((o) => (o.tiempo_real_horas != null && o.tiempo_real_horas !== '' ? Number(o.tiempo_real_horas) : dias(o.fecha_apertura, o.fecha_cierre) * 24));
    const mttrHoras = horasRep.length ? redondear(horasRep.reduce((a, b) => a + b, 0) / horasRep.length, 1) : null;

    // Disponibilidad estimada: se resta TODO el tiempo con OT correctiva
    // abierta (criterio conservador; GS no mide hoy horas de marcha del equipo).
    let diasParada = 0;
    ots.filter((o) => esCorrectiva(o) && !noEjecutada(o)).forEach((o) => {
      const fin = o.estado === 'CERRADA' && o.fecha_cierre ? o.fecha_cierre : corte;
      const dp = solape(desde, corte, o.fecha_apertura, fin);
      diasParada += Math.min(dp, diasPorActivo[raiz[o.activo_id]] || 0);
    });
    const disponibilidad = diasEquipo ? redondear((1 - diasParada / diasEquipo) * 100, 1) : null;

    // Backlog: OT abiertas al corte con más de 7 días.
    const abiertas = ots.filter((o) => o.fecha_apertura <= corte && !noEjecutada(o) && !(o.estado === 'CERRADA' && o.fecha_cierre && o.fecha_cierre <= corte));
    const backlog = abiertas.filter((o) => dias(o.fecha_apertura, corte) > 7).length;

    const totalOT = preventivas.length + fallas.length;
    const planificado = totalOT ? redondear(preventivas.length / totalOT * 100, 0) : null;

    // Tiempo de respuesta contra el plazo contractual (columnas respuesta_vence / respondida_en de las
    // OT correctivas y de las solicitudes de cliente): se cuenta lo que ya venció o ya se respondió.
    const conPlazo = ots.filter((o) => esCorrectiva(o) && !noEjecutada(o)).concat(p.solicitudes || []).filter((x) => x.respuesta_vence && enPeriodo(String(x.respuesta_vence).slice(0, 10)));
    const respondibles = conPlazo.filter((x) => x.respondida_en || String(x.respuesta_vence).slice(0, 10) <= corte);
    const respATiempo = respondibles.filter((x) => x.respondida_en && x.respondida_en <= x.respuesta_vence);
    const respuestas = { n: respondibles.length, aTiempo: respATiempo.length, pct: respondibles.length ? redondear(respATiempo.length / respondibles.length * 100, 0) : null };

    const enc = encuestasVigentes(p.encuestas, corte).filter((e) => enPeriodo(e.fecha));
    const prom = (k) => { const v = enc.map((e) => e[k]).filter((x) => x != null); return v.length ? redondear(v.reduce((a, b) => a + b, 0) / v.length, 1) : null; };

    return {
      desde, hasta, corte, enCurso: hasta > hoy,
      equipos, diasEquipo,
      preventivasProgramadas: preventivas.length, preventivasATiempo: aTiempo.length, cumplimiento,
      fallas: fallas.length, mtbfDias: mtbf,
      reparadas: reparadas.length, mttrHoras,
      diasParada, disponibilidad,
      backlog, abiertas: abiertas.length,
      planificado, respuestas, noEjecutadas: noEjecutadas.length,
      encuestas: enc.length, satisfaccion: prom('puntaje_general'),
      satisfaccionDim: { puntualidad: prom('puntaje_puntualidad'), calidad: prom('puntaje_calidad'), comunicacion: prom('puntaje_comunicacion') },
    };
  }

  // Mes, mes anterior y acumulado desde que GS tiene a cargo la flota.
  function indicadoresMensual(p) {
    const r = rangoMes(p.periodo);
    const hoy = p.hoy || hoyISO();
    const base = { activos: p.activos, ots: p.ots, encuestas: p.encuestas, solicitudes: p.solicitudes, hoy };
    const actual = calcularIndicadores({ ...base, desde: r.desde, hasta: r.hasta });
    const rp = rangoMes(sumarMeses(p.periodo, -1));
    const anterior = calcularIndicadores({ ...base, desde: rp.desde, hasta: rp.hasta });
    const altas = p.activos.map(altaActivo).filter(Boolean).sort();
    const acumulado = altas.length ? calcularIndicadores({ ...base, desde: altas[0], hasta: r.hasta }) : null;
    const hayAnterior = anterior.equipos > 0;
    return { actual, anterior: hayAnterior ? anterior : null, acumulado };
  }

  // ───────────────────────────────────────────────────────────────────────
  // Plan anual por equipo
  // Se proyecta desde lo que está CARGADO: el plan asignado a cada equipo y la
  // próxima fecha de cada tarea. Una tarea cada N días cae cada round(N/30)
  // meses a partir de su próxima fecha. En una visita mayor (tareas de 180
  // días o más) el mes es 'V'; con tareas trimestrales 'T'; solo mensuales 'M'.
  // ───────────────────────────────────────────────────────────────────────
  function frecuenciaMeses(dd) { return Math.max(1, Math.round(Number(dd) / 30)); }
  function etiquetaFrecuencia(dd) {
    dd = Number(dd);
    if (dd === 30) return 'Mensual'; if (dd === 90) return 'Trimestral'; if (dd === 180) return 'Semestral'; if (dd === 365) return 'Anual';
    return 'Cada ' + dd + ' días';
  }

  function proyectarPlanAnual(p) {
    const meses = []; for (let i = 0; i < (p.meses || 12); i++) meses.push(sumarMeses(p.desdeMes, i));
    const tareaPorId = {}; (p.tareas || []).forEach((t) => { tareaPorId[t.id] = t; });
    const asigPorActivo = {};
    (p.asignaciones || []).filter((a) => a.vigente !== false).forEach((a) => { (asigPorActivo[a.activo_id] = asigPorActivo[a.activo_id] || []).push(a); });
    const estPorAsig = {}; (p.estados || []).forEach((e) => { (estPorAsig[e.asignacion_id] = estPorAsig[e.asignacion_id] || []).push(e); });

    return p.activos.map((a) => {
      const asigs = asigPorActivo[a.id] || [];
      const celdas = meses.map((ym) => ({ ym, tipo: '-', tareas: 0 }));
      let ultima = null, proxima = null; const planIds = [];
      asigs.forEach((as) => {
        if (planIds.indexOf(as.plan_id) < 0) planIds.push(as.plan_id);
        (estPorAsig[as.id] || []).forEach((e) => {
          const t = tareaPorId[e.tarea_id]; if (!t || !t.frecuencia_dias) return;
          if (e.ultima_ejecucion_fecha && (!ultima || e.ultima_ejecucion_fecha > ultima)) ultima = e.ultima_ejecucion_fecha;
          if (!e.proxima_ejecucion_fecha) return;
          if (!proxima || e.proxima_ejecucion_fecha < proxima) proxima = e.proxima_ejecucion_fecha;
          const paso = frecuenciaMeses(t.frecuencia_dias);
          for (let ym = e.proxima_ejecucion_fecha.slice(0, 7); ym <= meses[meses.length - 1]; ym = sumarMeses(ym, paso)) {
            const c = celdas.find((x) => x.ym === ym); if (!c) continue;
            c.tareas++;
            const nivel = t.frecuencia_dias >= 180 ? 'V' : t.frecuencia_dias >= 90 ? 'T' : 'M';
            const orden = { '-': 0, M: 1, T: 2, V: 3 };
            if (orden[nivel] > orden[c.tipo]) c.tipo = nivel;
          }
        });
      });
      return { activo: a, planes: planIds, celdas, ultima, proxima, sinPlan: asigs.length === 0 };
    });
  }

  // Tareas de cada plan agrupadas por frecuencia, para la hoja "qué se hace".
  function tareasPorPlan(planes, tareas, planIds) {
    return planIds.map((id) => {
      const plan = (planes || []).find((x) => x.id === id) || { id, nombre: id };
      const lista = (tareas || []).filter((t) => t.plan_id === id).sort((x, y) => (x.frecuencia_dias - y.frecuencia_dias) || (x.orden - y.orden));
      return { plan, tareas: lista };
    });
  }

  // ───────────────────────────────────────────────────────────────────────
  // Armado de los "datos" de cada informe. Esto es lo que se guarda como foto
  // en informes_emitidos.datos: contiene todo lo necesario para volver a
  // dibujar el informe idéntico (menos las imágenes, que se piden por ruta).
  // ───────────────────────────────────────────────────────────────────────
  function fichaResumen(a) {
    const f = a.ficha_tecnica || {};
    const partes = [];
    if (f.tipo_equipo) partes.push(f.tipo_equipo);
    if (f.capacidad) partes.push(f.capacidad);
    if (f.tipo_gas_refrigerante) partes.push(f.tipo_gas_refrigerante);
    return partes.join(' · ');
  }

  // Lo anotado en "otros datos" del relevamiento mezcla tres cosas distintas:
  // un problema real (pérdida, rotura), un dato que falta (sin número de serie)
  // y simples datos técnicos (potencia del compresor). Solo el primero es un
  // hallazgo; los otros dos no pueden salir en rojo como si fueran fallas.
  function clasificarObservacion(txt) {
    const t = String(txt || '');
    if (!t.trim()) return null;
    if (/p[eé]rdida|fuga|reemplaz|reparar|aver[ií]|\brot[oa]s?\b|da[nñ]ad|no funciona|no enfr[ií]a|ruido|[oó]xid|deterior|falla|falta[n]? |golpe/i.test(t)) return 'problema';
    if (/no posee|sin n[uú]mero|sin placa|ilegible|no tiene|no se (pudo )?(ve|lee)/i.test(t)) return 'faltante';
    return 'tecnico';
  }

  function activoFila(a, cats) {
    const f = a.ficha_tecnica || {};
    const cat = cats && a.categoria_id ? (cats[a.categoria_id] || null) : null;
    return {
      id: a.id, codigo: a.codigo, nombre: a.nombre, categoria: a.categoria || '', categoria_iso: cat ? (cat.id + ' ' + cat.nombre) : (a.categoria_id || ''),
      marca: a.marca || '', modelo: a.modelo || '', serie: a.numero_serie || '', ubicacion: a.ubicacion || '',
      criticidad: a.criticidad || '', estado: a.estado || '', alta: altaActivo(a), ficha: fichaResumen(a),
      limpieza: f.estado_limpieza || '', observaciones: f.otros_datos || '', obs_clase: clasificarObservacion(f.otros_datos),
      es_parte: !!a.activo_padre_id, padre_id: a.activo_padre_id || null,
    };
  }

  function datosInicial(fx, opts) {
    opts = opts || {};
    const hoy = opts.hoy || hoyISO();
    const cats = {}; (fx.categorias || []).forEach((c) => { cats[c.id] = c; });
    const todos = fx.activos.slice().sort((a, b) => String(a.codigo).localeCompare(String(b.codigo)));
    const equipos = todos.filter(esEquipo);
    // Catastro: cada equipo seguido de sus partes (a cualquier profundidad).
    const activos = [];
    const hijosDe = (id) => todos.filter((x) => x.activo_padre_id === id);
    const agregar = (a) => { activos.push(a); hijosDe(a.id).forEach(agregar); };
    equipos.forEach(agregar);
    todos.forEach((a) => { if (activos.indexOf(a) < 0) activos.push(a); });   // partes huérfanas: no se pierden
    const filas = activos.map((a) => activoFila(a, cats));
    const filasEq = filas.filter((f) => !f.es_parte);
    // Fecha del relevamiento: la del catastro cargado en la ficha (no el alta en el sistema).
    const altas = activos.map((a) => (a.ficha_tecnica || {}).fecha_catastro).filter(Boolean).sort();
    if (!altas.length) filas.forEach((f) => { if (f.alta) altas.push(f.alta); });
    altas.sort();
    const desdeMes = opts.desdeMes || sumarMeses(proximaVisitaMes(fx, hoy), 0);
    const plan = proyectarPlanAnual({ activos: equipos, asignaciones: fx.asignaciones, tareas: fx.tareas, estados: fx.estados, desdeMes, meses: 12 });
    const planIds = []; plan.forEach((p) => p.planes.forEach((id) => { if (planIds.indexOf(id) < 0) planIds.push(id); }));
    const idsAct = new Set(activos.map((a) => a.id));
    const ots = (fx.ots || []).filter((o) => idsAct.has(o.activo_id));
    const porId = {}; activos.forEach((a) => { porId[a.id] = a; });

    // Hallazgos del relevamiento: lo anotado en el catastro + correctivas abiertas.
    const hallazgos = [];
    filas.forEach((f) => {
      const a = porId[f.id];
      const abiertas = ots.filter((o) => o.activo_id === a.id && esCorrectiva(o) && o.estado !== 'CERRADA' && !noEjecutada(o));
      const visitaMayor = ots.find((o) => o.activo_id === a.id && esPreventiva(o) && o.estado === 'CERRADA' && o.fecha_cierre === f.alta);
      const items = [];
      if (f.obs_clase === 'problema') items.push({ tipo: 'Falla detectada', detalle: f.observaciones, accion: abiertas.length ? 'Reparación programada: ' + abiertas.map((o) => otNumero(o) + ' (abierta ' + fecha(o.fecha_apertura) + ')').join(', ') : 'A definir con el cliente', estado: abiertas.length ? 'En gestión' : 'Pendiente' });
      if (f.obs_clase === 'faltante') items.push({ tipo: 'Dato faltante', detalle: f.observaciones, accion: 'Completar en la próxima visita', estado: 'Pendiente' });
      if (/muy sucio|sucio/i.test(f.limpieza)) items.push({ tipo: 'Limpieza', detalle: 'Equipo encontrado ' + String(f.limpieza).toLowerCase() + ' al momento del relevamiento.', accion: visitaMayor ? 'Limpieza profunda en la visita mayor del ' + fecha(visitaMayor.fecha_cierre) + ' (' + otNumero(visitaMayor) + ')' : 'A programar', estado: visitaMayor ? 'Resuelto' : 'Pendiente' });
      items.forEach((it) => hallazgos.push({ codigo: f.codigo, equipo: f.nombre, ubicacion: f.ubicacion, ...it }));
    });

    const cuenta = (k) => { const m = {}; filasEq.forEach((f) => { const v = f[k] || 'Sin dato'; m[v] = (m[v] || 0) + 1; }); return Object.keys(m).sort().map((n) => ({ nombre: n, cantidad: m[n] })); };
    const tecnicos = filas.filter((f) => f.obs_clase === 'tecnico').map((f) => ({ codigo: f.codigo, equipo: f.nombre, detalle: f.observaciones }));
    return {
      tipo: 'INICIAL',
      cliente: clienteDatos(fx.cliente),
      relevamiento: altas.length ? altas[0] : null,
      emitido: hoy,
      resumen: { equipos: filasEq.length, partes: filas.length - filasEq.length, categorias: cuenta('categoria'), criticidad: cuenta('criticidad'), ubicaciones: cuenta('ubicacion'), limpieza: cuenta('limpieza'), sinPlan: plan.filter((p) => p.sinPlan).length, hallazgos: hallazgos.length },
      activos: filas,
      hallazgos, tecnicos,
      desdeMes,
      plan: plan.map((p) => ({ activo_id: p.activo.id, codigo: p.activo.codigo, equipo: p.activo.nombre, ubicacion: p.activo.ubicacion || '', planes: p.planes, celdas: p.celdas, ultima: p.ultima, proxima: p.proxima, sinPlan: p.sinPlan })),
      tareasPlanes: tareasPorPlan(fx.planes, fx.tareas, planIds).map((x) => ({ plan: { id: x.plan.id, nombre: x.plan.nombre, fuente: x.plan.fuente || '' }, tareas: x.tareas.map((t) => ({ frecuencia: t.frecuencia_dias, sistema: t.sistema, accion: t.accion, contenido: t.contenido + rangoTxt(t), especialista: !!t.requiere_especialista })) })),
    };
  }

  // Primer mes con tareas vencidas por venir (el plan anual arranca ahí).
  function proximaVisitaMes(fx, hoy) {
    const f = (fx.estados || []).map((e) => e.proxima_ejecucion_fecha).filter((x) => x && x >= hoy).sort();
    return (f[0] || hoy).slice(0, 7);
  }

  function clienteDatos(c) {
    c = c || {};
    return { id: c.id, nombre: c.nombre || '', razon_social: c.razon_social || c.nombre || '', cuit: c.cuit || '', direccion: c.direccion || '', contacto: c.contacto || '' };
  }

  function datosMensual(fx, periodo, opts) {
    opts = opts || {};
    const hoy = opts.hoy || hoyISO();
    const r = rangoMes(periodo);
    const cats = {}; (fx.categorias || []).forEach((c) => { cats[c.id] = c; });
    const activos = fx.activos.slice().sort((a, b) => String(a.codigo).localeCompare(String(b.codigo)));
    const porId = {}; activos.forEach((a) => { porId[a.id] = a; });
    const ots = (fx.ots || []).filter((o) => porId[o.activo_id]).sort((a, b) => String(a.fecha_apertura).localeCompare(String(b.fecha_apertura)) || String(a.id).localeCompare(String(b.id)));
    const encuestas = (fx.encuestas || []);
    const ind = indicadoresMensual({ periodo, activos, ots, encuestas, solicitudes: fx.solicitudes, hoy });
    const corte = minS(r.hasta, hoy);
    const enPeriodo = (s) => s && s >= r.desde && s <= r.hasta;

    // Trabajos del mes: OT abiertas o cerradas dentro del período.
    const delMes = ots.filter((o) => enPeriodo(o.fecha_apertura) || enPeriodo(o.fecha_cierre));
    const trabajos = delMes.map((o) => ({
      ot: otNumero(o), ot_id: o.id, fecha: o.fecha_cierre && enPeriodo(o.fecha_cierre) ? o.fecha_cierre : o.fecha_apertura,
      codigo: porId[o.activo_id].codigo, equipo: porId[o.activo_id].nombre, ubicacion: porId[o.activo_id].ubicacion || '',
      tipo: tipoOT(o), detalle: noEjecutada(o) && o.motivo_cierre ? (o.descripcion || '') + ' — No ejecutada: ' + o.motivo_cierre : (o.descripcion || ''), estado: o.estado === 'CERRADA' ? 'Cerrada' : o.estado === 'EN_CURSO' ? 'En curso' : o.estado === 'CANCELADA' ? 'Cancelada' : 'Abierta',
      cierre: o.fecha_cierre || null,
    }));
    // Las preventivas de la misma visita (misma fecha, mismo texto) se resumen en una línea.
    const visitas = [];
    trabajos.filter((t) => t.tipo === 'Preventivo').forEach((t) => {
      const k = t.fecha + '|' + t.detalle + '|' + t.estado;
      let v = visitas.find((x) => x.k === k);
      if (!v) { v = { k, fecha: t.fecha, detalle: t.detalle, estado: t.estado, equipos: [], ots: [] }; visitas.push(v); }
      v.equipos.push(t.codigo); v.ots.push(t.ot);
    });

    // Desvíos: correctivas abiertas al corte + no conformidades del período vinculadas a equipos del cliente.
    const desvios = [];
    ots.filter((o) => esCorrectiva(o) && !noEjecutada(o) && o.fecha_apertura <= corte && !(o.estado === 'CERRADA' && o.fecha_cierre && o.fecha_cierre <= corte)).forEach((o) => {
      const enSec3 = enPeriodo(o.fecha_apertura) || enPeriodo(o.fecha_cierre);
      const txt = String(o.descripcion || '');
      const primera = txt.split(/(?<=[.;])\s/)[0] || txt;
      desvios.push({ origen: 'OT correctiva abierta', ref: otNumero(o), fecha: o.fecha_apertura, codigo: porId[o.activo_id].codigo, equipo: porId[o.activo_id].nombre, detalle: enSec3 ? primera + ' (detalle en la sección 3)' : txt, estado: 'Abierta', dias: dias(o.fecha_apertura, corte) });
    });
    // Visitas u órdenes que se cerraron SIN ejecutar (estado CANCELADA, con motivo escrito): el cliente tiene que verlas.
    ots.filter((o) => noEjecutada(o) && (enPeriodo(o.fecha_cierre) || enPeriodo(o.fecha_apertura))).forEach((o) => {
      desvios.push({ origen: 'Servicio no ejecutado', ref: otNumero(o), fecha: o.fecha_cierre || o.fecha_apertura, codigo: porId[o.activo_id].codigo, equipo: porId[o.activo_id].nombre, detalle: (o.motivo_cierre || 'Sin motivo registrado') + (o.decidido_por ? ' (decidido por ' + o.decidido_por + ')' : ''), estado: 'Cancelada', dias: null });
    });
    // Mediciones del plan fuera de rango (ot_tareas_resultado).
    const otPorId = {}; ots.forEach((o) => { otPorId[o.id] = o; });
    const tareaPorId = {}; (fx.tareas || []).forEach((t) => { tareaPorId[t.id] = t; });
    (fx.resultados || []).filter((x) => x.fuera_de_rango && otPorId[x.ot_id] && (enPeriodo(otPorId[x.ot_id].fecha_cierre) || enPeriodo(otPorId[x.ot_id].fecha_apertura))).forEach((x) => {
      const o = otPorId[x.ot_id]; const t = tareaPorId[x.tarea_id] || {}; const corr = x.ot_correctiva_id ? ots.find((y) => y.id === x.ot_correctiva_id) : null;
      desvios.push({ origen: 'Medición fuera de rango', ref: otNumero(o), fecha: o.fecha_cierre || o.fecha_apertura, codigo: porId[o.activo_id].codigo, equipo: porId[o.activo_id].nombre, detalle: ((t.accion || '') + ' ' + (t.contenido || '')).trim() + ': ' + x.valor_medido + (x.unidad ? ' ' + x.unidad : '') + (t.valor_min != null || t.valor_max != null ? ' (rango ' + (t.valor_min != null ? t.valor_min : '…') + ' a ' + (t.valor_max != null ? t.valor_max : '…') + ')' : ''), estado: corr ? 'Correctiva ' + otNumero(corr) : 'Sin correctiva', dias: null });
    });
    (fx.nc || []).filter((n) => (porId[n.activo_id] || otPorId[n.ot_id]) && enPeriodo(n.fecha)).forEach((n) => {
      const act = porId[n.activo_id] || porId[otPorId[n.ot_id].activo_id];
      desvios.push({ origen: 'No conformidad', ref: n.id, fecha: n.fecha, codigo: act.codigo, equipo: act.nombre, detalle: n.descripcion || '', estado: n.estado === 'CERRADA' ? 'Cerrada' : 'Abierta', dias: n.estado === 'CERRADA' ? null : dias(n.fecha, corte) });
    });
    (fx.eventos || []).filter((e) => e.tipo === 'hallazgo' && enPeriodo(String(e.ocurrido_en_dispositivo || '').slice(0, 10))).forEach((e) => {
      const o = ots.find((x) => x.id === e.ot_id); if (!o) return;
      desvios.push({ origen: 'Hallazgo en visita', ref: otNumero(o), fecha: String(e.ocurrido_en_dispositivo).slice(0, 10), codigo: porId[o.activo_id].codigo, equipo: porId[o.activo_id].nombre, detalle: e.nota || '', estado: 'Informado', dias: null });
    });

    // Fallas / reparaciones adicionales entre preventivos: correctivas del período.
    const cf = {}; (fx.codigos_falla || []).forEach((c) => { cf[c.id] = c; });
    const reparaciones = ots.filter((o) => esCorrectiva(o) && !noEjecutada(o) && (enPeriodo(o.fecha_apertura) || enPeriodo(o.fecha_cierre))).map((o) => {
      const f = o.codigo_falla_id ? cf[o.codigo_falla_id] : null;
      return { ot: otNumero(o), fecha: o.fecha_apertura, cierre: o.fecha_cierre || null, codigo: porId[o.activo_id].codigo, equipo: porId[o.activo_id].nombre, tipo: tipoOT(o), detalle: o.descripcion || '', falla: f ? f.problema : '', causa: f ? (f.causa || '') : '', accion: f ? (f.accion || '') : '', estado: o.estado === 'CERRADA' ? 'Cerrada' : 'Abierta' };
    });

    const encTodas = encuestas.filter((e) => enPeriodo(e.fecha));
    const enc = encuestasVigentes(encuestas, corte).filter((e) => enPeriodo(e.fecha));
    const sat = { n: enc.length, reclamos: encTodas.filter((e) => e.puntaje_general <= 2).length, general: ind.actual.satisfaccion, dim: ind.actual.satisfaccionDim, comentarios: enc.filter((e) => e.comentario).map((e) => ({ fecha: e.fecha, texto: e.comentario, por: e.respondida_por || '', puntaje: e.puntaje_general })), bajas: encTodas.filter((e) => e.puntaje_general <= 2).map((e) => { const v = e.ot_id && encuestas.find((x) => x.es_verificacion && x.ot_id === e.ot_id && x.fecha >= e.fecha && x.puntaje_general >= 4 && x.fecha <= corte); return { fecha: e.fecha, puntaje: e.puntaje_general, nc: e.no_conformidad_id || null, verificada: v ? v.fecha : null }; }) };

    // Próximas visitas: tareas con vencimiento en los 45 días siguientes al corte.
    const lim = sumarDias(corte, 45); const aPorId = porId;
    const asigAct = {}; (fx.asignaciones || []).forEach((a) => { asigAct[a.id] = a.activo_id; });
    const prox = {};
    (fx.estados || []).forEach((e) => {
      if (!e.proxima_ejecucion_fecha || e.proxima_ejecucion_fecha <= corte || e.proxima_ejecucion_fecha > lim) return;
      const aid = asigAct[e.asignacion_id]; if (!aPorId[aid]) return;
      const t = (fx.tareas || []).find((x) => x.id === e.tarea_id);
      const k = e.proxima_ejecucion_fecha; (prox[k] = prox[k] || { fecha: k, equipos: new Set(), mayor: false, trimestral: false });
      prox[k].equipos.add(aPorId[aid].codigo);
      if (t && t.frecuencia_dias >= 180) prox[k].mayor = true; else if (t && t.frecuencia_dias >= 90) prox[k].trimestral = true;
    });
    const proximas = Object.keys(prox).sort().map((k) => ({ fecha: k, equipos: prox[k].equipos.size, tipo: prox[k].mayor ? 'Visita mayor' : prox[k].trimestral ? 'Visita menor con tareas trimestrales' : 'Visita menor' }));

    // Evolución de los últimos 6 meses (solo los meses en que había equipos a cargo).
    const tendencia = [];
    for (let k = 5; k >= 0; k--) {
      const ym = sumarMeses(periodo, -k); const rr = rangoMes(ym);
      const i = calcularIndicadores({ activos, ots, encuestas, solicitudes: fx.solicitudes, hoy, desde: rr.desde, hasta: rr.hasta });
      if (i.equipos > 0) tendencia.push({ periodo: ym, enCurso: rr.hasta > hoy, equipos: i.equipos, cumplimiento: i.cumplimiento, fallas: i.fallas, disponibilidad: i.disponibilidad, satisfaccion: i.satisfaccion, encuestas: i.encuestas });
    }
    // Equipos reincidentes: 2 o más fallas en los últimos 180 días (el clásico "mal actor" de confiabilidad).
    const raizMes = raizDe(activos); const desde180 = sumarDias(corte, -180); const porEq = {};
    ots.filter((o) => esCorrectiva(o) && !noEjecutada(o) && o.fecha_apertura >= desde180 && o.fecha_apertura <= corte).forEach((o) => { const e = raizMes[o.activo_id]; (porEq[e] = porEq[e] || []).push(o); });
    const reincidentes = Object.keys(porEq).filter((e) => porEq[e].length >= 2).map((e) => ({ codigo: porId[e].codigo, equipo: porId[e].nombre, fallas: porEq[e].length, ultima: porEq[e].map((o) => o.fecha_apertura).sort().pop(), ots: porEq[e].map(otNumero) }));
    // Resumen ejecutivo: lo primero que lee el cliente, armado solo con los números del informe.
    const ia = ind.actual; const abiertasCorr = desvios.filter((x) => x.origen === 'OT correctiva abierta').length;
    const resumen = [];
    resumen.push(ia.preventivasProgramadas ? `Se ejecutaron ${ia.preventivasATiempo} de ${ia.preventivasProgramadas} visitas preventivas programadas sobre ${ia.equipos} equipos (${ia.cumplimiento}% a tiempo).` : `No había visitas preventivas programadas en el período sobre los ${ia.equipos} equipos a cargo.`);
    resumen.push(ia.fallas ? `Hubo ${ia.fallas} falla(s) entre visitas preventivas${abiertasCorr ? ' y ' + abiertasCorr + ' sigue(n) abierta(s)' : ', todas resueltas'}.` : 'No hubo fallas entre visitas preventivas.');
    if (desvios.length) resumen.push(`${desvios.length} desvío(s) en seguimiento (sección 2).`);
    if (reincidentes.length) resumen.push(`Atención: ${reincidentes.length} equipo(s) con fallas repetidas en los últimos 6 meses (sección 3).`);
    resumen.push(sat.n ? `Satisfacción del cliente: ${numFmt(sat.general, 1)} / 5 sobre ${sat.n} respuesta(s).` : 'Todavía no hay respuestas de la encuesta de satisfacción del período.');
    if (proximas.length) resumen.push(`Próxima visita programada: ${fecha(proximas[0].fecha)} (${proximas[0].tipo.toLowerCase()}).`);

    return {
      resumen, tendencia, reincidentes,
      tipo: 'MENSUAL', periodo, cliente: clienteDatos(fx.cliente), emitido: hoy, corte, enCurso: r.hasta > hoy,
      flota: { equipos: ind.actual.equipos, partes: activos.filter((a) => a.activo_padre_id).length, sinPlan: activos.filter(esEquipo).filter((a) => !(fx.asignaciones || []).some((x) => x.activo_id === a.id)).length },
      indicadores: ind, metas: METAS,
      visitas, trabajos, desvios, reparaciones, satisfaccion: sat, proximas,
    };
  }

  function datosTecnico(ot, activo, extras, campos, cliente, hoy) {
    extras = extras || {}; campos = campos || {};
    const f = extras.codigoFalla || null;
    return {
      tipo: 'TECNICO', cliente: clienteDatos(cliente), emitido: hoy || hoyISO(),
      ot: { numero: otNumero(ot), id: ot.id, tipo: tipoOT(ot), apertura: ot.fecha_apertura, cierre: ot.fecha_cierre || null, estado: ot.estado, tecnico: ot.tecnico_asignado || '', descripcion: ot.descripcion || '' },
      activo: activoFila(activo, extras.categorias),
      falla: f ? { problema: f.problema, causa: f.causa || '', accion: f.accion || '' } : null,
      campos: {
        motivo: campos.motivo != null ? campos.motivo : (ot.descripcion || ''),
        diagnostico: campos.diagnostico || '', causa: campos.causa || (f ? f.causa || '' : ''), trabajos: campos.trabajos || '',
        recomendaciones: campos.recomendaciones || '', prioridad: campos.prioridad || '', estado_equipo: campos.estado_equipo || '',
      },
      repuestos: (extras.repuestos || []).map((r) => ({ nombre: r.nombre, cantidad: r.cantidad })),
      eventos: (extras.eventos || []).map((e) => ({ tipo: e.tipo, nota: e.nota || '', cuando: e.ocurrido_en_dispositivo })),
      fotos: (extras.fotos || []).map((x) => ({ path: x.storage_path, nombre: x.nombre_archivo, etiqueta: x.etiqueta || '' })),
      firmas: (extras.firmas || []).map((x) => ({ rol: x.rol_firma, nombre: x.nombre, dni: x.dni || '', firmado_en: x.firmado_en, hash: x.hash_contenido, path: x.imagen_path })),
      historial: extras.historial || null,
    };
  }

  function datosAnexo(fx, periodo, extras, opts) {
    opts = opts || {}; extras = extras || {};
    const hoy = opts.hoy || hoyISO(); const r = rangoMes(periodo);
    const porId = {}; fx.activos.forEach((a) => { porId[a.id] = a; });
    const ots = (fx.ots || []).filter((o) => porId[o.activo_id] && ((o.fecha_apertura >= r.desde && o.fecha_apertura <= r.hasta) || (o.fecha_cierre && o.fecha_cierre >= r.desde && o.fecha_cierre <= r.hasta)))
      .sort((a, b) => String(a.fecha_apertura).localeCompare(String(b.fecha_apertura)) || String(porId[a.activo_id].codigo).localeCompare(String(porId[b.activo_id].codigo)));
    const por = (arr, k) => { const m = {}; (arr || []).forEach((x) => { (m[x[k]] = m[x[k]] || []).push(x); }); return m; };
    const ev = por(extras.eventos, 'ot_id'), fo = por(extras.fotos, 'ot_id'), fi = por(extras.firmas, 'ot_id'), re = por(extras.repuestos, 'ot_id'), rs = por(extras.resultados, 'ot_id');
    const tareaPorId = {}; (fx.tareas || []).forEach((t) => { tareaPorId[t.id] = t; });
    const planIds = []; (fx.asignaciones || []).forEach((a) => { if (porId[a.activo_id] && planIds.indexOf(a.plan_id) < 0) planIds.push(a.plan_id); });
    return {
      tipo: 'ANEXO', periodo, cliente: clienteDatos(fx.cliente), emitido: hoy,
      ots: ots.map((o) => ({
        numero: otNumero(o), id: o.id, tipo: tipoOT(o), apertura: o.fecha_apertura, cierre: o.fecha_cierre || null, estado: o.estado, tecnico: o.tecnico_asignado || '', certificado_por: o.certificado_por || '',
        codigo: porId[o.activo_id].codigo, equipo: porId[o.activo_id].nombre, ubicacion: porId[o.activo_id].ubicacion || '', descripcion: o.descripcion || '',
        eventos: (ev[o.id] || []).map((e) => ({ tipo: e.tipo, nota: e.nota || '', cuando: e.ocurrido_en_dispositivo })),
        fotos: (fo[o.id] || []).map((x) => ({ path: x.storage_path, nombre: x.nombre_archivo, etiqueta: x.etiqueta || '' })),
        firmas: (fi[o.id] || []).map((x) => ({ rol: x.rol_firma, nombre: x.nombre, dni: x.dni || '', firmado_en: x.firmado_en, hash: x.hash_contenido, path: x.imagen_path })),
        repuestos: (re[o.id] || []).map((x) => ({ nombre: x.nombre, cantidad: x.cantidad })),
        motivo_cierre: o.motivo_cierre || '', decidido_por: o.decidido_por || '',
        resultados: (rs[o.id] || []).map((x) => { const t = tareaPorId[x.tarea_id] || {}; return { tarea: ((t.accion || '') + ' ' + (t.contenido || '')).trim(), completada: !!x.completada, valor: x.valor_medido, unidad: x.unidad || t.unidad || '', min: t.valor_min != null ? t.valor_min : null, max: t.valor_max != null ? t.valor_max : null, fuera: !!x.fuera_de_rango, correctiva: x.ot_correctiva_id || null }; }),
      })),
      tareasPlanes: tareasPorPlan(fx.planes, fx.tareas, planIds).map((x) => ({ plan: { id: x.plan.id, nombre: x.plan.nombre, fuente: x.plan.fuente || '' }, tareas: x.tareas.map((t) => ({ frecuencia: t.frecuencia_dias, sistema: t.sistema, accion: t.accion, contenido: t.contenido + rangoTxt(t) })) })),
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Documentos (HTML imprimible)
  // ═══════════════════════════════════════════════════════════════════════
  const EVENTO_TXT = { llegada: 'Llegada al sitio', inicio: 'Inicio de tareas', pausa: 'Pausa', hallazgo: 'Hallazgo', repuesto_necesario: 'Repuesto necesario', repuesto_conseguido: 'Repuesto conseguido', fin_funcionando: 'Finalizado — equipo funcionando', fin_observacion: 'Finalizado — en observación', requiere_traslado: 'Requiere traslado', requiere_recambio: 'Requiere recambio', requiere_otro: 'Requiere otra intervención', nota: 'Nota' };
  const ROL_FIRMA_TXT = { ejecuto: 'Ejecutó', libero: 'Liberó', conforme: 'Conformidad del cliente', contratista: 'Contratista' };

  const CSS = `
    @page { size: A4; margin: 0; }
    * { box-sizing:border-box; font-family:inherit; }
    html { font-family:'Avenir Next LT Pro','Avenir Next','Avenir','Segoe UI',Arial,sans-serif; font-weight:300; }
    html, body { margin:0; padding:0; }
    body { color:#111; font-size:8.8pt; line-height:1.38; background:#e9e8e4; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    b, strong, h1, h2, h3, th { font-weight:700; }
    .toolbar { position:sticky; top:0; background:#1a1916; color:#fff; padding:12px 20px; display:flex; justify-content:flex-end; gap:10px; z-index:30; }
    .toolbar button { background:#fff; color:#1a1916; border:none; padding:9px 16px; border-radius:6px; font-weight:700; font-size:13px; cursor:pointer; }
    .papel { width:210mm; min-height:297mm; margin:16px auto; background:#fff; box-shadow:0 1px 8px rgba(0,0,0,.2); display:flex; flex-direction:column; position:relative; }
    .papel > table.hoja { flex:1 0 auto; }
    .enc { display:flex; justify-content:space-between; align-items:center; height:26mm; padding:6mm 14mm 0; background:#fff; }
    .enc .lgs { width:55.6mm; height:auto; display:block; margin-left:-2.5mm; }
    .enc .lge { width:53mm; height:auto; display:block; }
    .run { height:7mm; padding:0 14mm; display:flex; justify-content:space-between; align-items:center; font-size:6.6pt; color:#555; letter-spacing:.04em; border-bottom:.3mm solid #bdbdbd; margin:0 14mm; padding:0; background:#fff; }
    .pie { flex:0 0 auto; margin-top:auto; line-height:0; }
    .pie img { display:block; width:210mm; height:auto; }
    .sp-enc, .sp-pie { display:none; }
    .cuerpo { padding:3mm 14mm 6mm; }
    .borrador { position:absolute; top:120mm; left:0; right:0; text-align:center; font-size:64pt; font-weight:700; color:rgba(200,0,0,.10); transform:rotate(-24deg); pointer-events:none; letter-spacing:.1em; }
    h1.doc { font-size:15pt; margin:2mm 0 1mm; letter-spacing:.02em; }
    .sub { color:#444; margin:0 0 4mm; font-size:9pt; }
    h2.sec { font-size:9.6pt; margin:4.6mm 0 1.8mm; padding:1.2mm 2mm; background:#E7E6E6; border-left:1.2mm solid #A6A6A6; break-after:avoid; page-break-after:avoid; }
    h3 { font-size:8.8pt; margin:3mm 0 1.5mm; }
    p { margin:0 0 2mm; }
    .nota { font-size:7pt; color:#555; line-height:1.35; }
    .datos { display:grid; grid-template-columns:30mm 1fr 30mm 1fr; gap:.9mm 3mm; margin:2mm 0 3mm; font-size:8.4pt; }
    .datos .k { color:#555; }
    table.t { width:100%; border-collapse:collapse; table-layout:fixed; margin:1mm 0 3mm; }
    table.t thead { display:table-header-group; }
    table.t tr { break-inside:avoid; page-break-inside:avoid; }
    table.t th { background:#A6A6A6; color:#000; font-size:6.8pt; padding:3px 3px; text-align:left; border-bottom:.3mm solid #000; }
    table.t td { font-size:7.2pt; line-height:1.28; padding:2.6px 3px; vertical-align:top; border-bottom:.2mm solid #cfcfcf; word-wrap:break-word; overflow-wrap:anywhere; }
    table.t td.c, table.t th.c { text-align:center; }
    table.t td.n { white-space:nowrap; }
    table.t tr.alt td { background:#f6f6f6; }
    .kpis { display:grid; grid-template-columns:repeat(3, 1fr); gap:2.5mm; margin:2mm 0 3mm; }
    .kpi { border:.3mm solid #bdbdbd; border-radius:1.2mm; padding:2.4mm 3mm; break-inside:avoid; page-break-inside:avoid; position:relative; }
    .kpi .l { font-size:6.6pt; text-transform:uppercase; letter-spacing:.05em; color:#444; }
    .kpi .v { font-size:17pt; font-weight:700; line-height:1.1; margin:.6mm 0; }
    .kpi .v small { font-size:8pt; font-weight:400; color:#555; }
    .kpi .d { font-size:6.8pt; color:#444; }
    .kpi .sem { position:absolute; top:2.6mm; right:2.6mm; width:3.2mm; height:3.2mm; border-radius:50%; background:#bdbdbd; }
    .kpi .sem.ok { background:#2a9e5a; } .kpi .sem.w { background:#e0a21a; } .kpi .sem.d { background:#c42a3a; }
    .estado-ok { color:#1f7a45; font-weight:700; } .estado-w { color:#9a6a00; font-weight:700; } .estado-d { color:#b3202f; font-weight:700; }
    .cajas { display:grid; grid-template-columns:repeat(4, 1fr); gap:2.5mm; margin:2mm 0 3mm; }
    .caja { background:#E7E6E6; padding:2.4mm 3mm; text-align:center; break-inside:avoid; }
    .caja .v { font-size:15pt; font-weight:700; line-height:1.1; } .caja .l { font-size:6.8pt; color:#444; text-transform:uppercase; letter-spacing:.04em; }
    table.t.mx td.m, table.t.mx td.t_, table.t.mx td.v, table.t.mx td.z { text-align:center; padding:2px 0; font-size:6.6pt; font-weight:700; }
    table.t.mx tr td.m { background:#E7E6E6; } table.t.mx tr td.t_ { background:#B7B7B7; } table.t.mx tr td.v { background:#4a4a4a; color:#fff; }
    table.t.mx tr td.z { background:transparent; color:#bbb; font-weight:400; }
    .leyenda { font-size:7pt; margin:1mm 0 3mm; display:flex; gap:5mm; flex-wrap:wrap; align-items:center; }
    .leyenda span.cuad { display:inline-block; width:4mm; height:3.2mm; vertical-align:middle; margin-right:1.2mm; }
    .fotos { display:grid; grid-template-columns:repeat(3, 1fr); gap:2mm; margin:1.5mm 0 3mm; }
    .fotos figure { margin:0; break-inside:avoid; } .fotos img { width:100%; height:42mm; object-fit:cover; display:block; border:.2mm solid #bbb; } .fotos figcaption { font-size:6.4pt; color:#555; }
    .firmas { display:grid; grid-template-columns:repeat(3, 1fr); gap:4mm; margin-top:5mm; break-inside:avoid; page-break-inside:avoid; }
    .firma-bx { border-top:.3mm solid #000; padding-top:1.2mm; font-size:7.2pt; break-inside:avoid; min-height:22mm; }
    .firma-bx img { max-height:15mm; max-width:100%; display:block; margin-bottom:1mm; }
    .bloque { break-inside:avoid; page-break-inside:avoid; border:.2mm solid #cfcfcf; padding:2mm 3mm; margin:2mm 0; }
    .vacio { color:#555; font-style:italic; margin:1mm 0 3mm; }
    .resumen { background:#f3f3f3; border-left:1.2mm solid #4a4a4a; padding:2.4mm 3.6mm; margin:2mm 0 3mm; break-inside:avoid; page-break-inside:avoid; }
    .resumen p { margin:0 0 1mm; font-size:8.6pt; }
    @media print {
      body { background:#fff; }
      .toolbar { display:none !important; }
      .papel { width:auto; min-height:0; margin:0; box-shadow:none; display:block; }
      .enc { position:fixed; top:0; left:0; right:0; z-index:5; }
      .run { position:fixed; top:32mm; left:14mm; right:14mm; z-index:5; margin:0; }
      .pie { position:fixed; bottom:0; left:0; right:0; z-index:5; }
      table.hoja { width:100%; border-collapse:collapse; }
      table.hoja > thead > tr > td, table.hoja > tfoot > tr > td, table.hoja > tbody > tr > td { padding:0; }
      .sp-enc { display:block; height:42mm; } .sp-pie { display:block; height:23mm; }
      .cuerpo { padding-top:0; }
      .borrador { position:fixed; top:110mm; }
    }`;

  // Marco común: logos, línea de identificación del documento repetida en cada
  // hoja, pie de contacto, y el botón de imprimir (que no sale impreso).
  function marco(o) {
    const m = o.marcas || {};
    const borrador = !o.numero;
    return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>${esc(o.nombreArchivo || o.titulo)}</title><style>${CSS}</style></head><body>
  <div class="toolbar"><button onclick="window.print()">🖨️ Imprimir / Guardar como PDF</button><button onclick="window.close()" style="background:transparent;color:#fff;border:1px solid #555;">Cerrar</button></div>
  <div class="papel">
    ${borrador ? '<div class="borrador">BORRADOR</div>' : ''}
    <div class="enc">${m.logoGS ? `<img class="lgs" src="${m.logoGS}" alt="GS Group">` : '<b>GS GROUP</b>'}${m.logoGE ? `<img class="lge" src="${m.logoGE}" alt="Grupo Emdegys">` : ''}</div>
    <div class="run"><span><b>${esc(o.numero || 'BORRADOR — sin numerar')}</b> · ${esc(o.titulo)}</span><span>${esc(o.cliente)}${o.periodo ? ' · ' + esc(o.periodo) : ''}</span></div>
    <table class="hoja" style="width:100%;border-collapse:collapse">
      <thead><tr><td><div class="sp-enc"></div></td></tr></thead>
      <tfoot><tr><td><div class="sp-pie"></div></td></tr></tfoot>
      <tbody><tr><td><div class="cuerpo">${o.cuerpo}</div></td></tr></tbody>
    </table>
    ${m.pie ? `<div class="pie"><img src="${m.pie}" alt="GS Group - contacto"></div>` : ''}
  </div></body></html>`;
  }

  function bloqueCliente(c, extra) {
    return `<div class="datos">
      <div class="k">Cliente</div><div><b>${esc(c.razon_social || c.nombre)}</b></div>
      <div class="k">CUIT</div><div>${esc(c.cuit || '—')}</div>
      <div class="k">Domicilio</div><div>${esc(c.direccion || '—')}</div>
      <div class="k">Contacto</div><div>${esc(c.contacto || '—')}</div>
      ${extra || ''}
    </div>`;
  }

  function tabla(cols, filas, opts) {
    opts = opts || {};
    const ancho = cols.map((c) => `<col style="width:${c.w}%">`).join('');
    const th = cols.map((c) => `<th class="${c.c ? 'c' : ''}">${esc(c.t)}</th>`).join('');
    const tr = filas.map((f, i) => `<tr class="${i % 2 ? 'alt' : ''}">${cols.map((c, j) => `<td class="${c.c ? 'c' : ''} ${c.n ? 'n' : ''}">${c.raw ? f[j] : esc(f[j])}</td>`).join('')}</tr>`).join('');
    return `<table class="t ${opts.cls || ''}"><colgroup>${ancho}</colgroup><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>`;
  }

  // ── Informe Inicial ──
  function htmlInicial(d, marcas, numero) {
    const c = d.cliente;
    const plan = d.plan;
    const meses = plan.length ? plan[0].celdas.map((x) => x.ym) : [];
    const sinPlan = plan.filter((p) => p.sinPlan);

    const resumenCaja = `<div class="cajas">
      <div class="caja"><div class="v">${d.resumen.equipos}</div><div class="l">Equipos relevados${d.resumen.partes ? ' (+ ' + d.resumen.partes + ' partes)' : ''}</div></div>
      <div class="caja"><div class="v">${d.resumen.categorias.length}</div><div class="l">Tipos de equipo</div></div>
      <div class="caja"><div class="v">${d.resumen.hallazgos}</div><div class="l">Hallazgos registrados</div></div>
      <div class="caja"><div class="v">${d.resumen.equipos - d.resumen.sinPlan}/${d.resumen.equipos}</div><div class="l">Con plan de mantenimiento</div></div>
    </div>`;
    const lista = (arr) => arr.map((x) => `${esc(x.nombre)}: <b>${x.cantidad}</b>`).join(' &nbsp;·&nbsp; ');

    const catastro = tabla(
      [{ t: 'Código', w: 14 }, { t: 'Equipo', w: 16 }, { t: 'Ubicación', w: 11 }, { t: 'Marca / modelo', w: 13 }, { t: 'N° de serie', w: 12 }, { t: 'Características', w: 12 }, { t: 'Clasificación ISO 14224', w: 12 }, { t: 'Crit.', w: 5, c: 1 }, { t: 'Estado', w: 5, c: 1 }],
      d.activos.map((a) => [a.codigo, (a.es_parte ? '↳ ' : '') + a.nombre, a.ubicacion, [a.marca, a.modelo].filter(Boolean).join(' ') || '—', a.serie || '—', a.ficha || '—', a.categoria_iso || a.categoria, (a.criticidad || '—').slice(0, 5), a.estado === 'ACTIVO' ? 'Activo' : a.estado]),
    );

    const hallHtml = d.hallazgos.length ? tabla(
      [{ t: 'Equipo', w: 22 }, { t: 'Tipo', w: 13 }, { t: 'Hallazgo', w: 33 }, { t: 'Acción / referencia', w: 22 }, { t: 'Estado', w: 10, c: 1, raw: 1 }],
      d.hallazgos.map((h) => [h.codigo + ' — ' + h.equipo, h.tipo, h.detalle, h.accion, `<span class="${h.estado === 'Resuelto' ? 'estado-ok' : h.estado === 'En gestión' ? 'estado-w' : 'estado-d'}">${esc(h.estado)}</span>`]),
    ) : '<p class="vacio">No se registraron hallazgos en el relevamiento.</p>';

    const encMes = '<tr><th style="width:15%">Código</th><th style="width:14%">Equipo</th>' + meses.map((m) => `<th class="c" style="font-size:6pt">${esc(mesCorto(m))}</th>`).join('') + '<th class="c" style="width:8%">Última</th></tr>';
    const filasMx = plan.map((p, i) => `<tr class="${i % 2 ? 'alt' : ''}"><td style="font-size:6.2pt">${esc(p.codigo)}</td><td style="font-size:6.2pt">${esc(p.equipo)}</td>` +
      (p.sinPlan ? `<td colspan="${meses.length}" class="z">Sin plan asignado</td>` : p.celdas.map((x) => `<td class="${x.tipo === 'V' ? 'v' : x.tipo === 'T' ? 't_' : x.tipo === 'M' ? 'm' : 'z'}">${x.tipo === '-' ? '·' : x.tipo}</td>`).join('')) +
      `<td class="c" style="font-size:6.6pt">${p.ultima ? esc(fecha(p.ultima)) : '—'}</td></tr>`).join('');
    const matriz = `<table class="t mx"><thead>${encMes}</thead><tbody>${filasMx}</tbody></table>
      <div class="leyenda"><span><span class="cuad" style="background:#E7E6E6"></span><b>M</b> Visita menor (rutina mensual)</span><span><span class="cuad" style="background:#B7B7B7"></span><b>T</b> Visita menor + tareas trimestrales</span><span><span class="cuad" style="background:#4a4a4a"></span><b>V</b> Visita mayor (limpieza profunda y control de carga)</span></div>`;

    const tareas = d.tareasPlanes.map((tp) => {
      const grupos = {}; tp.tareas.forEach((t) => { (grupos[t.frecuencia] = grupos[t.frecuencia] || []).push(t); });
      const equipos = plan.filter((p) => p.planes.indexOf(tp.plan.id) >= 0).length;
      const filas = []; Object.keys(grupos).map(Number).sort((a, b) => a - b).forEach((fr) => grupos[fr].forEach((t) => filas.push([etiquetaFrecuencia(fr), t.sistema, t.accion + (t.especialista ? ' (especialista)' : ''), t.contenido])));
      return `<h3>${esc(tp.plan.nombre)} <span style="font-weight:300">— aplica a ${equipos} equipo${equipos === 1 ? '' : 's'}</span></h3>` +
        tabla([{ t: 'Frecuencia', w: 12 }, { t: 'Sistema', w: 15 }, { t: 'Acción', w: 13 }, { t: 'Tarea', w: 60 }], filas) +
        (tp.plan.fuente ? `<p class="nota">Fuente técnica: ${esc(tp.plan.fuente)}</p>` : '');
    }).join('');

    const cuerpo = `
      <h1 class="doc">Informe Inicial de Relevamiento y Plan de Mantenimiento</h1>
      <p class="sub">Catastro de equipos y plan anual de servicio · Emitido el ${esc(fechaLarga(d.emitido))}</p>
      ${bloqueCliente(c, `<div class="k">Relevamiento</div><div>${esc(fecha(d.relevamiento))}</div><div class="k">Plan anual</div><div>${esc(mesLargo(d.desdeMes))} a ${esc(mesLargo(meses[meses.length - 1]))}</div>`)}
      <h2 class="sec">1. Resumen del relevamiento</h2>
      ${resumenCaja}
      <p><b>Por tipo de equipo:</b> ${lista(d.resumen.categorias)}</p>
      <p><b>Por ubicación:</b> ${lista(d.resumen.ubicaciones)}</p>
      <p><b>Por criticidad:</b> ${lista(d.resumen.criticidad)} &nbsp;·&nbsp; <b>Estado de limpieza encontrado:</b> ${lista(d.resumen.limpieza)}</p>
      ${d.resumen.sinPlan ? `<p class="estado-w">Atención: ${d.resumen.sinPlan} equipo(s) sin plan de mantenimiento asignado.</p>` : ''}
      <h2 class="sec">2. Catastro de equipos</h2>
      <p class="nota">Datos de placa y características relevados en sitio. Cada equipo lleva una etiqueta con código QR que abre su ficha y su historial de servicio. El código identifica cliente, tipo de instalación, familia y número correlativo.</p>
      ${catastro}
      ${d.tecnicos && d.tecnicos.length ? `<h3>Datos técnicos adicionales relevados</h3>${tabla([{ t: 'Equipo', w: 34 }, { t: 'Dato relevado', w: 66 }], d.tecnicos.map((x) => [x.codigo + ' — ' + x.equipo, x.detalle]))}` : ''}
      <h2 class="sec">3. Hallazgos del relevamiento</h2>
      ${hallHtml}
      <h2 class="sec">4. Plan anual de mantenimiento por equipo</h2>
      <p>El servicio se presta con una visita mensual. Las tareas de cada visita se organizan por frecuencia (mensual, trimestral, semestral) según el plan técnico de cada tipo de equipo. La matriz muestra, equipo por equipo, qué tipo de visita corresponde a cada mes; la columna "Última" indica la fecha de la última visita registrada.</p>
      ${matriz}
      <h2 class="sec">5. Tareas de cada plan</h2>
      ${tareas}
      <h2 class="sec">6. Cómo se informa el servicio</h2>
      <p>Cada mes se entrega un <b>Informe de Servicio</b> con los trabajos realizados (y el número de cada orden de trabajo), los desvíos detectados, las reparaciones o fallas entre visitas preventivas, la encuesta de satisfacción y los indicadores de gestión: cumplimiento del plan, tiempo medio entre fallas, tiempo medio de reparación, disponibilidad y atrasos. Cuando corresponde se adjunta un <b>Informe Técnico</b> del equipo intervenido y un <b>Anexo</b> con el detalle y la evidencia de cada orden.</p>`;
    return marco({ numero, titulo: 'Informe inicial', cliente: c.nombre || c.razon_social, cuerpo, marcas, nombreArchivo: (numero || 'BORRADOR') + ' - Informe inicial GS - ' + (c.nombre || '') });
  }

  // ── Informe Mensual de Servicio ──
  function semaforo(valor, meta, modo) {
    if (valor == null) return '';
    if (modo === 'min') return valor >= meta ? 'ok' : valor >= meta * 0.9 ? 'w' : 'd';
    if (modo === 'max') return valor <= meta ? 'ok' : valor <= meta + 2 ? 'w' : 'd';
    return '';
  }
  function variacion(act, ant, unidad, mejorSube, dec) {
    if (act == null || ant == null) return '';
    const dlt = redondear(act - ant, dec == null ? 1 : dec);
    if (dlt === 0) return 'Sin cambios vs. mes anterior';
    const mejor = mejorSube ? dlt > 0 : dlt < 0;
    return (dlt > 0 ? '▲ ' : '▼ ') + numFmt(Math.abs(dlt), dec == null ? 1 : dec) + unidad + ' vs. mes anterior' + (mejor ? '' : ' ⚠');
  }
  function duracion(horas) {
    if (horas == null) return '—';
    if (horas < 1) return 'menos de 1 h';
    if (horas < 48) return numFmt(horas, 0) + ' h';
    return numFmt(horas / 24, 1) + ' días';
  }

  function htmlMensual(d, marcas, numero) {
    const c = d.cliente, ia = d.indicadores.actual, ip = d.indicadores.anterior, ac = d.indicadores.acumulado, M = d.metas || METAS;
    const corteTxt = d.enCurso ? `Datos al ${fecha(d.corte)} (mes en curso)` : `Mes completo`;

    const kpi = (l, v, sub, sem, det) => `<div class="kpi"><div class="sem ${sem || ''}"></div><div class="l">${esc(l)}</div><div class="v">${v}${sub ? ` <small>${sub}</small>` : ''}</div><div class="d">${det || ''}</div></div>`;
    const kpis = `<div class="kpis">
      ${kpi('Cumplimiento del plan preventivo', ia.cumplimiento == null ? '—' : ia.cumplimiento + '<small>%</small>', '', semaforo(ia.cumplimiento, M.cumplimiento, 'min'), `${ia.preventivasATiempo} de ${ia.preventivasProgramadas} visitas a tiempo · meta ≥ ${M.cumplimiento}%<br>${variacion(ia.cumplimiento, ip && ip.cumplimiento, ' pts', true, 0)}`)}
      ${kpi('Tiempo medio entre fallas (MTBF)', ia.fallas ? numFmt(ia.mtbfDias, 0) + '<small> días</small>' : 'Sin fallas', '', ia.fallas ? '' : 'ok', ia.fallas ? `${ia.fallas} falla(s) en ${numFmt(ia.diasEquipo, 0)} días-equipo` : `${numFmt(ia.diasEquipo, 0)} días-equipo sin fallas en el mes`)}
      ${kpi('Tiempo medio de reparación (MTTR)', duracion(ia.mttrHoras), '', '', ia.reparadas ? `${ia.reparadas} reparación(es) cerrada(s)` : 'Sin reparaciones cerradas en el mes')}
      ${kpi('Disponibilidad estimada', ia.disponibilidad == null ? '—' : numFmt(ia.disponibilidad, 1) + '<small>%</small>', '', semaforo(ia.disponibilidad, M.disponibilidad, 'min'), `meta ≥ ${M.disponibilidad}%<br>${variacion(ia.disponibilidad, ip && ip.disponibilidad, ' pts', true, 1)}`)}
      ${kpi('Mantenimiento planificado', ia.planificado == null ? '—' : ia.planificado + '<small>%</small>', '', semaforo(ia.planificado, M.planificado, 'min'), `de las órdenes del mes son preventivas · meta ≥ ${M.planificado}%`)}
      ${kpi('Órdenes atrasadas (más de 7 días)', String(ia.backlog), '', semaforo(ia.backlog, M.backlog, 'max'), `${ia.abiertas} orden(es) abiertas al cierre · meta ${M.backlog}`)}
    </div>`;

    const rp = ia.respuestas;
    const respHtml = rp && rp.n ? `<p><b>Tiempo de respuesta:</b> ${rp.aTiempo} de ${rp.n} solicitud(es) u orden(es) correctivas atendidas dentro del plazo acordado (${rp.pct}%) · meta 100%.</p>` : '';
    const acum = ac ? `<p class="nota"><b>Acumulado desde ${esc(fecha(ac.desde))}:</b> ${ac.fallas} falla(s) en ${numFmt(ac.diasEquipo, 0)} días-equipo` +
      (ac.fallas ? ` → MTBF acumulado ${numFmt(ac.mtbfDias, 0)} días` : ' → sin fallas') + `; disponibilidad estimada ${ac.disponibilidad == null ? '—' : numFmt(ac.disponibilidad, 1) + '%'}.</p>` : '';

    const visitasHtml = d.visitas.length ? tabla(
      [{ t: 'Fecha', w: 11, n: 1 }, { t: 'Servicio realizado', w: 45 }, { t: 'Equipos', w: 10, c: 1 }, { t: 'Órdenes de trabajo', w: 24 }, { t: 'Estado', w: 10, c: 1 }],
      d.visitas.map((v) => [fecha(v.fecha), v.detalle || 'Mantenimiento preventivo según plan', String(v.equipos.length), rangoOT(v.ots) + (v.ots.length > 1 ? ' (' + v.ots.length + ' OT)' : ''), v.estado]),
    ) : '<p class="vacio">No hubo visitas preventivas en el período.</p>';

    const desviosHtml = d.desvios.length ? tabla(
      [{ t: 'Origen', w: 14 }, { t: 'Ref.', w: 12, n: 1 }, { t: 'Equipo', w: 20 }, { t: 'Detalle', w: 40 }, { t: 'Estado', w: 14, c: 1 }],
      d.desvios.map((x) => [x.origen, x.ref, x.codigo + ' — ' + x.equipo, x.detalle, x.estado + (x.dias != null && x.dias > 0 ? ' (' + x.dias + ' d)' : '')]),
    ) : '<p class="vacio">No se detectaron desvíos en el período.</p>';

    const repHtml = d.reparaciones.length ? tabla(
      [{ t: 'Fecha', w: 10, n: 1 }, { t: 'Orden', w: 11, n: 1 }, { t: 'Equipo', w: 19 }, { t: 'Falla / trabajo', w: 40 }, { t: 'Cierre', w: 10, c: 1 }, { t: 'Estado', w: 10, c: 1 }],
      d.reparaciones.map((x) => [fecha(x.fecha), x.ot, x.codigo + ' — ' + x.equipo, (x.falla ? x.falla + (x.causa ? ' (causa: ' + x.causa + ')' : '') + '. ' : '') + x.detalle, x.cierre ? fecha(x.cierre) : '—', x.estado]),
    ) : '<p class="vacio">No hubo fallas ni reparaciones adicionales entre visitas preventivas.</p>';

    const s = d.satisfaccion;
    const satHtml = s.n ? `<p><b>${numFmt(s.general, 1)} / 5</b> promedio general sobre ${s.n} respuesta(s) · meta ≥ ${numFmt(M.satisfaccion, 1)}.` +
      ` ${['puntualidad', 'calidad', 'comunicacion'].filter((k) => s.dim[k] != null).map((k) => `${k === 'comunicacion' ? 'Comunicación' : k.charAt(0).toUpperCase() + k.slice(1)}: <b>${numFmt(s.dim[k], 1)}</b>`).join(' · ')}</p>` +
      (s.bajas && s.bajas.length ? `<p class="estado-w">${s.bajas.length} respuesta(s) con puntaje bajo (2 o menos): ${s.bajas.map((b) => (b.nc ? 'se abrió la no conformidad ' + esc(b.nc) : 'sin no conformidad registrada') + (b.verificada ? ', resuelta y verificada por el cliente el ' + fecha(b.verificada) : '')).join('; ')}.</p>` : '') +
      (s.comentarios.length ? s.comentarios.map((x) => `<p class="nota">“${esc(x.texto)}”${x.por ? ' — ' + esc(x.por) : ''} (${esc(fecha(x.fecha))})</p>`).join('') : '')
      : '<p class="vacio">Sin respuestas de la encuesta de satisfacción en el período.</p>';

    const reincHtml = d.reincidentes && d.reincidentes.length ? `<h3>Equipos con fallas repetidas (últimos 6 meses)</h3>` + tabla(
      [{ t: 'Equipo', w: 38 }, { t: 'Fallas', w: 8, c: 1 }, { t: 'Última', w: 14, c: 1 }, { t: 'Órdenes', w: 40 }],
      d.reincidentes.map((x) => [x.codigo + ' — ' + x.equipo, String(x.fallas), fecha(x.ultima), x.ots.join(', ')])) + '<p class="nota">Se recomienda un análisis de causa raíz de estos equipos: dos o más fallas en seis meses indican un problema que el mantenimiento rutinario no está resolviendo.</p>' : '';
    const tendHtml = d.tendencia && d.tendencia.length >= 2 ? `<h3>Evolución de los últimos meses</h3>` + tabla(
      [{ t: 'Mes', w: 20 }, { t: 'Equipos', w: 10, c: 1 }, { t: 'Cumplimiento', w: 17, c: 1 }, { t: 'Fallas', w: 10, c: 1 }, { t: 'Disponibilidad', w: 18, c: 1 }, { t: 'Satisfacción', w: 25, c: 1 }],
      d.tendencia.map((x) => [mesLargo(x.periodo) + (x.enCurso ? ' (en curso)' : ''), String(x.equipos), x.cumplimiento == null ? '—' : x.cumplimiento + '%', String(x.fallas), x.disponibilidad == null ? '—' : numFmt(x.disponibilidad, 1) + '%', x.encuestas ? numFmt(x.satisfaccion, 1) + ' / 5 (' + x.encuestas + ')' : 'sin respuestas'])) : '';
    const proxHtml = d.proximas.length ? tabla(
      [{ t: 'Fecha programada', w: 20, n: 1 }, { t: 'Tipo de visita', w: 55 }, { t: 'Equipos', w: 25, c: 1 }],
      d.proximas.map((x) => [fecha(x.fecha), x.tipo, String(x.equipos)]),
    ) : '<p class="vacio">No hay visitas programadas en los próximos 45 días.</p>';

    const cuerpo = `
      <h1 class="doc">Informe Mensual de Servicio — ${esc(mesLargo(d.periodo))}</h1>
      <p class="sub">${esc(corteTxt)} · Emitido el ${esc(fechaLarga(d.emitido))}</p>
      ${bloqueCliente(c, `<div class="k">Equipos a cargo</div><div>${d.flota.equipos}${d.flota.partes ? ' (+ ' + d.flota.partes + ' partes)' : ''}</div><div class="k">Período</div><div>${esc(fecha(ia.desde))} al ${esc(fecha(ia.hasta))}</div>`)}
      ${d.resumen && d.resumen.length ? `<div class="resumen"><b>Resumen del mes</b>${d.resumen.map((l) => `<p>• ${esc(l)}</p>`).join('')}</div>` : ''}
      <h2 class="sec">1. Servicio realizado</h2>${visitasHtml}
      <h2 class="sec">2. Desvíos y hallazgos detectados</h2>${desviosHtml}
      <h2 class="sec">3. Fallas y reparaciones adicionales entre preventivos</h2>${repHtml}${reincHtml}
      <h2 class="sec">4. Encuesta de satisfacción</h2>${satHtml}
      <h2 class="sec">5. Indicadores de gestión del mantenimiento</h2>${kpis}${respHtml}${acum}${tendHtml}
      <p class="nota"><b>Definiciones.</b> Cumplimiento: visitas preventivas cerradas en su fecha sobre las programadas del mes. MTBF: días-equipo en servicio dividido la cantidad de fallas (correctivas) del período. MTTR: promedio entre apertura y cierre de las reparaciones cerradas en el mes. Disponibilidad estimada: 1 − días-equipo con una orden correctiva abierta / días-equipo en servicio (criterio conservador: GS no mide horas de marcha). Mantenimiento planificado: órdenes preventivas sobre el total de órdenes del mes. Orden atrasada: abierta hace más de 7 días.</p>
      <h2 class="sec">6. Próximas visitas programadas</h2>${proxHtml}
      <div class="firmas"><div class="firma-bx">Por GS Group<br><span class="nota">Nombre, firma y fecha</span></div><div class="firma-bx">Conformidad del cliente<br><span class="nota">Nombre, firma y fecha</span></div></div>`;
    return marco({ numero, titulo: 'Informe mensual de servicio', cliente: c.nombre || c.razon_social, periodo: d.periodo, cuerpo, marcas, nombreArchivo: (numero || 'BORRADOR') + ' - Informe mensual GS - ' + (c.nombre || '') + ' - ' + d.periodo });
  }

  // ── Informe Técnico ──
  function htmlTecnico(d, marcas, numero, urls) {
    urls = urls || {};
    const a = d.activo, o = d.ot, k = d.campos, c = d.cliente;
    const prio = { inmediata: 'Inmediata', programar: 'Programar', observar: 'Observar' };
    const equipoEstado = { operativo: 'Operativo', observaciones: 'Operativo con observaciones', fuera: 'Fuera de servicio' };
    const sec = (t, txt, vacio) => `<h2 class="sec">${t}</h2>` + (txt && String(txt).trim() ? String(txt).split(/\r?\n/).filter((l) => l.trim()).map((l) => `<p>${esc(l)}</p>`).join('') : `<p class="vacio">${vacio || 'Sin datos cargados.'}</p>`);
    const fotos = d.fotos.length ? `<div class="fotos">${d.fotos.map((f) => `<figure>${urls[f.path] ? `<img src="${urls[f.path]}" alt="${esc(f.nombre)}">` : '<div style="height:42mm;background:#eee"></div>'}<figcaption>${esc(f.etiqueta ? f.etiqueta.charAt(0).toUpperCase() + f.etiqueta.slice(1) + ' — ' : '')}${esc(f.nombre)}</figcaption></figure>`).join('')}</div>` : '<p class="vacio">Sin registro fotográfico adjunto.</p>';
    const eventos = d.eventos.length ? tabla([{ t: 'Cuándo', w: 22, n: 1 }, { t: 'Evento', w: 30 }, { t: 'Nota', w: 48 }], d.eventos.map((e) => [e.cuando ? new Date(e.cuando).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '—', EVENTO_TXT[e.tipo] || e.tipo, e.nota])) : '';
    const rep = d.repuestos.length ? tabla([{ t: 'Repuesto / material', w: 80 }, { t: 'Cantidad', w: 20, c: 1 }], d.repuestos.map((r) => [r.nombre, String(r.cantidad)])) : '<p class="vacio">Sin repuestos ni materiales registrados.</p>';
    const hist = d.historial ? `<p class="nota">Historial del equipo: ${d.historial.correctivas} intervención(es) correctiva(s) registradas${d.historial.ultimaPreventiva ? ' · última visita preventiva el ' + esc(fecha(d.historial.ultimaPreventiva)) : ''}${d.historial.mtbfDias != null ? ' · MTBF ' + numFmt(d.historial.mtbfDias, 0) + ' días' : ''}.</p>` : '';
    const firmas = d.firmas.length ? `<div class="firmas">${d.firmas.map((f) => `<div class="firma-bx">${urls[f.path] ? `<img src="${urls[f.path]}" alt="Firma">` : ''}<b>${esc(f.nombre)}</b>${f.dni ? ' · DNI ' + esc(f.dni) : ''}<br>${esc(ROL_FIRMA_TXT[f.rol] || f.rol)} · ${esc(f.firmado_en ? new Date(f.firmado_en).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '')}<br><span class="nota">Firma electrónica (Ley 25.506) · huella ${esc(String(f.hash || '').slice(0, 12))}</span></div>`).join('')}</div>` : `<div class="firmas"><div class="firma-bx">Técnico responsable<br><span class="nota">Nombre, firma y fecha</span></div><div class="firma-bx">Conformidad del cliente<br><span class="nota">Nombre, firma y fecha</span></div></div>`;
    const cuerpo = `
      <h1 class="doc">Informe Técnico</h1>
      <p class="sub">${esc(o.numero)} · ${esc(o.tipo)} · Emitido el ${esc(fechaLarga(d.emitido))}</p>
      ${bloqueCliente(c)}
      <h2 class="sec">1. Equipo intervenido</h2>
      <div class="datos">
        <div class="k">Código</div><div><b>${esc(a.codigo)}</b></div><div class="k">Equipo</div><div>${esc(a.nombre)}</div>
        <div class="k">Marca / modelo</div><div>${esc([a.marca, a.modelo].filter(Boolean).join(' ') || '—')}</div><div class="k">N° de serie</div><div>${esc(a.serie || '—')}</div>
        <div class="k">Ubicación</div><div>${esc(a.ubicacion || '—')}</div><div class="k">Características</div><div>${esc(a.ficha || '—')}</div>
        <div class="k">Orden de trabajo</div><div><b>${esc(o.numero)}</b> (${esc(o.tipo)})</div><div class="k">Apertura / cierre</div><div>${esc(fecha(o.apertura))} / ${esc(o.cierre ? fecha(o.cierre) : 'abierta')}</div>
        <div class="k">Técnico</div><div>${esc(o.tecnico || '—')}</div><div class="k">Estado del equipo</div><div><b>${esc(equipoEstado[k.estado_equipo] || '—')}</b></div>
      </div>${hist}
      ${sec('2. Motivo de la intervención', k.motivo)}
      ${sec('3. Diagnóstico', k.diagnostico, 'Pendiente de completar.')}
      ${d.falla ? `<p><b>Clasificación de la falla:</b> ${esc(d.falla.problema)}${d.falla.causa ? ' — causa probable: ' + esc(d.falla.causa) : ''}${d.falla.accion ? ' — acción tipo: ' + esc(d.falla.accion) : ''}</p>` : ''}
      ${sec('4. Causa raíz', k.causa, 'Sin determinar.')}
      ${sec('5. Trabajos realizados', k.trabajos, 'Pendiente de completar.')}
      <h2 class="sec">6. Repuestos y materiales</h2>${rep}
      <h2 class="sec">7. Recomendaciones</h2>${k.prioridad ? `<p><b>Prioridad sugerida:</b> ${esc(prio[k.prioridad] || k.prioridad)}</p>` : ''}${k.recomendaciones && k.recomendaciones.trim() ? k.recomendaciones.split(/\r?\n/).filter((l) => l.trim()).map((l) => `<p>${esc(l)}</p>`).join('') : '<p class="vacio">Sin recomendaciones adicionales.</p>'}
      ${eventos ? `<h2 class="sec">8. Cronología de la intervención</h2>${eventos}` : ''}
      <h2 class="sec">${eventos ? '9' : '8'}. Registro fotográfico</h2>${fotos}
      ${firmas}`;
    return marco({ numero, titulo: 'Informe técnico', cliente: c.nombre || c.razon_social, periodo: o.numero, cuerpo, marcas, nombreArchivo: (numero || 'BORRADOR') + ' - Informe tecnico GS - ' + (c.nombre || '') + ' - ' + a.codigo });
  }

  // ── Anexo ──
  function htmlAnexo(d, marcas, numero, urls) {
    urls = urls || {};
    const c = d.cliente;
    // El detalle por orden solo se imprime cuando hay algo que agregar al registro (evidencia, repuestos,
    // firmas) o no es una visita preventiva de rutina: 19 bloques idénticos no informan nada.
    const conDetalle = d.ots.filter((o) => o.tipo !== 'Preventivo' || o.estado === 'CANCELADA' || (o.resultados && o.resultados.length) || o.eventos.length || o.fotos.length || o.firmas.length || o.repuestos.length || o.certificado_por);
    const sinDetalle = d.ots.length - conDetalle.length;
    const bloques = d.ots.length ? (conDetalle.map((o) => {
      const ev = o.eventos.length ? tabla([{ t: 'Cuándo', w: 22, n: 1 }, { t: 'Evento', w: 30 }, { t: 'Nota', w: 48 }], o.eventos.map((e) => [e.cuando ? new Date(e.cuando).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '—', EVENTO_TXT[e.tipo] || e.tipo, e.nota])) : '';
      const fo = o.fotos.length ? `<div class="fotos">${o.fotos.map((f) => `<figure>${urls[f.path] ? `<img src="${urls[f.path]}" alt="${esc(f.nombre)}">` : '<div style="height:42mm;background:#eee"></div>'}<figcaption>${esc(f.etiqueta ? f.etiqueta + ' — ' : '')}${esc(f.nombre)}</figcaption></figure>`).join('')}</div>` : '';
      const rs = o.resultados && o.resultados.length ? tabla([{ t: 'Tarea del plan', w: 46 }, { t: 'Resultado', w: 14, c: 1 }, { t: 'Valor medido', w: 20, c: 1 }, { t: 'Rango', w: 20, c: 1 }],
        o.resultados.map((x) => [x.tarea, x.completada ? 'Realizada' : 'No realizada', x.valor != null && x.valor !== '' ? x.valor + (x.unidad ? ' ' + x.unidad : '') + (x.fuera ? '  ⚠ fuera de rango' : '') : '—', x.min != null || x.max != null ? (x.min != null ? x.min : '…') + ' a ' + (x.max != null ? x.max : '…') : '—'])) : '';
      const sinEj = o.estado === 'CANCELADA' ? `<p class="estado-w">Cerrada sin ejecutar${o.decidido_por ? ' por ' + esc(o.decidido_por) : ''}: ${esc(o.motivo_cierre || 'sin motivo registrado')}</p>` : '';
      const fi = o.firmas.length ? o.firmas.map((f) => `<p class="nota">${esc(ROL_FIRMA_TXT[f.rol] || f.rol)}: <b>${esc(f.nombre)}</b>${f.dni ? ' (DNI ' + esc(f.dni) + ')' : ''} · ${esc(f.firmado_en ? new Date(f.firmado_en).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '')} · huella ${esc(String(f.hash || '').slice(0, 12))}</p>`).join('') : (o.certificado_por ? `<p class="nota">Cierre certificado por: <b>${esc(o.certificado_por)}</b></p>` : '');
      return `<div class="bloque">
        <div class="datos" style="margin:0 0 1.5mm"><div class="k">${esc(o.numero)}</div><div><b>${esc(o.codigo)} — ${esc(o.equipo)}</b></div><div class="k">Tipo / estado</div><div>${esc(o.tipo)} · ${esc(o.estado === 'CERRADA' ? 'Cerrada' : o.estado === 'EN_CURSO' ? 'En curso' : o.estado === 'CANCELADA' ? 'Sin ejecutar' : 'Abierta')}</div>
        <div class="k">Ubicación</div><div>${esc(o.ubicacion || '—')}</div><div class="k">Apertura / cierre</div><div>${esc(fecha(o.apertura))} / ${esc(o.cierre ? fecha(o.cierre) : '—')}</div></div>
        <p>${esc(o.descripcion || 'Sin descripción.')}</p>
        ${o.repuestos.length ? `<p class="nota"><b>Repuestos:</b> ${o.repuestos.map((r) => esc(r.nombre) + ' ×' + esc(r.cantidad)).join(', ')}</p>` : ''}
        ${sinEj}${rs}${ev}${fo}${fi}</div>`;
    }).join('') + (sinDetalle ? `<p class="nota">Las ${sinDetalle} orden(es) preventiva(s) restantes son visitas de rutina según el plan técnico (sección C) y no registran evidencia adicional a la del registro de la sección A.</p>` : '')) : '<p class="vacio">No hubo órdenes de trabajo en el período.</p>';
    const resumen = tabla([{ t: 'Orden', w: 12, n: 1 }, { t: 'Fecha', w: 11, n: 1 }, { t: 'Equipo', w: 33 }, { t: 'Tipo', w: 14 }, { t: 'Estado', w: 12, c: 1 }, { t: 'Cierre', w: 18, c: 1 }],
      d.ots.map((o) => [o.numero.replace('OT N° ', 'N° '), fecha(o.apertura), o.codigo + ' — ' + o.equipo, o.tipo, o.estado === 'CERRADA' ? 'Cerrada' : 'Abierta', o.cierre ? fecha(o.cierre) : '—']));
    const tareas = d.tareasPlanes.map((tp) => `<h3>${esc(tp.plan.nombre)}</h3>` + tabla([{ t: 'Frecuencia', w: 12 }, { t: 'Sistema', w: 16 }, { t: 'Acción', w: 13 }, { t: 'Tarea', w: 59 }], tp.tareas.map((t) => [etiquetaFrecuencia(t.frecuencia), t.sistema, t.accion, t.contenido]))).join('');
    const cuerpo = `
      <h1 class="doc">Anexo al Informe de Servicio — ${esc(mesLargo(d.periodo))}</h1>
      <p class="sub">Detalle y evidencia de las órdenes de trabajo del período · Emitido el ${esc(fechaLarga(d.emitido))}</p>
      ${bloqueCliente(c)}
      <h2 class="sec">A. Registro de órdenes de trabajo</h2>${resumen}
      <h2 class="sec">B. Detalle y evidencia por orden de trabajo</h2>${bloques}
      <h2 class="sec">C. Plan técnico aplicado</h2>${tareas || '<p class="vacio">Sin planes asignados.</p>'}`;
    return marco({ numero, titulo: 'Anexo', cliente: c.nombre || c.razon_social, periodo: d.periodo, cuerpo, marcas, nombreArchivo: (numero || 'BORRADOR') + ' - Anexo GS - ' + (c.nombre || '') + ' - ' + d.periodo });
  }

  function renderizar(tipo, datos, marcas, numero, urls) {
    if (tipo === 'INICIAL') return htmlInicial(datos, marcas, numero);
    if (tipo === 'MENSUAL') return htmlMensual(datos, marcas, numero);
    if (tipo === 'TECNICO') return htmlTecnico(datos, marcas, numero, urls);
    if (tipo === 'ANEXO') return htmlAnexo(datos, marcas, numero, urls);
    throw new Error('Tipo de informe desconocido: ' + tipo);
  }

  // Rutas de imágenes (fotos y firmas) que un informe necesita pedir al
  // almacenamiento privado al abrirlo.
  function rutasDeImagenes(tipo, datos) {
    const fotos = [], firmas = [];
    const una = (x) => { (x.fotos || []).forEach((f) => fotos.push(f.path)); (x.firmas || []).forEach((f) => firmas.push(f.path)); };
    if (tipo === 'TECNICO') una(datos); if (tipo === 'ANEXO') (datos.ots || []).forEach(una);
    return { fotos, firmas };
  }

  const API = { METAS, encuestasVigentes, tipoOT, raizDe, esEquipo, noEjecutada, calcularIndicadores, indicadoresMensual, proyectarPlanAnual, tareasPorPlan, datosInicial, datosMensual, datosTecnico, datosAnexo, renderizar, rutasDeImagenes, otNumero, altaActivo, rangoMes, sumarMeses, mesLargo, fecha, esc, hoyISO, etiquetaFrecuencia, proximaVisitaMes, solape, esCorrectiva, esPreventiva, EVENTO_TXT };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.GSInformes = Object.assign(root.GSInformes || {}, API);
})(typeof window !== 'undefined' ? window : globalThis);

/* ═════════════════════════════════════════════════════════════════════════
   Pantallas del portal (solo corre en el navegador, con `sb` y la sesión del
   portal). Cinco páginas: Informes de Servicio, Informe Técnico, Anexos,
   Encuestas de Satisfacción e Historial de informes.
   ═════════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;
  const I = root.GSInformes;
  const $ = (id) => document.getElementById(id);
  const esc = I.esc;
  const estado = { clientes: null, fx: null, fxCliente: null, activosPorId: {} };

  const rol = () => (typeof ROL !== 'undefined' ? ROL : null);
  const puedeEmitir = () => ['sebastian', 'gonzalo'].indexOf(rol()) >= 0;
  const marcas = () => ({
    logoGS: typeof PRES_LOGO_GS !== 'undefined' ? PRES_LOGO_GS : null,
    logoGE: typeof PRES_LOGO_GE !== 'undefined' ? PRES_LOGO_GE : null,
    pie: typeof PRES_PIE !== 'undefined' ? PRES_PIE : null,
  });
  const quienSoy = () => { const el = $('userTxt'); return el ? el.textContent.trim() : ''; };

  // ── acceso a datos ──
  async function enChunks(tabla, col, ids, sel) {
    let out = [];
    for (let i = 0; i < ids.length; i += 100) {
      const trozo = ids.slice(i, i + 100);
      for (let desde = 0; ; desde += 1000) {
        const { data, error } = await sb.from(tabla).select(sel || '*').in(col, trozo).range(desde, desde + 999);
        if (error) throw new Error(tabla + ': ' + error.message);
        out = out.concat(data || []);
        if (!data || data.length < 1000) break;
      }
    }
    return out;
  }

  async function cargarClientes() {
    if (estado.clientes) return estado.clientes;
    const { data, error } = await sb.from('clientes').select('id,nombre,razon_social,cuit,direccion,contacto,estado').order('nombre');
    if (error) throw new Error(error.message);
    estado.clientes = (data || []).filter((c) => c.estado !== 'INACTIVO');
    return estado.clientes;
  }

  // Todo lo que los informes de un cliente necesitan, en un solo paquete.
  async function cargarCliente(clienteId, forzar) {
    if (!forzar && estado.fx && estado.fxCliente === clienteId) return estado.fx;
    const { data: cliente } = await sb.from('clientes').select('*').eq('id', clienteId).single();
    const { data: activos, error: e1 } = await sb.from('activos').select('*').eq('cliente_id', clienteId).order('codigo');
    if (e1) throw new Error('activos: ' + e1.message);
    const ids = activos.map((a) => a.id);
    const cids = Array.from(new Set(activos.map((a) => a.categoria_id).filter(Boolean)));
    const [asignaciones, ots, planes, categorias, nc, fallas, encR] = await Promise.all([
      ids.length ? enChunks('activo_planes_mantenimiento', 'activo_id', ids) : [],
      ids.length ? enChunks('ordenes_trabajo', 'activo_id', ids) : [],
      sb.from('planes_mantenimiento').select('*').then((r) => r.data || []),
      cids.length ? enChunks('categorias_activo', 'id', cids, 'id,nombre,padre_id,nivel') : [],
      ids.length ? enChunks('no_conformidades', 'activo_id', ids) : [],
      sb.from('codigos_falla').select('*').then((r) => r.data || []),
      sb.from('encuestas_satisfaccion').select('*').eq('cliente_id', clienteId).order('fecha', { ascending: false }),
    ]);
    const asigVig = asignaciones.filter((a) => a.vigente !== false);
    const planIds = Array.from(new Set(asigVig.map((a) => a.plan_id)));
    const [tareas, estados] = await Promise.all([
      planIds.length ? enChunks('plan_mantenimiento_tareas', 'plan_id', planIds) : [],
      asigVig.length ? enChunks('activo_plan_tarea_estado', 'asignacion_id', asigVig.map((a) => a.id)) : [],
    ]);
    // Si la migración de informes todavía no está aplicada, la tabla de encuestas no existe: no es un error del informe.
    const encuestas = encR.error ? [] : (encR.data || []);
    const otIds = ots.map((o) => o.id);
    const eventos = otIds.length ? await enChunks('ot_eventos', 'ot_id', otIds).catch(() => []) : [];
    // Mediciones por OT y solicitudes de cliente (con su plazo de respuesta): tablas de otra migración; si no están, el informe sale sin ellas.
    const resultados = otIds.length ? await enChunks('ot_tareas_resultado', 'ot_id', otIds).catch(() => []) : [];
    const solicitudes = ids.length ? await enChunks('solicitudes_cliente', 'activo_id', ids).catch(() => []) : [];
    estado.fx = { cliente, activos, asignaciones: asigVig, ots, planes, tareas, estados, categorias, nc, codigos_falla: fallas, encuestas, eventos, resultados, solicitudes, encuestasDisponibles: !encR.error };
    estado.fxCliente = clienteId;
    return estado.fx;
  }

  // Fotos, firmas, eventos y repuestos de un conjunto de OT (para Técnico y Anexo).
  async function cargarEvidencia(otIds) {
    if (!otIds.length) return { eventos: [], fotos: [], firmas: [], repuestos: [], resultados: [] };
    const [eventos, fotos, firmas, rep, resultados] = await Promise.all([
      enChunks('ot_eventos', 'ot_id', otIds).catch(() => []),
      enChunks('documentos_ot', 'ot_id', otIds).catch(() => []),
      enChunks('firmas_ot', 'ot_id', otIds, 'id,ot_id,rol_firma,nombre,dni,imagen_path,firmado_en,hash_contenido').catch(() => []),
      enChunks('ot_repuestos_usados', 'ot_id', otIds, 'ot_id,cantidad,repuestos(nombre)').catch(() => []),
      enChunks('ot_tareas_resultado', 'ot_id', otIds).catch(() => []),
    ]);
    return {
      eventos, resultados, fotos: fotos.filter((f) => f.tipo === 'Foto'), firmas,
      repuestos: rep.map((r) => ({ ot_id: r.ot_id, cantidad: r.cantidad, nombre: r.repuestos ? r.repuestos.nombre : 'Repuesto' })),
    };
  }

  async function urlsDeImagenes(tipo, datos) {
    const r = I.rutasDeImagenes(tipo, datos);
    const urls = {};
    const pedir = async (bucket, paths) => {
      const unicos = Array.from(new Set(paths)).filter(Boolean);
      if (!unicos.length) return;
      const { data } = await sb.storage.from(bucket).createSignedUrls(unicos, 3600);
      (data || []).forEach((x) => { if (x.signedUrl) urls[x.path] = x.signedUrl; });
    };
    await pedir('ot-documentos', r.fotos);
    await pedir('ot-firmas', r.firmas);
    return urls;
  }

  // ── ventana de impresión (se abre al hacer clic, antes de esperar datos, para que no la bloquee el navegador) ──
  function abrirVentana() {
    const w = window.open('', '_blank');
    if (w) w.document.write('<p style="font-family:sans-serif;padding:24px">Generando informe…</p>');
    return w;
  }
  function mostrar(w, html) {
    if (!w) { alert('El navegador bloqueó la ventana del informe. Permití las ventanas emergentes para este sitio y volvé a intentar.'); return; }
    w.document.open(); w.document.write(html); w.document.close();
  }

  // ── plantillas de pantalla ──
  const cabecera = (t, s, sub) => `<div class="ph"><div><h1>${t} <span>${s}</span></h1><p>${sub}</p></div></div>`;
  const selCliente = (id, cambio) => `<div class="field"><label>Cliente</label><select id="${id}" onchange="${cambio}"><option value="">— elegí un cliente —</option></select></div>`;
  const errorBox = (id) => `<div id="${id}" class="form-err" style="display:none"></div>`;
  const opc15 = '<option value="">—</option><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option>';

  function plantillas() {
    return {
      servicio: cabecera('Informes de', 'Servicio', 'Informe Inicial (catastro + plan anual) e Informe Mensual de Servicio. Un informe emitido queda numerado y guardado tal como salió.') + `
        <div class="card">${errorBox('inf-serv-err')}
          <div class="form-grid">
            ${selCliente('inf-serv-cliente', "GSInformes.alElegirCliente('servicio')")}
            <div class="field"><label>Tipo de informe</label><select id="inf-serv-tipo" onchange="GSInformes.alElegirTipoServicio()"><option value="MENSUAL">Informe Mensual de Servicio</option><option value="INICIAL">Informe Inicial (catastro y plan anual)</option></select></div>
            <div class="field" id="inf-serv-periodo-wrap"><label>Período</label><input type="month" id="inf-serv-periodo" onchange="GSInformes.alElegirCliente('servicio')"></div>
          </div>
          <div id="inf-serv-control" style="margin:6px 0 14px"></div>
          <button class="btn ghost" onclick="GSInformes.generarServicio(false)">Vista previa (borrador)</button>
          <button class="btn" id="inf-serv-emitir" onclick="GSInformes.generarServicio(true)">Emitir y numerar</button>
        </div>`,
      tecnico: cabecera('Informe', 'Técnico', 'Diagnóstico, causa, trabajos y recomendaciones sobre un equipo intervenido, con fotos, cronología y firmas de la orden de trabajo.') + `
        <div class="card">${errorBox('inf-tec-err')}
          <div class="form-grid">
            ${selCliente('inf-tec-cliente', "GSInformes.alElegirCliente('tecnico')")}
            <div class="field"><label>Orden de trabajo</label><select id="inf-tec-ot" onchange="GSInformes.alElegirOT()"><option value="">— elegí una orden —</option></select></div>
            <div class="field"><label>Estado del equipo al cierre</label><select id="inf-tec-estado"><option value="">—</option><option value="operativo">Operativo</option><option value="observaciones">Operativo con observaciones</option><option value="fuera">Fuera de servicio</option></select></div>
            <div class="field"><label>Prioridad sugerida</label><select id="inf-tec-prioridad"><option value="">—</option><option value="inmediata">Inmediata</option><option value="programar">Programar</option><option value="observar">Observar</option></select></div>
            <div class="field" style="grid-column:1/-1"><label>Motivo de la intervención</label><textarea id="inf-tec-motivo" rows="2"></textarea></div>
            <div class="field" style="grid-column:1/-1"><label>Diagnóstico</label><textarea id="inf-tec-diag" rows="3" placeholder="Qué se encontró y cómo se comprobó"></textarea></div>
            <div class="field" style="grid-column:1/-1"><label>Causa raíz</label><textarea id="inf-tec-causa" rows="2"></textarea></div>
            <div class="field" style="grid-column:1/-1"><label>Trabajos realizados</label><textarea id="inf-tec-trab" rows="3"></textarea></div>
            <div class="field" style="grid-column:1/-1"><label>Recomendaciones</label><textarea id="inf-tec-reco" rows="3"></textarea></div>
          </div>
          <div id="inf-tec-evidencia" style="margin:6px 0 14px;font-size:13px;color:var(--muted)"></div>
          <button class="btn ghost" onclick="GSInformes.generarTecnico(false)">Vista previa (borrador)</button>
          <button class="btn" id="inf-tec-emitir" onclick="GSInformes.generarTecnico(true)">Emitir y numerar</button>
        </div>`,
      anexos: cabecera('Anexos', 'al informe', 'Detalle y evidencia (cronología, fotos, repuestos y firmas) de cada orden de trabajo del mes, más el plan técnico aplicado.') + `
        <div class="card">${errorBox('inf-anx-err')}
          <div class="form-grid">
            ${selCliente('inf-anx-cliente', "GSInformes.alElegirCliente('anexos')")}
            <div class="field"><label>Período</label><input type="month" id="inf-anx-periodo" onchange="GSInformes.alElegirCliente('anexos')"></div>
          </div>
          <div id="inf-anx-control" style="margin:6px 0 14px"></div>
          <button class="btn ghost" onclick="GSInformes.generarAnexo(false)">Vista previa (borrador)</button>
          <button class="btn" id="inf-anx-emitir" onclick="GSInformes.generarAnexo(true)">Emitir y numerar</button>
        </div>`,
      encuestas: cabecera('Encuestas de', 'Satisfacción', 'Respuestas del cliente sobre el servicio. El promedio entra solo al Informe Mensual. El técnico no carga ni ve estas respuestas.') + `
        <div class="card">${errorBox('inf-enc-err')}
          <div class="form-grid">
            ${selCliente('inf-enc-cliente', "GSInformes.alElegirCliente('encuestas')")}
            <div class="field"><label>Fecha de la respuesta</label><input type="date" id="inf-enc-fecha"></div>
            <div class="field"><label>Orden de trabajo (opcional)</label><select id="inf-enc-ot"><option value="">— del servicio en general —</option></select></div>
            <div class="field"><label>Cómo se obtuvo</label><select id="inf-enc-canal"><option>Llamado</option><option>WhatsApp</option><option>Visita</option><option>Carga interna</option></select></div>
            <div class="field"><label>Satisfacción general (1 a 5)</label><select id="inf-enc-general">${opc15}</select></div>
            <div class="field"><label>Puntualidad (1 a 5)</label><select id="inf-enc-punt">${opc15}</select></div>
            <div class="field"><label>Calidad del trabajo (1 a 5)</label><select id="inf-enc-cal">${opc15}</select></div>
            <div class="field"><label>Comunicación (1 a 5)</label><select id="inf-enc-com">${opc15}</select></div>
            <div class="field"><label>Respondió</label><input id="inf-enc-quien" placeholder="Nombre de quien contestó"></div>
            <div class="field" style="grid-column:1/-1"><label>Comentario</label><textarea id="inf-enc-coment" rows="2"></textarea></div>
          </div>
          <button class="btn" id="inf-enc-guardar" onclick="GSInformes.guardarEncuesta()">Guardar respuesta</button>
        </div>
        <div class="card"><div class="card-ttl">Respuestas cargadas</div><div class="card-sub" id="inf-enc-resumen"></div>
          <div class="tbl-wrap"><table><thead><tr><th>Fecha</th><th>General</th><th>Puntual.</th><th>Calidad</th><th>Comunic.</th><th>Respondió</th><th>Cómo</th><th>Comentario</th><th></th></tr></thead><tbody id="inf-enc-tbody"></tbody></table></div></div>`,
      historial: cabecera('Historial de', 'Informes', 'Todo informe emitido, con su número. Se vuelve a abrir idéntico a como salió; uno erróneo no se edita: se anula con motivo y se emite otro.') + `
        <div class="card">${errorBox('inf-his-err')}
          <div class="form-grid">
            ${selCliente('inf-his-cliente', 'GSInformes.cargarHistorial()')}
            <div class="field"><label>Tipo</label><select id="inf-his-tipo" onchange="GSInformes.cargarHistorial()"><option value="">Todos</option><option value="INICIAL">Inicial</option><option value="MENSUAL">Mensual</option><option value="TECNICO">Técnico</option><option value="ANEXO">Anexo</option></select></div>
          </div>
        </div>
        <div class="card" id="inf-his-control" style="display:none"></div>
        <div class="card"><div class="tbl-wrap"><table><thead><tr><th>Número</th><th>Tipo</th><th>Cliente</th><th>Período / OT</th><th>Emitido</th><th>Estado</th><th></th></tr></thead><tbody id="inf-his-tbody"></tbody></table></div></div>`,
    };
  }

  const SEL_CLIENTE = { servicio: 'inf-serv-cliente', tecnico: 'inf-tec-cliente', anexos: 'inf-anx-cliente', encuestas: 'inf-enc-cliente', historial: 'inf-his-cliente' };
  const ERR = { servicio: 'inf-serv-err', tecnico: 'inf-tec-err', anexos: 'inf-anx-err', encuestas: 'inf-enc-err', historial: 'inf-his-err' };

  function llenarSelectClientes(selId, conTodos) {
    const el = $(selId); if (!el) return;
    const actual = el.value;
    el.innerHTML = `<option value="">${conTodos ? 'Todos los clientes' : '— elegí un cliente —'}</option>` + estado.clientes.map((c) => `<option value="${esc(c.id)}">${esc(c.nombre)}${c.razon_social && c.razon_social !== c.nombre ? ' — ' + esc(c.razon_social) : ''}</option>`).join('');
    el.value = actual;
  }
  const mostrarError = (id, msg) => { const el = $(id); if (!el) return; el.textContent = msg || ''; el.style.display = msg ? 'block' : 'none'; };
  const mesActual = () => I.hoyISO().slice(0, 7);

  async function abrir(pagina) {
    const cont = $('page-informes-' + pagina);
    if (!cont) return;
    if (rol() === 'tecnico') { cont.innerHTML = cabecera('Informes', '', 'Sección no disponible para tu rol.'); return; }
    try {
      if (!cont.dataset.armada) { cont.innerHTML = plantillas()[pagina]; cont.dataset.armada = '1'; }
      await cargarClientes();
      llenarSelectClientes(SEL_CLIENTE[pagina], pagina === 'historial');
      if (pagina === 'servicio' && !$('inf-serv-periodo').value) $('inf-serv-periodo').value = mesActual();
      if (pagina === 'anexos' && !$('inf-anx-periodo').value) $('inf-anx-periodo').value = mesActual();
      if (pagina === 'encuestas' && !$('inf-enc-fecha').value) $('inf-enc-fecha').value = I.hoyISO();
      const emitir = { servicio: 'inf-serv-emitir', tecnico: 'inf-tec-emitir', anexos: 'inf-anx-emitir', encuestas: 'inf-enc-guardar' }[pagina];
      if (emitir) $(emitir).style.display = puedeEmitir() ? '' : 'none';
      if (pagina === 'historial') { await cargarHistorial(); controlMensual(); }
    } catch (e) { alert('No se pudo abrir la sección: ' + e.message); }
  }

  // ── Informes de Servicio ──
  function alElegirTipoServicio() {
    $('inf-serv-periodo-wrap').style.display = $('inf-serv-tipo').value === 'MENSUAL' ? '' : 'none';
    alElegirCliente('servicio');
  }

  // Control previo: avisa lo que va a faltar o estar mal antes de emitir.
  function controlServicio(fx, tipo, periodo) {
    const av = [];
    if (!fx.activos.length) av.push(['d', 'El cliente no tiene equipos cargados.']);
    const sinPlan = fx.activos.filter(I.esEquipo).filter((a) => !fx.asignaciones.some((x) => x.activo_id === a.id));
    if (sinPlan.length) av.push(['w', sinPlan.length + ' equipo(s) sin plan de mantenimiento: ' + sinPlan.slice(0, 4).map((a) => a.codigo).join(', ') + (sinPlan.length > 4 ? '…' : '')]);
    if (tipo === 'MENSUAL') {
      const r = I.rangoMes(periodo);
      const delMes = fx.ots.filter((o) => (o.fecha_apertura >= r.desde && o.fecha_apertura <= r.hasta) || (o.fecha_cierre && o.fecha_cierre >= r.desde && o.fecha_cierre <= r.hasta));
      if (!delMes.length) av.push(['w', 'No hay órdenes de trabajo en ' + I.mesLargo(periodo) + ': el informe saldrá sin servicios.']);
      const abiertas = delMes.filter((o) => o.estado !== 'CERRADA' && I.esPreventiva(o));
      if (abiertas.length) av.push(['w', abiertas.length + ' preventiva(s) del mes todavía abiertas: bajan el cumplimiento.']);
      if (!fx.encuestasDisponibles) av.push(['w', 'La tabla de encuestas todavía no existe (falta aplicar la migración de informes).']);
      else if (!fx.encuestas.some((e) => e.fecha >= r.desde && e.fecha <= r.hasta)) av.push(['w', 'No hay encuesta de satisfacción cargada para el período: el informe dirá "sin respuestas".']);
      if (periodo > mesActual()) av.push(['d', 'El período es futuro.']);
      if (periodo === mesActual()) av.push(['i', 'Es el mes en curso: los datos llegan hasta hoy y el informe lo aclara.']);
      if (fx.ots.some((o) => o.nro == null)) av.push(['w', 'Las órdenes todavía no tienen número correlativo (falta aplicar la migración): se usa una referencia provisoria.']);
    }
    const color = { d: 'var(--danger)', w: 'var(--warn)', i: 'var(--muted)' };
    return av.length ? av.map((a) => `<div style="font-size:13px;color:${color[a[0]]}">${a[0] === 'i' ? 'ℹ' : '⚠'} ${esc(a[1])}</div>`).join('') : '<div style="font-size:13px;color:var(--good)">✓ Sin observaciones previas.</div>';
  }

  async function alElegirCliente(pagina) {
    const cid = $(SEL_CLIENTE[pagina]).value;
    if (!cid) return;
    try {
      const fx = await cargarCliente(cid);
      if (pagina === 'servicio') $('inf-serv-control').innerHTML = controlServicio(fx, $('inf-serv-tipo').value, $('inf-serv-periodo').value || mesActual());
      if (pagina === 'anexos') {
        const p = $('inf-anx-periodo').value || mesActual(); const r = I.rangoMes(p);
        const n = fx.ots.filter((o) => (o.fecha_apertura >= r.desde && o.fecha_apertura <= r.hasta) || (o.fecha_cierre && o.fecha_cierre >= r.desde && o.fecha_cierre <= r.hasta)).length;
        $('inf-anx-control').innerHTML = `<div style="font-size:13px">${n} orden(es) de trabajo en ${esc(I.mesLargo(p))}.</div>`;
      }
      if (pagina === 'tecnico') {
        const lista = fx.ots.slice().sort((a, b) => String(b.fecha_apertura).localeCompare(String(a.fecha_apertura)) || (b.nro || 0) - (a.nro || 0));
        estado.activosPorId = {}; fx.activos.forEach((a) => { estado.activosPorId[a.id] = a; });
        $('inf-tec-ot').innerHTML = '<option value="">— elegí una orden —</option>' + lista.map((o) => `<option value="${esc(o.id)}">${esc(I.otNumero(o))} · ${esc(I.tipoOT(o))} · ${esc((estado.activosPorId[o.activo_id] || {}).codigo || '')} · ${esc(I.fecha(o.fecha_apertura))} · ${o.estado === 'CERRADA' ? 'cerrada' : 'abierta'}</option>`).join('');
      }
      if (pagina === 'encuestas') {
        $('inf-enc-ot').innerHTML = '<option value="">— del servicio en general —</option>' + fx.ots.slice().sort((a, b) => String(b.fecha_apertura).localeCompare(String(a.fecha_apertura))).slice(0, 60).map((o) => `<option value="${esc(o.id)}">${esc(I.otNumero(o))} · ${esc(I.fecha(o.fecha_apertura))}</option>`).join('');
        if (!$('inf-enc-quien').value) $('inf-enc-quien').value = (fx.cliente && fx.cliente.contacto) || '';
        pintarEncuestas(fx);
      }
    } catch (e) { mostrarError(ERR[pagina], e.message); }
  }

  async function emitir(tipo, datos, meta) {
    const fila = { id: 'INF-' + Date.now(), tipo, cliente_id: datos.cliente.id, periodo: meta.periodo || null, ot_id: meta.ot_id || null, titulo: meta.titulo, datos, emitido_por_nombre: quienSoy() || null };
    const { data, error } = await sb.from('informes_emitidos').insert(fila).select().single();
    if (error) throw new Error(/does not exist|schema cache/.test(error.message) ? 'Falta aplicar la migración de informes (tabla informes_emitidos).' : error.message);
    return data;
  }

  async function generarServicio(conNumero) {
    mostrarError('inf-serv-err', '');
    const cid = $('inf-serv-cliente').value; if (!cid) return mostrarError('inf-serv-err', 'Elegí un cliente.');
    const tipo = $('inf-serv-tipo').value, periodo = $('inf-serv-periodo').value;
    if (tipo === 'MENSUAL' && !periodo) return mostrarError('inf-serv-err', 'Elegí el período.');
    const w = abrirVentana();
    try {
      const fx = await cargarCliente(cid, true);
      const datos = tipo === 'INICIAL' ? I.datosInicial(fx) : I.datosMensual(fx, periodo);
      let numero = null;
      if (conNumero) {
        const f = await emitir(tipo, datos, { periodo: tipo === 'MENSUAL' ? periodo : null, titulo: tipo === 'INICIAL' ? 'Informe inicial' : 'Informe mensual de servicio — ' + I.mesLargo(periodo) });
        numero = f.numero;
      }
      mostrar(w, I.renderizar(tipo, datos, marcas(), numero));
      if (conNumero) alert('Informe emitido: ' + numero);
    } catch (e) { if (w) w.close(); mostrarError('inf-serv-err', e.message); }
  }

  // ── Informe Técnico ──
  async function alElegirOT() {
    const otId = $('inf-tec-ot').value; const ev = $('inf-tec-evidencia');
    if (!otId) { ev.textContent = ''; return; }
    try {
      const fx = estado.fx; const ot = fx.ots.find((o) => o.id === otId);
      const cf = ot.codigo_falla_id ? fx.codigos_falla.find((c) => c.id === ot.codigo_falla_id) : null;
      $('inf-tec-motivo').value = ot.descripcion || '';
      if (cf && !$('inf-tec-causa').value) $('inf-tec-causa').value = cf.causa || '';
      const e = await cargarEvidencia([otId]);
      ev.textContent = `Se adjuntarán automáticamente: ${e.fotos.length} foto(s), ${e.firmas.length} firma(s), ${e.eventos.length} evento(s) de cronología y ${e.repuestos.length} repuesto(s) de esta orden.`;
    } catch (err) { mostrarError('inf-tec-err', err.message); }
  }

  async function generarTecnico(conNumero) {
    mostrarError('inf-tec-err', '');
    const otId = $('inf-tec-ot').value; if (!otId) return mostrarError('inf-tec-err', 'Elegí una orden de trabajo.');
    const w = abrirVentana();
    try {
      const fx = estado.fx; const ot = fx.ots.find((o) => o.id === otId); const act = fx.activos.find((a) => a.id === ot.activo_id);
      const ev = await cargarEvidencia([otId]);
      const cats = {}; fx.categorias.forEach((c) => { cats[c.id] = c; });
      const delActivo = fx.ots.filter((o) => o.activo_id === act.id);
      // Indicadores del EQUIPO (si la orden es de una parte, el equipo del que cuelga, con todas sus partes).
      const raiz = I.raizDe(fx.activos); const familia = fx.activos.filter((a) => raiz[a.id] === raiz[act.id]);
      const eq = familia.find(I.esEquipo) || act;
      const ind = I.calcularIndicadores({ activos: familia, ots: fx.ots, encuestas: [], desde: I.altaActivo(eq) || I.hoyISO(), hasta: I.hoyISO() });
      const ultPrev = delActivo.filter((o) => I.esPreventiva(o) && o.estado === 'CERRADA' && o.fecha_cierre).map((o) => o.fecha_cierre).sort().pop() || null;
      const datos = I.datosTecnico(ot, act, {
        categorias: cats, eventos: ev.eventos, fotos: ev.fotos, firmas: ev.firmas, repuestos: ev.repuestos, codigoFalla: ot.codigo_falla_id ? fx.codigos_falla.find((c) => c.id === ot.codigo_falla_id) : null,
        historial: { correctivas: delActivo.filter((o) => I.esCorrectiva(o) && o.id !== ot.id).length, ultimaPreventiva: ultPrev, mtbfDias: ind.mtbfDias },
      }, {
        motivo: $('inf-tec-motivo').value, diagnostico: $('inf-tec-diag').value, causa: $('inf-tec-causa').value, trabajos: $('inf-tec-trab').value,
        recomendaciones: $('inf-tec-reco').value, prioridad: $('inf-tec-prioridad').value, estado_equipo: $('inf-tec-estado').value,
      }, fx.cliente);
      let numero = null;
      if (conNumero) {
        const f = await emitir('TECNICO', datos, { ot_id: otId, titulo: 'Informe técnico — ' + I.otNumero(ot) + ' — ' + act.codigo });
        numero = f.numero;
      }
      const urls = await urlsDeImagenes('TECNICO', datos);
      mostrar(w, I.renderizar('TECNICO', datos, marcas(), numero, urls));
      if (conNumero) alert('Informe emitido: ' + numero);
    } catch (e) { if (w) w.close(); mostrarError('inf-tec-err', e.message); }
  }

  // ── Anexo ──
  async function generarAnexo(conNumero) {
    mostrarError('inf-anx-err', '');
    const cid = $('inf-anx-cliente').value, periodo = $('inf-anx-periodo').value;
    if (!cid || !periodo) return mostrarError('inf-anx-err', 'Elegí cliente y período.');
    const w = abrirVentana();
    try {
      const fx = await cargarCliente(cid, true); const r = I.rangoMes(periodo);
      const idsMes = fx.ots.filter((o) => (o.fecha_apertura >= r.desde && o.fecha_apertura <= r.hasta) || (o.fecha_cierre && o.fecha_cierre >= r.desde && o.fecha_cierre <= r.hasta)).map((o) => o.id);
      const ev = await cargarEvidencia(idsMes);
      const datos = I.datosAnexo(fx, periodo, ev);
      let numero = null;
      if (conNumero) {
        const f = await emitir('ANEXO', datos, { periodo, titulo: 'Anexo — ' + I.mesLargo(periodo) });
        numero = f.numero;
      }
      const urls = await urlsDeImagenes('ANEXO', datos);
      mostrar(w, I.renderizar('ANEXO', datos, marcas(), numero, urls));
      if (conNumero) alert('Anexo emitido: ' + numero);
    } catch (e) { if (w) w.close(); mostrarError('inf-anx-err', e.message); }
  }

  // ── Encuestas ──
  function pintarEncuestas(fx) {
    const enc = fx.encuestas || [];
    const prom = enc.length ? (enc.reduce((a, e) => a + e.puntaje_general, 0) / enc.length).toFixed(1) : null;
    $('inf-enc-resumen').textContent = !fx.encuestasDisponibles ? 'Falta aplicar la migración de informes (tabla encuestas_satisfaccion).' : enc.length ? `${enc.length} respuesta(s) · promedio general ${prom} / 5` : 'Todavía no hay respuestas de este cliente.';
    $('inf-enc-tbody').innerHTML = enc.map((e) => `<tr><td>${esc(I.fecha(e.fecha))}</td><td><b>${e.puntaje_general}</b></td><td>${e.puntaje_puntualidad || '—'}</td><td>${e.puntaje_calidad || '—'}</td><td>${e.puntaje_comunicacion || '—'}</td><td>${esc(e.respondida_por || '—')}</td><td>${esc(e.canal)}</td><td>${esc(e.comentario || '')}</td><td>${puedeEmitir() ? `<button class="btn ghost" onclick="GSInformes.borrarEncuesta('${esc(e.id)}')">✕</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:20px">Sin respuestas</td></tr>';
  }

  async function guardarEncuesta() {
    mostrarError('inf-enc-err', '');
    const cid = $('inf-enc-cliente').value; if (!cid) return mostrarError('inf-enc-err', 'Elegí un cliente.');
    const num = (id) => ($(id).value ? Number($(id).value) : null);
    if (!num('inf-enc-general')) return mostrarError('inf-enc-err', 'La satisfacción general es obligatoria.');
    const fila = { id: 'ENC-' + Date.now(), cliente_id: cid, ot_id: $('inf-enc-ot').value || null, fecha: $('inf-enc-fecha').value || I.hoyISO(), puntaje_general: num('inf-enc-general'), puntaje_puntualidad: num('inf-enc-punt'), puntaje_calidad: num('inf-enc-cal'), puntaje_comunicacion: num('inf-enc-com'), comentario: $('inf-enc-coment').value.trim() || null, respondida_por: $('inf-enc-quien').value.trim() || null, canal: $('inf-enc-canal').value };
    const { error } = await sb.from('encuestas_satisfaccion').insert(fila);
    if (error) return mostrarError('inf-enc-err', error.message);
    ['inf-enc-general', 'inf-enc-punt', 'inf-enc-cal', 'inf-enc-com'].forEach((id) => { $(id).value = ''; }); $('inf-enc-coment').value = '';
    pintarEncuestas(await cargarCliente(cid, true));
  }
  async function borrarEncuesta(id) {
    if (!confirm('¿Borrar esta respuesta de la encuesta? Cambia el promedio de los informes que se emitan de acá en adelante (los ya emitidos no cambian).')) return;
    const { error } = await sb.from('encuestas_satisfaccion').delete().eq('id', id);
    if (error) return mostrarError('inf-enc-err', error.message);
    pintarEncuestas(await cargarCliente($('inf-enc-cliente').value, true));
  }

  // ── Historial ──
  async function cargarHistorial() {
    mostrarError('inf-his-err', '');
    let q = sb.from('informes_emitidos').select('id,numero,tipo,cliente_id,periodo,ot_id,titulo,emitido_por_nombre,emitido_en,estado,anulado_motivo').order('emitido_en', { ascending: false }).limit(300);
    if ($('inf-his-cliente').value) q = q.eq('cliente_id', $('inf-his-cliente').value);
    if ($('inf-his-tipo').value) q = q.eq('tipo', $('inf-his-tipo').value);
    const { data, error } = await q;
    if (error) return mostrarError('inf-his-err', /does not exist|schema cache/.test(error.message) ? 'Falta aplicar la migración de informes (tabla informes_emitidos).' : error.message);
    const nom = {}; (estado.clientes || []).forEach((c) => { nom[c.id] = c.nombre; });
    const TIPO = { INICIAL: 'Inicial', MENSUAL: 'Mensual', TECNICO: 'Técnico', ANEXO: 'Anexo' };
    $('inf-his-tbody').innerHTML = (data || []).map((f) => `<tr>
      <td style="font-family:var(--mono)"><b>${esc(f.numero)}</b></td><td>${TIPO[f.tipo]}</td><td>${esc(nom[f.cliente_id] || f.cliente_id)}</td>
      <td>${esc(f.periodo ? I.mesLargo(f.periodo) : (f.ot_id ? f.titulo : '—'))}</td>
      <td>${esc(new Date(f.emitido_en).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }))}<br><span style="color:var(--muted);font-size:11px">${esc(f.emitido_por_nombre || '')}</span></td>
      <td><span class="tag ${f.estado === 'EMITIDO' ? 'ok' : 'muted'}" ${f.anulado_motivo ? `title="${esc(f.anulado_motivo)}"` : ''}>${f.estado === 'EMITIDO' ? 'Emitido' : 'Anulado'}</span></td>
      <td><button class="btn ghost" onclick="GSInformes.reabrir('${esc(f.id)}')">Abrir</button> ${puedeEmitir() && f.estado === 'EMITIDO' ? `<button class="btn ghost" onclick="GSInformes.anular('${esc(f.id)}')">Anular</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:20px">Todavía no se emitió ningún informe</td></tr>';
  }

  // Control mensual: qué clientes con equipos todavía no tienen el Informe Mensual del mes anterior.
  // Es el seguimiento que pide el proceso (ISO 9001 §8.5/§9.1): el informe sale todos los meses o se ve que falta.
  async function controlMensual() {
    const caja = $('inf-his-control'); if (!caja) return;
    try {
      const prev = I.sumarMeses(mesActual(), -1);
      const [{ data: act, error: e1 }, { data: inf, error: e2 }] = await Promise.all([
        sb.from('activos').select('cliente_id,estado').limit(5000),
        sb.from('informes_emitidos').select('cliente_id').eq('tipo', 'MENSUAL').eq('periodo', prev).eq('estado', 'EMITIDO'),
      ]);
      if (e1 || e2) { caja.style.display = 'none'; return; }
      const conEquipos = Array.from(new Set((act || []).filter((a) => a.cliente_id && (!a.estado || a.estado === 'ACTIVO')).map((a) => a.cliente_id)));
      const emitidos = new Set((inf || []).map((x) => x.cliente_id));
      const nom = {}; (estado.clientes || []).forEach((c) => { nom[c.id] = c.nombre; });
      const pendientes = conEquipos.filter((c) => !emitidos.has(c) && nom[c]);
      caja.style.display = 'block';
      caja.innerHTML = `<div class="card-ttl">Informes mensuales de ${esc(I.mesLargo(prev))}</div>
        <div class="card-sub">${conEquipos.length - pendientes.length} de ${conEquipos.length} cliente(s) con equipos ya tienen su informe emitido</div>` +
        (pendientes.length ? `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">${pendientes.map((c) => `<button class="btn ghost" onclick="GSInformes.prepararMensual('${esc(c)}','${esc(prev)}')">Preparar — ${esc(nom[c])}</button>`).join('')}</div>` : '<div style="color:var(--good);font-size:13px;margin-top:6px">✓ No hay informes mensuales pendientes.</div>');
    } catch (e) { caja.style.display = 'none'; }
  }

  // Salta a Informes de Servicio con el cliente y el período ya elegidos.
  async function prepararMensual(clienteId, periodo) {
    if (typeof irAModulo === 'function') irAModulo('informes-servicio');
    await abrir('servicio');
    $('inf-serv-tipo').value = 'MENSUAL'; alElegirTipoServicio();
    $('inf-serv-cliente').value = clienteId; $('inf-serv-periodo').value = periodo;
    alElegirCliente('servicio');
  }

  async function reabrir(id) {
    const w = abrirVentana();
    try {
      const { data: f, error } = await sb.from('informes_emitidos').select('*').eq('id', id).single();
      if (error) throw new Error(error.message);
      const urls = await urlsDeImagenes(f.tipo, f.datos);
      let html = I.renderizar(f.tipo, f.datos, marcas(), f.numero, urls);
      if (f.estado === 'ANULADO') html = html.replace('<div class="papel">', '<div class="papel"><div class="borrador">ANULADO</div>');
      mostrar(w, html);
    } catch (e) { if (w) w.close(); mostrarError('inf-his-err', e.message); }
  }

  async function anular(id) {
    const motivo = prompt('Motivo de la anulación (queda registrado; el informe no se borra):');
    if (!motivo || !motivo.trim()) return;
    const { error } = await sb.from('informes_emitidos').update({ estado: 'ANULADO', anulado_motivo: motivo.trim() }).eq('id', id);
    if (error) return mostrarError('inf-his-err', error.message);
    cargarHistorial();
  }

  Object.assign(root.GSInformes, { abrir, alElegirCliente, alElegirTipoServicio, alElegirOT, generarServicio, generarTecnico, generarAnexo, guardarEncuesta, borrarEncuesta, cargarHistorial, controlMensual, prepararMensual, reabrir, anular });
})(typeof window !== 'undefined' ? window : globalThis);
