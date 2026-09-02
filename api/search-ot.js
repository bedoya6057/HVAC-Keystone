const { queryLivePortalProAPI, fetchProveedorIdFromConfirmacionQueue } = require('./_lib/temis-service');

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const query = req.query ? (req.query.query || '') : '';
  const q = String(query).trim().toUpperCase();

  if (!q) {
    return res.status(400).json({ success: false, message: 'Ingrese un número de OT' });
  }

  try {
    const foundItem = await queryLivePortalProAPI(q);

    if (foundItem) {
      let realProveedorId = foundItem.OrdenTrabajoProveedorId;
      if (!realProveedorId) {
        realProveedorId = await fetchProveedorIdFromConfirmacionQueue(foundItem.NumeroOrdenTrabajo || q);
      }
      if (!realProveedorId) {
        realProveedorId = "102063"; // Fallback safety ID
      }

      const cecoCode = foundItem.CentroCosto || '-';
      const agenciaName = foundItem.Agencia || foundItem.NombreAgencia || foundItem.CentroCosto || '-';
      const bancoName = foundItem.Banco || foundItem.Cliente || foundItem.Operacion || '-';

      const fechaProgramacionRegistrada = foundItem.FechaHoraConfirmadaVisita ||
                                         foundItem.FechaHoraRegistroVisitaSodexo ||
                                         foundItem.FechaConfirmadaVisita || 
                                         foundItem.FechaInicioProgramacion || 
                                         foundItem.FechaRegistroVisita || 
                                         foundItem.FechaAtencion || 
                                         '-';

      const estadoPropioTemis = foundItem.Estado || 
                                foundItem.EstadoTemis || 
                                foundItem.EstadoOT || 
                                '-';

      const subEstadoTemis = foundItem.Subestado || 
                             foundItem.SubEstadoOT || 
                             '';

      let estadoTemisTexto = estadoPropioTemis;
      if (subEstadoTemis && subEstadoTemis.trim() && subEstadoTemis.toLowerCase() !== estadoPropioTemis.toLowerCase()) {
        estadoTemisTexto = `${estadoPropioTemis} (${subEstadoTemis})`;
      }

      const mappedRecord = {
        wo: foundItem.NumeroOrdenTrabajo || q,
        ordenTrabajoId: foundItem.OrdenTrabajoId,
        ordenTrabajoProveedorId: realProveedorId,
        ceco: cecoCode,
        familia: foundItem.Familia || foundItem.Subfamilia || '-',
        banco: bancoName,
        agencia: agenciaName,
        fechaMaxAtencion: foundItem.FechaMaximoAtencion || foundItem.FechaMaximaAtencion || foundItem.FechaRegistro || '-',
        detalle: foundItem.Detalle || foundItem.DescripcionOT || '-',
        estado: estadoTemisTexto,
        subEstado: subEstadoTemis || '-',
        fechaAsignacion: foundItem.FechaAsignacionProveedor || foundItem.FechaRegistro || '-',
        fechas: fechaProgramacionRegistrada,
        prioridad: (foundItem.Prioridad === '3' || foundItem.Prioridad === '16' || foundItem.PrioridadMaximo === '16') ? 'Alta' : 'Media',
        responsable: foundItem.UsuarioResponsable || foundItem.UsuarioCreador || 'Sodexo FIX'
      };

      return res.status(200).json({
        success: true,
        source: 'API Oficial PortalPro Sodexo',
        data: mappedRecord
      });
    } else {
      return res.status(200).json({
        success: false,
        message: `La Orden de Trabajo "${q}" no existe en el sistema oficial de PortalPro.`
      });
    }
  } catch (err) {
    console.error("Error consultando la API en vivo de PortalPro:", err);
    return res.status(500).json({
      success: false,
      message: "Error de conexión con el servidor de PortalPro"
    });
  }
};
