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
    const { ordenTrabajoProveedorId, wo, fileData, fileName, cotizacionData, cotizacionFileName, montos, isSegundaFase } = payload || {};

    const cleanProveedorId = ordenTrabajoProveedorId || "102063";
    let uploadResults = [];

    // 1. Archivo 1: Informe Inicial (tipo 1) o Informe Final (tipo 3)
    if (fileData && fileName) {
      const cleanBase64 = fileData.replace(/^data:.*?;base64,/, "");
      const fileBuffer = Buffer.from(cleanBase64, 'base64');

      const tipoDoc1 = isSegundaFase ? "3" : "1";
      const docRes1 = await uploadInitialDocumentToPortalPro(cleanProveedorId, tipoDoc1, fileName, fileBuffer);
      uploadResults.push({ type: isSegundaFase ? 'portalpro_informe_final' : 'portalpro_informe_inicial', res: docRes1 });

      if (isSegundaFase) {
        const temisDoc1 = await uploadDocumentToTemis(cleanProveedorId, fileName, fileBuffer, 'finales');
        uploadResults.push({ type: 'temis_informe_final', res: temisDoc1 });
      }
    }

    // 2. Archivo 2: Cotización (tipo 2) o Acta de Conformidad / Liquidación (tipo 4)
    if (cotizacionData && cotizacionFileName) {
      const cleanBase64Cot = cotizacionData.replace(/^data:.*?;base64,/, "");
      const cotBuffer = Buffer.from(cleanBase64Cot, 'base64');

      const tipoDoc2 = isSegundaFase ? "4" : "2";
      const docRes2 = await uploadInitialDocumentToPortalPro(cleanProveedorId, tipoDoc2, cotizacionFileName, cotBuffer);
      uploadResults.push({ type: isSegundaFase ? 'portalpro_acta_conformidad' : 'portalpro_cotizacion', res: docRes2 });

      if (isSegundaFase) {
        const temisDoc2 = await uploadDocumentToTemis(cleanProveedorId, cotizacionFileName, cotBuffer, 'finales');
        uploadResults.push({ type: 'temis_acta_conformidad', res: temisDoc2 });
      }
    }

    // 3. Montos de cotización (solo en fase 1 si vienen datos)
    if (!isSegundaFase && montos && montos.montoTotal) {
      const montosRes = await sendMontosToPortalPro(cleanProveedorId, montos);
      uploadResults.push({ type: 'montos', res: montosRes });
    }

    // 4. Autoaprobación autónoma en Temis SGI
    const temisApproval = await autoApproveDocumentationTemis(cleanProveedorId, montos, !!isSegundaFase);
    uploadResults.push({ type: 'temis_autoaprobacion', res: temisApproval });

    const responseMsg = isSegundaFase
      ? `Documentación final cargada y validada autónomamente; conformidad otorgada y OT pasada a estado Validado y Conforme para la OT ${wo}`
      : `Documentación inicial y cotización aprobadas, OT pasada a estado Terminado exitosamente en Temis para la OT ${wo}`;

    return res.status(200).json({
      success: true,
      message: responseMsg,
      results: uploadResults,
      temisApproval: temisApproval,
      nuevoEstado: isSegundaFase ? 'Validado y Conforme' : 'Terminado'
    });

  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
};
