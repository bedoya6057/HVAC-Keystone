const { uploadInitialDocumentToPortalPro, uploadDocumentToTemis, sendMontosToPortalPro, autoApproveDocumentationTemis } = require('./_lib/temis-service');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method Not Allowed' });
  }

  try {
    const payload = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const { ordenTrabajoProveedorId, wo, fileData, fileName, cotizacionData, cotizacionFileName, montos, isSegundaFase, fechaPrimeraVisita } = payload || {};

    const cleanProveedorId = ordenTrabajoProveedorId || "102063";
    let uploadResults = [];

    const parsedMontoTotal = montos && montos.montoTotal !== undefined && montos.montoTotal !== ''
      ? parseFloat(montos.montoTotal)
      : NaN;
    const moneda = (montos && montos.moneda) ? String(montos.moneda).trim().toUpperCase() : 'SOL';
    const isSoles = moneda === 'SOL' || moneda === 'PEN';
    const isMontoCero = !isSegundaFase && !isNaN(parsedMontoTotal) && parsedMontoTotal === 0;
    const shouldAutoApprove = !!isSegundaFase || (
      !isNaN(parsedMontoTotal) &&
      parsedMontoTotal >= 0 &&
      parsedMontoTotal <= 350 &&
      (isSoles || parsedMontoTotal === 0)
    );

    // 1. Archivo 1: Informe Inicial (tipo 1) o Informe Final (tipo 3)
    if (fileData && fileName) {
      const cleanBase64 = fileData.replace(/^data:.*?;base64,/, "");
      const fileBuffer = Buffer.from(cleanBase64, 'base64');

      const tipoDoc1 = isSegundaFase ? "3" : "1";
      const docRes1 = await uploadInitialDocumentToPortalPro(cleanProveedorId, tipoDoc1, fileName, fileBuffer);
      uploadResults.push({ type: isSegundaFase ? 'portalpro_informe_final' : 'portalpro_informe_inicial', res: docRes1 });

      const temisDoc1 = await uploadDocumentToTemis(cleanProveedorId, fileName, fileBuffer, isSegundaFase ? 'finales' : 'iniciales');
      uploadResults.push({ type: 'temis_doc_1', res: temisDoc1 });

      if (isMontoCero) {
        const temisDocFinal1 = await uploadDocumentToTemis(cleanProveedorId, fileName, fileBuffer, 'finales');
        uploadResults.push({ type: 'temis_doc_final_1', res: temisDocFinal1 });
      }
    }

    // 2. Archivo 2: Cotización (tipo 2) o Acta de Conformidad / Liquidación (tipo 4)
    if (cotizacionData && cotizacionFileName) {
      const cleanBase64Cot = cotizacionData.replace(/^data:.*?;base64,/, "");
      const cotBuffer = Buffer.from(cleanBase64Cot, 'base64');

      const tipoDoc2 = isSegundaFase ? "4" : "2";
      const docRes2 = await uploadInitialDocumentToPortalPro(cleanProveedorId, tipoDoc2, cotizacionFileName, cotBuffer);
      uploadResults.push({ type: isSegundaFase ? 'portalpro_acta_conformidad' : 'portalpro_cotizacion', res: docRes2 });

      const temisDoc2 = await uploadDocumentToTemis(cleanProveedorId, cotizacionFileName, cotBuffer, isSegundaFase ? 'finales' : 'iniciales');
      uploadResults.push({ type: 'temis_doc_2', res: temisDoc2 });

      if (isMontoCero) {
        const temisDocFinal2 = await uploadDocumentToTemis(cleanProveedorId, cotizacionFileName, cotBuffer, 'finales');
        uploadResults.push({ type: 'temis_doc_final_2', res: temisDocFinal2 });
      }
    }

    // 3. Montos de cotización (incluso si es 0.00 en fase 1)
    if (!isSegundaFase && montos && montos.montoTotal !== undefined && montos.montoTotal !== '') {
      const montosRes = await sendMontosToPortalPro(cleanProveedorId, montos);
      uploadResults.push({ type: 'montos', res: montosRes });
    }

    // 4. Autoaprobación autónoma en Temis SGI solo si es 2da fase o cotización de 0 a 350 soles
    let temisApproval = null;
    if (shouldAutoApprove) {
      temisApproval = await autoApproveDocumentationTemis(cleanProveedorId, montos, !!isSegundaFase, fechaPrimeraVisita);
      uploadResults.push({ type: 'temis_autoaprobacion', res: temisApproval });
    } else {
      console.log(`⏭️ OT ${wo}: Monto de cotización (${moneda} ${parsedMontoTotal}) mayor a 350 soles. No se autoaprueba documentación ni cotización.`);
      uploadResults.push({
        type: 'temis_autoaprobacion',
        res: { skipped: true, autoApproved: false, reason: 'Monto mayor a 350 soles' }
      });
    }

    let responseMsg = '';
    let nuevoEstado = 'Terminado';

    if (isSegundaFase) {
      responseMsg = `Documentación final cargada y validada autónomamente; conformidad otorgada y OT pasada a estado Validado y Conforme para la OT ${wo}`;
      nuevoEstado = 'Validado y Conforme';
    } else if (!shouldAutoApprove) {
      const montoTexto = isNaN(parsedMontoTotal) ? '-' : parsedMontoTotal.toFixed(2);
      responseMsg = `Documentación y cotización enviadas para la OT ${wo}. Monto (${moneda} ${montoTexto}) mayor a 350 soles: no se realizó autoaprobación.`;
      nuevoEstado = 'Cot. Enviada Pen. Aprob.';
    } else if (isMontoCero) {
      const fechaUsada = (temisApproval && temisApproval.fechaEjecucion) ? temisApproval.fechaEjecucion : (fechaPrimeraVisita || '1ra visita');
      responseMsg = `Cotización con monto 0 detectada: Documentación aprobada y OT llevada a Validado y Conforme con fecha de ejecución igual a la 1ra visita (${fechaUsada}) para la OT ${wo}`;
      nuevoEstado = 'Validado y Conforme';
    } else {
      responseMsg = `Cotización de 0 a 350 soles detectada (S/ ${parsedMontoTotal.toFixed(2)}): Documentación inicial y cotización autoaprobadas, OT pasada a estado Terminado para la OT ${wo}`;
      nuevoEstado = 'Terminado';
    }

    return res.status(200).json({
      success: true,
      message: responseMsg,
      autoApproved: shouldAutoApprove,
      isMontoCero,
      fechaEjecucion: temisApproval ? temisApproval.fechaEjecucion : null,
      results: uploadResults,
      temisApproval: temisApproval,
      nuevoEstado
    });

  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
};
