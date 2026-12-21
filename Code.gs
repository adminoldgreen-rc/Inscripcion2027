/**
 * Endpoint HTTP POST para recibir peticiones desde GitHub Pages (app.js)
 * Soporta las acciones:
 *  - obtenerTarifas2027
 *  - verificarRutExistente
 *  - registrarInscripcion
 */
function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || "{}");
    const accion = body.accion;

    let respuesta = {};

    if (accion === "obtenerTarifas2027") {
      const data = obtenerTarifas2027();
      respuesta = { ok: true, data: data };

    } else if (accion === "verificarRutExistente") {
      const existe = verificarRutExistente(body.rut);
      respuesta = { ok: true, existe: existe };

    } else if (accion === "registrarInscripcion") {
      const resultado = registrarInscripcion(body.datos);
      respuesta = { ok: true, resultado: resultado };

    } else {
      respuesta = { ok: false, error: "Acción no reconocida: " + accion };
    }

    return ContentService
      .createTextOutput(JSON.stringify(respuesta))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({
        ok: false,
        error: err && err.message ? err.message : String(err)
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
