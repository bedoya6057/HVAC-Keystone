const { uploadInitialDocumentToPortalPro, uploadFinalDocumentToPortalPro, uploadDocumentToTemis, sendMontosToPortalPro, autoApproveDocumentationTemis } = require('./_lib/temis-service');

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
      : 0;
    const isMontoCero = !isSegundaFase && (isNaN(parsedMontoTotal) || parsedMontoTotal === 0);

    // 1. Archivo 1: Informe Inicial (tipo 1) o Informe Final (tipo 3)
    if (fileData && fileName) {
      const cleanBase64 = fileData.replace(/^data:.*?;base64,/, "");
      const fileBuffer = Buffer.from(cleanBase64, 'base64');

      if (isSegundaFase) {
        const docRes1 = await uploadFinalDocumentToPortalPro(cleanProveedorId, "3", fileName, fileBuffer);
        uploadResults.push({ type: 'portalpro_informe_final', res: docRes1 });
        if (!docRes1.success) {
          const temisDoc1 = await uploadDocumentToTemis(cleanProveedorId, fileName, fileBuffer, 'finales');
          uploadResults.push({ type: 'temis_informe_final_fallback', res: temisDoc1 });
        }
      } else {
        const docRes1 = await uploadInitialDocumentToPortalPro(cleanProveedorId, "1", fileName, fileBuffer);
        uploadResults.push({ type: 'portalpro_informe_inicial', res: docRes1 });
        const temisDoc1 = await uploadDocumentToTemis(cleanProveedorId, fileName, fileBuffer, 'iniciales');
        uploadResults.push({ type: 'temis_doc_1', res: temisDoc1 });

        if (isMontoCero) {
          const finalDoc1 = await uploadFinalDocumentToPortalPro(cleanProveedorId, "3", fileName, fileBuffer);
          uploadResults.push({ type: 'portalpro_doc_final_1', res: finalDoc1 });
        }
      }
    }

    // 2. Archivo 2: Cotización (tipo 2) o Acta de Conformidad / Liquidación (tipo 4)
    if (cotizacionData && cotizacionFileName) {
      const cleanBase64Cot = cotizacionData.replace(/^data:.*?;base64,/, "");
      const cotBuffer = Buffer.from(cleanBase64Cot, 'base64');

      if (isSegundaFase) {
        const docRes2 = await uploadFinalDocumentToPortalPro(cleanProveedorId, "4", cotizacionFileName, cotBuffer);
        uploadResults.push({ type: 'portalpro_acta_conformidad', res: docRes2 });
        if (!docRes2.success) {
          const temisDoc2 = await uploadDocumentToTemis(cleanProveedorId, cotizacionFileName, cotBuffer, 'finales');
          uploadResults.push({ type: 'temis_acta_conformidad_fallback', res: temisDoc2 });
        }
      } else {
        const docRes2 = await uploadInitialDocumentToPortalPro(cleanProveedorId, "2", cotizacionFileName, cotBuffer);
        uploadResults.push({ type: 'portalpro_cotizacion', res: docRes2 });
        const temisDoc2 = await uploadDocumentToTemis(cleanProveedorId, cotizacionFileName, cotBuffer, 'iniciales');
        uploadResults.push({ type: 'temis_doc_2', res: temisDoc2 });

        if (isMontoCero) {
          const finalDoc2 = await uploadFinalDocumentToPortalPro(cleanProveedorId, "4", cotizacionFileName, cotBuffer);
          uploadResults.push({ type: 'portalpro_doc_final_2', res: finalDoc2 });
        }
      }
    }

    // 3. Montos de cotización (incluso si es 0.00 en fase 1)
    if (!isSegundaFase && montos && montos.montoTotal !== undefined && montos.montoTotal !== '') {
      const montosRes = await sendMontosToPortalPro(cleanProveedorId, montos);
      uploadResults.push({ type: 'montos', res: montosRes });
    }

    // 4. Autoaprobación y cierre autónomo total en Temis SGI (sin límite de monto)
    const temisApproval = await autoApproveDocumentationTemis(cleanProveedorId, montos, !!isSegundaFase, fechaPrimeraVisita);
    uploadResults.push({ type: 'temis_autoaprobacion', res: temisApproval });

    let responseMsg = '';
    let nuevoEstado = 'Terminado';

    if (isSegundaFase) {
      responseMsg = `Documentación final cargada y validada autónomamente; conformidad otorgada y OT cerrada en estado Validado y Conforme para la OT ${wo}`;
      nuevoEstado = 'Validado y Conforme';
    } else if (isMontoCero) {
      const fechaUsada = (temisApproval && temisApproval.fechaEjecucion) ? temisApproval.fechaEjecucion : (fechaPrimeraVisita || '1ra visita');
      responseMsg = `Cotización con monto 0 detectada: Documentación aprobada y OT cerrada en Validado y Conforme con fecha de ejecución igual a la 1ra visita (${fechaUsada}) para la OT ${wo}`;
      nuevoEstado = 'Validado y Conforme';
    } else {
      responseMsg = `Documentación inicial y cotización aprobadas automáticamente, OT pasada a estado Terminado en Temis para la OT ${wo}`;
      nuevoEstado = 'Terminado';
    }

    return res.status(200).json({
      success: true,
      message: responseMsg,
      autoApproved: true,
      isMontoCero,
      fechaEjecucion: temisApproval ? temisApproval.fechaEjecucion : null,
      results: uploadResults,
      temisApproval,
      nuevoEstado
    });

  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
};
