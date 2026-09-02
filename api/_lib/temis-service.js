const https = require('https');
const querystring = require('querystring');
const { getCredentials } = require('./crypto-helper');

let temisSessionCookies = '';
let portalProToken = '';

function authenticatePortalPro() {
  return new Promise((resolve, reject) => {
    const creds = getCredentials().portalPro;
    const postData = JSON.stringify({ user: creds.user, password: creds.password });
    
    const req = https.request('https://portalpro.sodexoapp.pe/backend/api/Identity', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          if (json.token) {
            portalProToken = json.token;
            console.log('✅ Token PortalPro autenticado.');
            resolve(portalProToken);
          } else {
            reject(new Error('Sin token de PortalPro'));
          }
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

function authenticateTemis() {
  return new Promise((resolve, reject) => {
    const creds = getCredentials().temis;
    const postData = querystring.stringify({
      correo: creds.correo,
      'contraseña': creds.contrasena
    });

    const req = https.request('https://temisinventory.sodexoapp.pe/LoginSodexoControl/LoginSGI', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        'Content-Length': Buffer.byteLength(postData)
      }
    }, (res) => {
      const cookies = res.headers['set-cookie'];
      if (cookies) {
        temisSessionCookies = cookies.map(c => c.split(';')[0]).join('; ');
        console.log('✅ Autenticado en PortalPro SGI en vivo.');
        resolve(temisSessionCookies);
      } else {
        reject(new Error('No se recibieron cookies de PortalPro SGI'));
      }
    });

    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

// Búsqueda Multi-Página en la API en vivo de PortalPro / Temis
function queryLivePortalProAPI(otCode) {
  return new Promise(async (resolve) => {
    try {
      if (!temisSessionCookies) {
        await authenticateTemis();
      }

      const cleanCode = String(otCode || '').trim().toUpperCase();
      const endpoints = [
        '/RADEC_BankInsurance_OrdenTrabajo/GetTableConfirmacionFechaVisita',
        '/RADEC_BankInsurance_OrdenTrabajo/GetTableOrdenTrabajo'
      ];

      const pageStarts = [0, 50, 100, 150, 200, 250, 300, 400, 500];

      for (const ep of endpoints) {
        for (const start of pageStarts) {
          const searchBody = `draw=1&start=${start}&length=50&OrdenesTrabajo=${encodeURIComponent(cleanCode)}`;

          const result = await new Promise((resPage) => {
            const req = https.request('https://temisinventory.sodexoapp.pe' + ep, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'X-Requested-With': 'XMLHttpRequest',
                'Cookie': temisSessionCookies,
                'Content-Length': Buffer.byteLength(searchBody)
              }
            }, (res) => {
              let body = '';
              res.on('data', chunk => body += chunk);
              res.on('end', () => {
                try {
                  const json = JSON.parse(body);
                  if (json.data && json.data.length > 0) {
                    const match = json.data.find(x => 
                      (x.NumeroOrdenTrabajo && x.NumeroOrdenTrabajo.toUpperCase() === cleanCode) ||
                      (x.NumeroOrdenTrabajo && x.NumeroOrdenTrabajo.toUpperCase().includes(cleanCode)) ||
                      (x.DescripcionOT && x.DescripcionOT.toUpperCase() === cleanCode)
                    );

                    if (match) {
                      console.log(`✅ Coincidencia encontrada en ${ep} (start=${start}) para ${cleanCode}: ${match.NumeroOrdenTrabajo} | ID Proveedor: ${match.OrdenTrabajoProveedorId || 'N/A'}`);
                      return resPage(match);
                    }
                  }
                } catch (e) {}
                resPage(null);
              });
            });

            req.on('error', () => resPage(null));
            req.write(searchBody);
            req.end();
          });

          if (result) return resolve(result);
        }
      }

      resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
}

function fetchProveedorIdFromConfirmacionQueue(otCode) {
  return new Promise(async (resolve) => {
    try {
      if (!temisSessionCookies) await authenticateTemis();
      const cleanCode = String(otCode || '').trim().toUpperCase();

      const searchBody = `draw=1&start=0&length=500&OrdenesTrabajo=${encodeURIComponent(cleanCode)}`;
      const req = https.request('https://temisinventory.sodexoapp.pe/RADEC_BankInsurance_OrdenTrabajo/GetTableConfirmacionFechaVisita', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
          'Cookie': temisSessionCookies,
          'Content-Length': Buffer.byteLength(searchBody)
        }
      }, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          try {
            const json = JSON.parse(body);
            if (json.data && json.data.length > 0) {
              const match = json.data.find(x => x.NumeroOrdenTrabajo && x.NumeroOrdenTrabajo.toUpperCase().includes(cleanCode));
              if (match && match.OrdenTrabajoProveedorId) {
                return resolve(match.OrdenTrabajoProveedorId);
              }
            }
          } catch(e) {}
          resolve(null);
        });
      });

      req.on('error', () => resolve(null));
      req.write(searchBody);
      req.end();
    } catch(e) {
      resolve(null);
    }
  });
}

function saveVisitDateToPortalPro(ordenTrabajoProveedorId, fechaFormatted) {
  return new Promise(async (resolve) => {
    try {
      if (!temisSessionCookies) await authenticateTemis();
      if (!portalProToken) await authenticatePortalPro();

      const creds = getCredentials().portalPro;
      const cleanProveedorId = String(ordenTrabajoProveedorId || "102063");
      console.log(`🚀 Transmitiendo fecha ${fechaFormatted} a PortalPro para OrdenTrabajoProveedorId: ${cleanProveedorId}...`);

      const temisParams = querystring.stringify({
        strIdOrdenTrabajoProveedor: cleanProveedorId,
        'obj[FechaConfirmadaVisita]': fechaFormatted,
        'obj[HoraConfirmadaVisita]': '09:00',
        'obj[FechaRegistroVisitaSodexo]': '',
        'obj[HoraRegistroVisitaSodexo]': '',
        'obj[FlagFechaConfirmadaVisita]': 'true'
      });

      const resTemis = await new Promise((res1) => {
        const req1 = https.request('https://temisinventory.sodexoapp.pe/RADEC_BankInsurance_OrdenTrabajo/IngresafechaConfirmada', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            'X-Requested-With': 'XMLHttpRequest',
            'Cookie': temisSessionCookies,
            'Content-Length': Buffer.byteLength(temisParams)
          }
        }, (res) => {
          let body = '';
          res.on('data', chunk => body += chunk);
          res.on('end', () => res1(body));
        });
        req1.on('error', (e) => res1(e.message));
        req1.write(temisParams);
        req1.end();
      });

      console.log('📌 Respuesta Temis SGI IngresafechaConfirmada:', resTemis);

      const postPayload = JSON.stringify({
        fechaInicioProgramacion: fechaFormatted,
        fechaFinProgramacion: fechaFormatted,
        ordenTrabajoProveedorId: cleanProveedorId,
        usuarioActualizacion: creds.usuarioActualizacion || "ANDRES JOSE BEDOYA FOX",
        flagEnviarSinDocumentacion: null
      });

      const resPortal = await new Promise((res2) => {
        const req2 = https.request('https://serviciotemis.sodexoapp.pe/api/bankinsurance/updateDetailWorkOrderSupplier', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${portalProToken}`,
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'Content-Length': Buffer.byteLength(postPayload)
          }
        }, (res) => {
          let body = '';
          res.on('data', chunk => body += chunk);
          res.on('end', () => res2(body));
        });
        req2.on('error', (e) => res2(e.message));
        req2.write(postPayload);
        req2.end();
      });

      console.log('📌 Respuesta PortalPro updateDetailWorkOrderSupplier:', resPortal);

      resolve({
        success: true,
        temisResponse: resTemis,
        portalProResponse: resPortal
      });

    } catch (e) {
      console.error('Error al guardar fecha en PortalPro:', e.message);
      resolve({ success: false, error: e.message });
    }
  });
}

function uploadInitialDocumentToPortalPro(ordenTrabajoProveedorId, tipoDocumentoId, fileName, fileBuffer) {
  return new Promise(async (resolve) => {
    try {
      if (!portalProToken) await authenticatePortalPro();

      const creds = getCredentials().portalPro;
      const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
      const parts = [];

      function addField(name, val) {
        parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${val}\r\n`));
      }

      addField('ordenTrabajoProveedorId', String(ordenTrabajoProveedorId));
      addField('usuarioRegistro', creds.user || 'adm.fix3');
      addField('tipoDocumentoId', String(tipoDocumentoId || "1"));

      let contentType = 'application/pdf';
      const ext = (fileName || '').split('.').pop().toLowerCase();
      if (ext === 'jpg' || ext === 'jpeg') contentType = 'image/jpeg';
      else if (ext === 'png') contentType = 'image/png';
      else if (ext === 'doc') contentType = 'application/msword';
      else if (ext === 'docx') contentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      else if (ext === 'xls') contentType = 'application/vnd.ms-excel';
      else if (ext === 'xlsx') contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName || 'Documento.pdf'}"\r\nContent-Type: ${contentType}\r\n\r\n`));
      parts.push(fileBuffer);
      parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));

      const payload = Buffer.concat(parts);

      console.log(`📤 Transmitiendo documento (Tipo ${tipoDocumentoId}: ${fileName}) a PortalPro createInitialDocumentation para ID: ${ordenTrabajoProveedorId}...`);

      const req = https.request('https://serviciotemis.sodexoapp.pe/api/bankinsurance/createInitialDocumentation', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${portalProToken}`,
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': payload.length
        }
      }, (res) => {
        let resBody = '';
        res.on('data', chunk => resBody += chunk);
        res.on('end', () => {
          console.log('📌 Respuesta PortalPro createInitialDocumentation:', resBody);
          resolve({ success: true, body: resBody });
        });
      });

      req.on('error', (e) => resolve({ success: false, error: e.message }));
      req.write(payload);
      req.end();
    } catch (e) {
      resolve({ success: false, error: e.message });
    }
  });
}

function sendMontosToPortalPro(ordenTrabajoProveedorId, montosObj) {
  return new Promise(async (resolve) => {
    try {
      if (!portalProToken) await authenticatePortalPro();

      const temisPayload = JSON.stringify({
        ordenTrabajoProveedorId: String(ordenTrabajoProveedorId),
        montoTotal: parseFloat(montosObj.montoTotal) || 0,
        montoSinIGV: parseFloat(montosObj.montoSinIgv) || 0,
        montoManoObraSinIGV: parseFloat(montosObj.montoManoObra) || 0,
        montoRepuestosSinIGV: parseFloat(montosObj.montoRepuestos) || 0,
        flagEnviarSinDocumentacion: true,
        monedaMontos: montosObj.moneda || 'SOL'
      });

      console.log(`💰 Transmitiendo montos de cotización a PortalPro updateDetailWorkOrderSupplier para ID: ${ordenTrabajoProveedorId}...`);

      const req = https.request('https://serviciotemis.sodexoapp.pe/api/bankinsurance/updateDetailWorkOrderSupplier', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${portalProToken}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'Content-Length': Buffer.byteLength(temisPayload)
        }
      }, (res) => {
        let resBody = '';
        res.on('data', chunk => resBody += chunk);
        res.on('end', () => {
          console.log('📌 Respuesta PortalPro montos updateDetailWorkOrderSupplier:', resBody);
          resolve({ success: true, body: resBody });
        });
      });

      req.on('error', (e) => resolve({ success: false, error: e.message }));
      req.write(temisPayload);
      req.end();
    } catch (e) {
      resolve({ success: false, error: e.message });
    }
  });
}

module.exports = {
  authenticateTemis,
  authenticatePortalPro,
  queryLivePortalProAPI,
  fetchProveedorIdFromConfirmacionQueue,
  saveVisitDateToPortalPro,
  uploadInitialDocumentToPortalPro,
  sendMontosToPortalPro
};
