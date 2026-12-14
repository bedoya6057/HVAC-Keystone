const { uploadInitialDocumentToPortalPro, uploadFinalDocumentToPortalPro, uploadDocumentToTemis, sendMontosToPortalPro } = require('./_lib/temis-service');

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
    const { ordenTrabajoProveedorId, wo, fileData, fileName, cotizacionData, cotizacionFileName, montos, isSegundaFase } = payload || {};

    const cleanProveedorId = ordenTrabajoProveedorId || "102063";
    let uploadResults = [];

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
      }
    }

    // 3. Montos de cotización en fase 1
    if (!isSegundaFase && montos && montos.montoTotal !== undefined && montos.montoTotal !== '') {
      const montosRes = await sendMontosToPortalPro(cleanProveedorId, montos);
      uploadResults.push({ type: 'montos', res: montosRes });
    }

    const responseMsg = isSegundaFase
      ? `Documentación final enviada exitosamente a PortalPro para la OT ${wo} (pendiente de revisión)`
      : `Informe Inicial, Cotización y Montos enviados exitosamente a PortalPro para la OT ${wo} (pendiente de aprobación)`;

    const nuevoEstado = isSegundaFase ? 'Doc. Final Enviada Pen. Aprob.' : 'Cot. Enviada Pen. Aprob.';

    return res.status(200).json({
      success: true,
      message: responseMsg,
      autoApproved: false,
      results: uploadResults,
      nuevoEstado
    });

  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
};
