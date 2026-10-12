const { saveVisitDateToPortalPro } = require('./_lib/temis-service');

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
    const { wo, fechaVisita, ordenTrabajoProveedorId, isSegundaVisita } = payload || {};

    if (!fechaVisita) {
      return res.status(400).json({ success: false, message: 'La fecha de visita es requerida' });
    }

    let formattedDate = fechaVisita;
    if (fechaVisita.includes('-')) {
      const parts = fechaVisita.split('-');
      formattedDate = `${parts[2]}/${parts[1]}/${parts[0]}`;
    }

    const portalRes = await saveVisitDateToPortalPro(ordenTrabajoProveedorId, formattedDate, wo, !!isSegundaVisita);

    const successMessage = isSegundaVisita
      ? `Fecha de 2da visita ${formattedDate} registrada y autoaprobada exitosamente en Temis para la OT ${wo}`
      : `Fecha ${formattedDate} registrada en PortalPro y autoaprobada exitosamente en Temis para la OT ${wo}`;

    return res.status(200).json({
      success: true,
      message: successMessage,
      isSegundaVisita: !!isSegundaVisita,
      portalProResponse: portalRes
    });
  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
};
