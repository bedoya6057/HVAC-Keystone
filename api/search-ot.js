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

      function cleanVal(val) {
        if (val === null || val === undefined) return '';
        const s = String(val).trim();
        return s === '-' ? '' : s;
      }

      const cecoCode = cleanVal(foundItem.CentroCosto) || '-';
      const agenciaName = cleanVal(foundItem.Agencia) || cleanVal(foundItem.NombreAgencia) || cleanVal(foundItem.CentroCosto) || '-';
      const bancoName = cleanVal(foundItem.Banco) || cleanVal(foundItem.Cliente) || cleanVal(foundItem.Operacion) || '-';

      const fechaPrimeraVisita =
        cleanVal(foundItem.FechaConfirmadaVisita) ||
        cleanVal(foundItem.FechaHoraConfirmadaVisita) ||
        cleanVal(foundItem.FechaRegistroVisita) ||
        cleanVal(foundItem.FechaHoraRegistroVisita) ||
        cleanVal(foundItem.FechaRegistroVisitaSodexo) ||
        cleanVal(foundItem.FechaHoraRegistroVisitaSodexo) ||
        cleanVal(foundItem.FechaInicioProgramacion) ||
        cleanVal(foundItem.FechaAtencion);

      const fechaProgramacion = cleanVal(foundItem.FechaInicioProgramacion);
      const fechaEjecucion = cleanVal(foundItem.FechaInicioEjecucion);
      const fechaAprobacion = cleanVal(foundItem.FechaHoraAprobacion);

      const fechaProgramacionRegistrada = fechaEjecucion || fechaProgramacion || fechaPrimeraVisita || '-';

      const estadoPropioTemis = cleanVal(foundItem.Estado) ||
                                cleanVal(foundItem.EstadoTemis) ||
                                cleanVal(foundItem.EstadoOT) ||
                                '-';

      const subEstadoTemis = cleanVal(foundItem.Subestado) ||
                             cleanVal(foundItem.SubEstadoOT) ||
                             '';

      let estadoTemisTexto = estadoPropioTemis;
      if (subEstadoTemis && subEstadoTemis.toLowerCase() !== estadoPropioTemis.toLowerCase()) {
        estadoTemisTexto = `${estadoPropioTemis} (${subEstadoTemis})`;
      }

      const mappedRecord = {
        wo: cleanVal(foundItem.NumeroOrdenTrabajo) || q,
        ordenTrabajoId: foundItem.OrdenTrabajoId,
        ordenTrabajoProveedorId: realProveedorId,
        ceco: cecoCode,
        familia: cleanVal(foundItem.Familia) || cleanVal(foundItem.Subfamilia) || '-',
        banco: bancoName,
        agencia: agenciaName,
        fechaMaxAtencion: cleanVal(foundItem.FechaMaximoAtencion) || cleanVal(foundItem.FechaMaximaAtencion) || cleanVal(foundItem.FechaRegistro) || '-',
        detalle: cleanVal(foundItem.Detalle) || cleanVal(foundItem.DescripcionOT) || '-',
        estado: estadoTemisTexto,
        estadoBase: estadoPropioTemis,
        estadoId: cleanVal(foundItem.EstadoId),
        subEstado: subEstadoTemis || '-',
        subEstadoId: cleanVal(foundItem.SubestadoId),
        fechaAsignacion: cleanVal(foundItem.FechaAsignacionProveedor) || cleanVal(foundItem.FechaRegistro) || '-',
        fechas: fechaProgramacionRegistrada,
        fechaProgramacion: fechaProgramacion || fechaPrimeraVisita || '',
        fechaEjecucion: fechaEjecucion || '',
        fechaAprobacion: fechaAprobacion || '',
        prioridad: (foundItem.Prioridad === '3' || foundItem.Prioridad === '16' || foundItem.PrioridadMaximo === '16') ? 'Alta' : 'Media',
        responsable: cleanVal(foundItem.UsuarioResponsable) || cleanVal(foundItem.UsuarioCreador) || 'Sodexo FIX'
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
