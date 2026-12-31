// === CONFIGURACIÓN API (Pega aquí la URL /exec de tu implementación web de Apps Script) ===
const API_URL = "https://script.google.com/macros/s/AKfycbwnu9ESQSW4vWmMj-Tr1QkKKLYDTP_lyJ4HZGD_LsggtT6j0WVSUvfSZyCKL3ykpVP4/exec";

const TARIFAS_RESPALDO = {
  "M6 - M10": { mensualidad: "$26.000" },
  "M12": { mensualidad: "$26.000" },
  "M13 - M14": { mensualidad: "$29.000" },
  "M16": { mensualidad: "$30.000" },
  "M18": { mensualidad: "$30.000" },
  "Femenina": { mensualidad: "$32.000" },
  "Adulta": { mensualidad: "$38.000" }
};

const DESCUENTO_ANUAL = 0.15;
const ANIO_INICIO_TEMPORADA = 2027;
const MESES_ES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
];

const formatoCLP = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0
});

let TARIFAS = Object.assign({}, TARIFAS_RESPALDO);
let rutUnicoValido = true;
let textoResumenFinal = "";

// Helper para comunicarse con Apps Script vía fetch() evitando preflight CORS
async function llamarAPI(accion, payload = {}) {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain;charset=utf-8"
    },
    body: JSON.stringify({ accion, ...payload })
  });

  if (!response.ok) {
    throw new Error("Error HTTP " + response.status);
  }
  return await response.json();
}

window.addEventListener('DOMContentLoaded', async function() {
  calcularPago();
  actualizarEstadoBeca();

  const elFechaIns = document.getElementById('fechaInscripcion');
  if (elFechaIns) {
    elFechaIns.addEventListener('change', calcularPago);
  }

  const elPlazo = document.getElementById('plazoApadrinamiento');
  if (elPlazo) {
    elPlazo.addEventListener('change', calcularPago);
  }

  // Cargar tarifas desde Google Sheets si API_URL está configurada
  if (API_URL && !API_URL.includes("PEGA_AQUI")) {
    try {
      const res = await llamarAPI("obtenerTarifas2027");
      const data = res && res.data ? res.data : res;
      if (data && typeof data === 'object' && Object.keys(data).length > 0 && !data.error) {
        TARIFAS = data;
        const catEl = document.getElementById('categoria');
        if (catEl && catEl.value) {
          mostrarValorTarifa();
        } else {
          calcularPago();
        }
      }
    } catch (err) {
      console.warn('Usando tarifas locales de respaldo:', err);
    }
  }
});

function formatearRutInput(e) {
  let value = e.target.value.replace(/[^0-9kK]/g, '');
  if (value.length > 1) {
    let cuerpo = value.slice(0, -1);
    let dv = value.slice(-1).toUpperCase();
    cuerpo = cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    e.target.value = `${cuerpo}-${dv}`;
  } else {
    e.target.value = value.toUpperCase();
  }
}

// 1. Eventos RUT Jugador
const elRut = document.getElementById('rut');
if (elRut) {
  elRut.addEventListener('input', function(e) {
    const errEl = document.getElementById('rutError');
    if (errEl) errEl.textContent = '';
    rutUnicoValido = true;
    formatearRutInput(e);
  });

  elRut.addEventListener('blur', async function(e) {
    const rutInput = e.target.value;
    const rutError = document.getElementById('rutError');

    if (!rutInput) return;

    if (!validarRutChileno(rutInput)) {
      if (rutError) rutError.textContent = 'El RUT del jugador ingresado no es válido.';
      return;
    }

    if (API_URL && !API_URL.includes("PEGA_AQUI")) {
      try {
        const res = await llamarAPI("verificarRutExistente", { rut: rutInput });
        const existe = Boolean(res && res.existe);
        if (existe) {
          if (rutError) rutError.textContent = 'Este RUT ya se encuentra registrado en el club.';
          rutUnicoValido = false;
        } else {
          if (rutError) rutError.textContent = '';
          rutUnicoValido = true;
        }
      } catch (err) {
        console.warn('No se pudo verificar el RUT en línea:', err);
      }
    }
  });
}

// 2. Eventos RUT Firma Adulto Responsable
const elRutAdulto = document.getElementById('rutFirmaAdulto');
if (elRutAdulto) {
  elRutAdulto.addEventListener('input', function(e) {
    const errEl = document.getElementById('rutFirmaAdultoError');
    if (errEl) errEl.textContent = '';
    formatearRutInput(e);
  });

  elRutAdulto.addEventListener('blur', function(e) {
    const rutInput = e.target.value;
    const rutError = document.getElementById('rutFirmaAdultoError');
    if (!rutError) return;
    if (rutInput && !validarRutChileno(rutInput)) {
      rutError.textContent = 'El RUT del adulto responsable no es válido.';
    } else {
      rutError.textContent = '';
    }
  });
}

function obtenerMensualidadNumerica() {
  const catEl = document.getElementById('categoria');
  const cat = catEl ? catEl.value : '';
  const fuente = (TARIFAS && TARIFAS[cat]) || TARIFAS_RESPALDO[cat];
  if (fuente && fuente.mensualidad) {
    const limpio = String(fuente.mensualidad).replace(/[^0-9]/g, '');
    const numero = parseInt(limpio, 10);
    if (!isNaN(numero) && numero > 0) return numero;
  }
  return 26000;
}

function obtenerMontoMensualApadrinamiento(opcion) {
  if (!opcion || opcion === 'No Apoya') return 0;
  const limpio = String(opcion).replace(/[^0-9]/g, '');
  const num = parseInt(limpio, 10);
  return isNaN(num) ? 0 : num;
}

function normalizarPlazoApadrinamiento(plazoRaw) {
  const texto = String(plazoRaw || '').trim().toLowerCase();
  if (texto === '1 mes' || texto === '1' || texto === 'mensual') {
    return { etiqueta: '1 mes', meses: 1 };
  }
  if (texto === '3 meses' || texto === '3' || texto === 'trimestral') {
    return { etiqueta: '3 meses', meses: 3 };
  }
  if (texto === '6 meses' || texto === '6' || texto === 'semestral') {
    return { etiqueta: '6 meses', meses: 6 };
  }
  if (texto === 'año completo' || texto === 'ano completo' || texto === '12 meses' || texto === '12' || texto === 'anual') {
    return { etiqueta: 'Año completo', meses: 12 };
  }
  return { etiqueta: '1 mes', meses: 1 };
}

function obtenerMesesPorPlazo(plazo) {
  return normalizarPlazoApadrinamiento(plazo).meses;
}

function obtenerFechaInscripcionReferencia() {
  const elFecha = document.getElementById('fechaInscripcion');
  if (elFecha && elFecha.value) {
    const parsed = new Date(`${elFecha.value}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date();
}

function obtenerPeriodoAnualidad2027(fechaBase = new Date()) {
  const anio = fechaBase.getFullYear();
  const mesIdx = fechaBase.getMonth(); // 0 = Enero, 11 = Diciembre

  if (anio < ANIO_INICIO_TEMPORADA) {
    return {
      anioCobro: ANIO_INICIO_TEMPORADA,
      mesInicio: MESES_ES[0],
      mesesRestantes: 12,
      periodoContable: `Enero ${ANIO_INICIO_TEMPORADA} - Diciembre ${ANIO_INICIO_TEMPORADA}`
    };
  }

  if (anio === ANIO_INICIO_TEMPORADA) {
    const mesesRestantes = Math.max(1, 12 - mesIdx);
    return {
      anioCobro: ANIO_INICIO_TEMPORADA,
      mesInicio: MESES_ES[mesIdx],
      mesesRestantes,
      periodoContable: `${MESES_ES[mesIdx]} ${ANIO_INICIO_TEMPORADA} - Diciembre ${ANIO_INICIO_TEMPORADA}`
    };
  }

  return {
    anioCobro: anio,
    mesInicio: MESES_ES[11],
    mesesRestantes: 1,
    periodoContable: `Diciembre ${anio} - Diciembre ${anio}`
  };
}

function obtenerMesesRestantesAnio(fechaBase = new Date()) {
  return obtenerPeriodoAnualidad2027(fechaBase).mesesRestantes;
}

function capitalizarTexto(texto) {
  if (!texto) return '';
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function calcularResumenFinanciero() {
  const mensualidadBase = obtenerMensualidadNumerica();
  const fechaReferencia = obtenerFechaInscripcionReferencia();
  const periodoInfo = obtenerPeriodoAnualidad2027(fechaReferencia);

  const periodoContable = periodoInfo.periodoContable;
  const mesesRestantes = periodoInfo.mesesRestantes;

  const radioSeleccionado = document.querySelector('input[name="formaPago"]:checked');
  const opcionPago = radioSeleccionado ? radioSeleccionado.value : 'mensual';
  const esAnioCompleto = opcionPago === 'anual';

  const totalAnualSinDescuento = mensualidadBase * mesesRestantes;
  const mensualidadConDescuento = Math.round(mensualidadBase * (1 - DESCUENTO_ANUAL));
  const totalAnualConDescuento = mensualidadConDescuento * mesesRestantes;
  const cuotaBaseSeleccionada = esAnioCompleto ? totalAnualConDescuento : mensualidadBase;

  const selectPadrino = document.getElementById('montoVoluntario');
  const selectPlazo = document.getElementById('plazoApadrinamiento');

  const opcionApad = selectPadrino ? selectPadrino.value : 'No Apoya';
  const tieneApadrinamiento = Boolean(opcionApad && opcionApad !== 'No Apoya');
  const infoPlazo = normalizarPlazoApadrinamiento(selectPlazo ? selectPlazo.value : '1 mes');
  const plazoApad = tieneApadrinamiento ? infoPlazo.etiqueta : '';
  const mesesApad = tieneApadrinamiento ? infoPlazo.meses : 0;
  const montoMensualApad = tieneApadrinamiento ? obtenerMontoMensualApadrinamiento(opcionApad) : 0;
  const totalApadrinamiento = montoMensualApad * mesesApad;

  const totalGeneral = cuotaBaseSeleccionada + totalApadrinamiento;

  return {
    fechaInscripcionRef: fechaReferencia.toISOString().slice(0, 10),
    periodoContable,
    mesesACobrar: mesesRestantes,
    opcionPago,
    esAnioCompleto,
    mensualidadBase,
    totalAnualSinDescuento,
    mensualidadConDescuento,
    totalAnualConDescuento,
    cuotaBaseSeleccionada,
    opcionApad,
    tieneApadrinamiento,
    plazoApad,
    mesesApad,
    montoMensualApad,
    totalApadrinamiento,
    totalGeneral
  };
}

function actualizarEstadoBeca() {
  const radioPago = document.querySelector('input[name="formaPago"]:checked');
  const esMensual = !radioPago || radioPago.value === 'mensual';

  const bloqueBeca = document.getElementById('bloqueBecaMensual');
  const labelBeca = bloqueBeca ? bloqueBeca.querySelector('.checkbox-simple') : null;
  const chkBeca = document.getElementById('chkSolicitarBeca');
  const contDescarga = document.getElementById('contenedorDescargaBeca');
  const btnDescarga = document.getElementById('btnDescargarBecaPdf');

  if (!chkBeca || !contDescarga || !btnDescarga) return;

  if (!esMensual) {
    chkBeca.checked = false;
    chkBeca.disabled = true;
    if (bloqueBeca) {
      bloqueBeca.classList.remove('hidden');
      bloqueBeca.classList.add('beca-deshabilitada');
    }
    if (labelBeca) labelBeca.setAttribute('aria-disabled', 'true');
    contDescarga.classList.add('hidden');
    btnDescarga.disabled = true;
    return;
  }

  chkBeca.disabled = false;
  if (bloqueBeca) {
    bloqueBeca.classList.remove('hidden', 'beca-deshabilitada');
  }
  if (labelBeca) labelBeca.removeAttribute('aria-disabled');

  if (chkBeca.checked) {
    contDescarga.classList.remove('hidden');
    btnDescarga.disabled = false;
  } else {
    contDescarga.classList.add('hidden');
    btnDescarga.disabled = true;
  }
}

function descargarFormularioBecaPdf() {
  const chkBeca = document.getElementById('chkSolicitarBeca');
  const radioPago = document.querySelector('input[name="formaPago"]:checked');
  if (!chkBeca || !chkBeca.checked || (radioPago && radioPago.value !== 'mensual')) {
    alert('La descarga del formulario de beca solo está disponible al activar la opción en Pago Mensual.');
    return;
  }

  // Si prefieres un PDF estático en tu repo, descomenta este bloque y elimina la generación manual:
  // const link = document.createElement('a');
  // link.href = 'formulario-beca-2027.pdf';
  // link.download = 'formulario-beca-old-green-2027.pdf';
  // document.body.appendChild(link);
  // link.click();
  // document.body.removeChild(link);
  // return;

  const cat = document.getElementById('categoria')?.value || 'No indicada';
  const escaparPdf = (t) => String(t).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const stream = [
    'BT',
    '/F1 14 Tf',
    '50 740 Td',
    '(Old Green Rugby Club - Solicitud de Beca 2027) Tj',
    '/F1 11 Tf',
    '0 -28 Td',
    `(${escaparPdf('Categoria seleccionada: ' + cat)}) Tj`,
    '0 -20 Td',
    '(Modalidad: Pago Mensual) Tj',
    '0 -32 Td',
    '(Nombre postulante: _____________________________) Tj',
    '0 -22 Td',
    '(RUT: ________________________  Telefono: ________) Tj',
    '0 -22 Td',
    '(Motivo de solicitud: _____________________________) Tj',
    'ET'
  ].join('\n');

  const pdfContent =
    '%PDF-1.4\n' +
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n' +
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n' +
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n' +
    `4 0 obj << /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n` +
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n' +
    'xref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000241 00000 n \n0000000330 00000 n \n' +
    'trailer << /Size 6 /Root 1 0 R >>\nstartxref\n400\n%%EOF';

  const blob = new Blob([pdfContent], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'formulario-beca-old-green-2027.pdf';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function calcularPago() {
  const calc = calcularResumenFinanciero();
  const contenedorDetalle = document.getElementById('detallePago');
  const textoTarifaMensual = document.getElementById('textoTarifaMensual');
  const bloquePlazo = document.getElementById('bloquePlazoApadrinamiento');
  const resumenApadEl = document.getElementById('resumenApadrinamiento');

  if (textoTarifaMensual) {
    textoTarifaMensual.textContent = formatoCLP.format(calc.mensualidadBase);
  }

  if (bloquePlazo) {
    if (calc.tieneApadrinamiento) {
      bloquePlazo.classList.remove('hidden');
    } else {
      bloquePlazo.classList.add('hidden');
    }
  }

  if (resumenApadEl) {
    if (!calc.tieneApadrinamiento) {
      resumenApadEl.innerHTML = 'Apadrinamiento: <strong>No seleccionado</strong>';
    } else {
      resumenApadEl.innerHTML = `
        Apadrinamiento seleccionado: <strong>${calc.opcionApad}</strong> (${formatoCLP.format(calc.montoMensualApad)}/mes)<br>
        Plazo del aporte: <strong>${calc.plazoApad}</strong> (${calc.mesesApad} ${calc.mesesApad === 1 ? 'mes' : 'meses'})<br>
        Total aporte apadrinamiento: <strong>${formatoCLP.format(calc.totalApadrinamiento)}</strong>
      `;
    }
  }

  if (contenedorDetalle) {
    const etiquetaMeses = calc.mesesACobrar === 1 ? 'mes' : 'meses';

    if (!calc.esAnioCompleto) {
      let htmlMensual = `
        <strong>Resumen Pago Mensual:</strong><br>
        • Período contable: <strong>${calc.periodoContable}</strong> (${calc.mesesACobrar} ${etiquetaMeses})<br>
        • Valor Mensualidad: <strong>${formatoCLP.format(calc.mensualidadBase)}</strong><br>
        • <strong>Total anualidad (sin descuento): ${formatoCLP.format(calc.totalAnualSinDescuento)}</strong>
      `;
      if (calc.tieneApadrinamiento) {
        htmlMensual += `<br>• Apadrinamiento (${calc.plazoApad}): <strong>${formatoCLP.format(calc.totalApadrinamiento)}</strong>`;
        htmlMensual += `<br>• <strong>Total a pagar hoy (1ª cuota + apadrinamiento): ${formatoCLP.format(calc.totalGeneral)}</strong>`;
      }
      contenedorDetalle.innerHTML = htmlMensual;
    } else {
      let htmlAnual = `
        <strong>Resumen Pago Año Completo (15% Dcto.):</strong><br>
        • Período contable: <strong>${calc.periodoContable}</strong> (${calc.mesesACobrar} ${etiquetaMeses})<br>
        • Valor mensualidad con 15% dcto.: <strong>${formatoCLP.format(calc.mensualidadConDescuento)}</strong> (antes ${formatoCLP.format(calc.mensualidadBase)})<br>
        • <strong>Total Año Completo a pagar: ${formatoCLP.format(calc.totalAnualConDescuento)}</strong>
      `;
      if (calc.tieneApadrinamiento) {
        htmlAnual += `<br>• Apadrinamiento (${calc.plazoApad}): <strong>${formatoCLP.format(calc.totalApadrinamiento)}</strong>`;
        htmlAnual += `<br>• <strong>Total a pagar: ${formatoCLP.format(calc.totalGeneral)}</strong>`;
      }
      contenedorDetalle.innerHTML = htmlAnual;
    }
  }

  actualizarEstadoBeca();
}

function mostrarValorTarifa() {
  const catEl = document.getElementById('categoria');
  const cat = catEl ? catEl.value : '';
  const precioBox = document.getElementById('precioBox');
  const valorSpan = document.getElementById('valorMensualidad');
  const seccionReglamento = document.getElementById('seccionReglamento');

  if (!cat) {
    if (precioBox) precioBox.style.display = 'none';
    if (seccionReglamento) seccionReglamento.classList.add('hidden');
    return;
  }

  const tarifaObj = (TARIFAS && TARIFAS[cat]) || TARIFAS_RESPALDO[cat] || { mensualidad: "$26.000" };
  if (valorSpan) valorSpan.textContent = tarifaObj.mensualidad;
  if (precioBox) precioBox.style.display = 'block';
  if (seccionReglamento) seccionReglamento.classList.remove('hidden');
  calcularPago();
}

function irAlPaso2() {
  const paso1 = document.getElementById('paso1');
  const form = document.getElementById('formInscripcion');

  if (!paso1 || !form) {
    console.error('Faltan contenedores paso1 o formInscripcion');
    return;
  }

  paso1.classList.add('hidden');
  form.classList.remove('hidden');
  calcularPago();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function validarRutChileno(rut) {
  if (!rut) return false;
  let valor = rut.replace(/\./g, '').replace(/-/g, '').trim().toUpperCase();

  if (valor.length < 8) return false;

  let cuerpo = valor.slice(0, -1);
  let dv = valor.slice(-1);

  if (!/^[0-9]+$/.test(cuerpo)) return false;

  let suma = 0;
  let multiplo = 2;

  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += parseInt(cuerpo.charAt(i), 10) * multiplo;
    multiplo = multiplo < 7 ? multiplo + 1 : 2;
  }

  let dvEsperado = 11 - (suma % 11);
  dvEsperado = dvEsperado === 11 ? '0' : dvEsperado === 10 ? 'K' : dvEsperado.toString();

  return dv === dvEsperado;
}

function construirResumenParaDescarga(datos, calc, respuestaServidor) {
  const totalApad = (respuestaServidor && typeof respuestaServidor.totalApadrinamiento === 'number')
    ? respuestaServidor.totalApadrinamiento
    : calc.totalApadrinamiento;

  const lineas = [
    "==========================================================",
    "RESPALDO DE INSCRIPCIÓN - OLD GREEN RUGBY CLUB (2027)",
    "==========================================================",
    "Fecha de emisión: " + new Date().toLocaleString("es-CL"),
    "Fecha de inscripción referencia: " + calc.fechaInscripcionRef,
    respuestaServidor && respuestaServidor.id ? "N° de Registro: " + respuestaServidor.id : null,
    "",
    "--- 1. CATEGORÍA Y MODALIDAD DE PAGO ---",
    "Categoría: " + (datos.categoria || "-"),
    "Período contable: " + calc.periodoContable,
    "Mensualidad base: " + formatoCLP.format(calc.mensualidadBase),
    "Modalidad de pago: " + (calc.esAnioCompleto ? "Pago Año Completo (15% descuento)" : "Pago Mensual"),
    "Solicita formulario de beca: " + (datos.solicitaBeca || "NO"),
    calc.esAnioCompleto
      ? "Total Año Completo (" + calc.mesesACobrar + " meses, con descuento): " + formatoCLP.format(calc.totalAnualConDescuento)
      : "Total anualidad (" + calc.mesesACobrar + " meses, sin descuento): " + formatoCLP.format(calc.totalAnualSinDescuento),
    "",
    "--- 2. APADRINAMIENTO ---",
    "Opción apadrinamiento: " + (calc.tieneApadrinamiento ? datos.montoVoluntario : "No Apoya"),
    calc.tieneApadrinamiento ? "Plazo del aporte: " + calc.plazoApad + " (" + calc.mesesApad + " meses)" : null,
    calc.tieneApadrinamiento ? "Total aporte apadrinamiento: " + formatoCLP.format(totalApad) : null,
    "",
    "--- 3. DATOS DEL JUGADOR / SOCIO ---",
    "Nombre completo: " + (datos.nombre || "-"),
    "RUT: " + (datos.rut || "-"),
    "Fecha de nacimiento: " + (datos.fechaNacimiento || "-"),
    "Correo electrónico: " + (datos.email || "-"),
    "",
    "--- 4. INFORMACIÓN MÉDICA ---",
    "Sistema de salud: " + (datos.salud || "-"),
    "Seguro médico / deporte: " + (datos.seguro || "-"),
    "Enfermedades preexistentes: " + (datos.enfermedad || "Ninguna"),
    "Alergias: " + (datos.alergia || "Ninguna"),
    "Medicamentos diarios: " + (datos.medicamentos || "Ninguno"),
    "Lesiones recientes/cuidado: " + (datos.lesion || "Ninguna"),
    "",
    "--- 5. APODERADO / ADULTO RESPONSABLE ---",
    "Nombre apoderado / emergencia: " + (datos.nombreApoderado || "-"),
    "Teléfono de emergencia: " + (datos.telefonoEmergencia || "-"),
    "Adulto responsable / firma: " + (datos.nombreFirmaAdulto || "-"),
    "RUT adulto responsable: " + (datos.rutFirmaAdulto || "-"),
    "",
    "--- 6. ACUERDOS Y CONSENTIMIENTOS REGISTRADOS ---",
    "- Gestión Deportiva y Salud: " + datos.consentimientoDeportivo,
    "- Difusión Institucional e Imagen: " + datos.consentimientoImagen,
    "- Comunicaciones Comerciales y Auspicios: " + datos.consentimientoComercial,
    "- Declaración de información fidedigna: " + datos.autorizacion,
    "=========================================================="
  ];

  return lineas.filter(function (item) { return item !== null; }).join("\n");
}

function descargarResumenFinal() {
  if (!textoResumenFinal) {
    alert("No hay un resumen generado para descargar.");
    return;
  }
  const blob = new Blob([textoResumenFinal], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "respaldo-inscripcion-old-green-2027.txt";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Envío del Formulario
const formInscripcion = document.getElementById('formInscripcion');
if (formInscripcion) {
  formInscripcion.addEventListener('submit', async function(e) {
    e.preventDefault();

    const rutInput = (document.getElementById('rut')?.value || '').trim();
    const rutFirmaAdultoInput = (document.getElementById('rutFirmaAdulto')?.value || '').trim();
    const nombreFirmaAdultoInput = (document.getElementById('nombreFirmaAdulto')?.value || '').trim();

    const mensaje = document.getElementById('mensajeStatus');
    const rutError = document.getElementById('rutError');
    const rutFirmaAdultoError = document.getElementById('rutFirmaAdultoError');

    if (rutError) rutError.textContent = '';
    if (rutFirmaAdultoError) rutFirmaAdultoError.textContent = '';
    if (mensaje) {
      mensaje.classList.remove('hidden');
      mensaje.textContent = '';
    }

    // 1. Validar RUT Jugador (Obligatorio)
    if (!validarRutChileno(rutInput)) {
      if (rutError) rutError.textContent = 'El RUT del jugador no es válido. Verifica el formato y dígito verificador.';
      document.getElementById('rut')?.focus();
      return;
    }

    if (!rutUnicoValido) {
      if (rutError) rutError.textContent = 'Este RUT ya se encuentra registrado en el club.';
      document.getElementById('rut')?.focus();
      return;
    }

    // 2. Validar RUT Adulto Responsable si se ingresa
    if (rutFirmaAdultoInput && !validarRutChileno(rutFirmaAdultoInput)) {
      if (rutFirmaAdultoError) rutFirmaAdultoError.textContent = 'El RUT del adulto responsable no es válido. Verifica el formato y dígito verificador.';
      document.getElementById('rutFirmaAdulto')?.focus();
      return;
    }

    const btn = document.getElementById('btnGuardar');
    if (btn) btn.disabled = true;
    if (mensaje) {
      mensaje.style.color = '#333';
      mensaje.textContent = 'Enviando información...';
    }

    const catSeleccionada = document.getElementById('categoria')?.value || '';
    const calc = calcularResumenFinanciero();
    const solicitaBeca = !calc.esAnioCompleto && Boolean(document.getElementById('chkSolicitarBeca')?.checked);
    const opcionApad = document.getElementById('montoVoluntario')?.value || 'No Apoya';
    const fuenteTarifa = (TARIFAS && TARIFAS[catSeleccionada]) || TARIFAS_RESPALDO[catSeleccionada];
    const mensualidadNormal = fuenteTarifa ? fuenteTarifa.mensualidad : formatoCLP.format(calc.mensualidadBase);
    const montoValorMensualidad = calc.esAnioCompleto
      ? formatoCLP.format(calc.totalAnualConDescuento)
      : mensualidadNormal;

    const datos = {
      categoria: catSeleccionada,
      valorMensualidad: montoValorMensualidad,
      totalAnualSinDescuento: calc.totalAnualSinDescuento,
      formaPago: calc.opcionPago,
      modalidadPago: calc.esAnioCompleto ? 'anio_completo' : 'mensual',
      solicitaBeca: solicitaBeca ? "SÍ" : "NO",
      periodoContable: calc.periodoContable,
      mesesACobrar: calc.mesesACobrar,
      fechaInscripcionRef: calc.fechaInscripcionRef,
      nombre: (document.getElementById('nombre')?.value || '').trim(),
      rut: rutInput,
      fechaNacimiento: document.getElementById('fechaNacimiento')?.value || '',
      email: (document.getElementById('email')?.value || '').trim(),
      montoVoluntario: opcionApad,
      apadrinamientoActivo: calc.tieneApadrinamiento,
      opcionApadrinamiento: calc.tieneApadrinamiento ? opcionApad : '',
      montoMensualApadrinamiento: calc.montoMensualApad,
      plazoApadrinamiento: calc.tieneApadrinamiento ? calc.plazoApad : '',
      totalApadrinamiento: calc.totalApadrinamiento,
      nombreApoderado: (document.getElementById('nombreApoderado')?.value || '').trim(),
      telefonoEmergencia: (document.getElementById('telefonoEmergencia')?.value || '').trim(),
      rutApoderado: rutFirmaAdultoInput,
      salud: (document.getElementById('salud')?.value || '').trim(),
      seguro: (document.getElementById('seguro')?.value || '').trim(),
      enfermedad: (document.getElementById('enfermedad')?.value || '').trim(),
      alergia: (document.getElementById('alergia')?.value || '').trim(),
      medicamentos: (document.getElementById('medicamentos')?.value || '').trim(),
      lesion: (document.getElementById('lesion')?.value || '').trim(),
      consentimientoDeportivo: document.getElementById('consentimientoDeportivo')?.checked ? "SÍ" : "NO",
      consentimientoImagen: document.getElementById('consentimientoImagen')?.checked ? "SÍ" : "NO",
      consentimientoComercial: document.getElementById('consentimientoComercial')?.checked ? "SÍ" : "NO",
      nombreFirmaAdulto: nombreFirmaAdultoInput,
      rutFirmaAdulto: rutFirmaAdultoInput,
      autorizacion: document.getElementById('autorizacion')?.checked ? "SÍ" : "NO"
    };

    textoResumenFinal = construirResumenParaDescarga(datos, calc, null);

    if (API_URL && !API_URL.includes("PEGA_AQUI")) {
      try {
        const res = await llamarAPI("registrarInscripcion", { datos });
        if (res && res.ok === false) {
          throw new Error(res.error || 'No se pudo completar el registro.');
        }

        const resultado = res && res.resultado ? res.resultado : res;
        textoResumenFinal = construirResumenParaDescarga(datos, calc, resultado);

        document.getElementById('encabezadoForm')?.classList.add('hidden');
        formInscripcion.classList.add('hidden');
        document.getElementById('mensajeStatus')?.classList.add('hidden');
        document.getElementById('pantallaAgradecimiento')?.classList.remove('hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) {
        if (mensaje) {
          mensaje.classList.remove('hidden');
          mensaje.style.color = 'red';
          mensaje.textContent = 'Error: ' + (err && err.message ? err.message : 'No se pudo completar el registro.');
        }
        if (btn) btn.disabled = false;
      }
    } else {
      document.getElementById('encabezadoForm')?.classList.add('hidden');
      formInscripcion.classList.add('hidden');
      document.getElementById('mensajeStatus')?.classList.add('hidden');
      document.getElementById('pantallaAgradecimiento')?.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
}
