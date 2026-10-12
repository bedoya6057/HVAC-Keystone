const { uploadInitialDocumentToPortalPro, sendMontosToPortalPro, autoApproveDocumentationTemis } = require('./_lib/temis-service');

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

    // 1. Archivo 1: Informe Inicial (tipo 1)
    if (fileData && fileName) {
      const cleanBase64 = fileData.replace(/^data:.*?;base64,/, "");
      const fileBuffer = Buffer.from(cleanBase64, 'base64');

      const docRes1 = await uploadInitialDocumentToPortalPro(cleanProveedorId, "1", fileName, fileBuffer);
      uploadResults.push({ type: 'informe_inicial', res: docRes1 });
    }

    // 2. Archivo 2: Cotización (tipo 2)
    if (cotizacionData && cotizacionFileName) {
      const cleanBase64Cot = cotizacionData.replace(/^data:.*?;base64,/, "");
      const cotBuffer = Buffer.from(cleanBase64Cot, 'base64');

      const docRes2 = await uploadInitialDocumentToPortalPro(cleanProveedorId, "2", cotizacionFileName, cotBuffer);
      uploadResults.push({ type: 'cotizacion', res: docRes2 });
    }

    // 3. Montos de cotización
    if (montos && montos.montoTotal) {
      const montosRes = await sendMontosToPortalPro(cleanProveedorId, montos);
      uploadResults.push({ type: 'montos', res: montosRes });
    }

    // 4. Autoaprobación automática en Temis SGI
    const temisApproval = await autoApproveDocumentationTemis(cleanProveedorId, montos, isSegundaFase);
    uploadResults.push({ type: 'temis_autoaprobacion', res: temisApproval });

    return res.status(200).json({
      success: true,
      message: `Documentación aprobada y OT pasada a estado Terminado exitosamente en Temis para la OT ${wo}`,
      results: uploadResults,
      temisApproval: temisApproval,
      nuevoEstado: 'Terminado'
    });

  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
};
