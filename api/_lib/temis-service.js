const https = require('https');
const querystring = require('querystring');
const { getCredentials } = require('./crypto-helper');

let temisSessionCookies = '';
let portalProToken = '';
let portalProProveedorId = '';

function authenticatePortalPro() {
  return new Promise((resolve, reject) => {
    const creds = getCredentials().portalPro;
    const postData = JSON.stringify({ user: creds.user, password: creds.password });
    
    const req = https.request('https://portalpro.sodexoapp.pe/backend/api/Identity', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      },
      timeout: 10000
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          if (json.token) {
            portalProToken = json.token;
            portalProProveedorId = json.proveedorId || '';
            console.log('✅ Token PortalPro autenticado. ProveedorId:', portalProProveedorId);
            resolve({ token: portalProToken, proveedorId: portalProProveedorId });
          } else {
            reject(new Error('Sin token de PortalPro'));
          }
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Timeout PortalPro Identity')); });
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
      },
      timeout: 15000
    }, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        const cookies = res.headers['set-cookie'];
        if (!cookies || cookies.length === 0) {
          return reject(new Error('No se recibieron cookies de Temis LoginSGI'));
        }

        let cookieHeader = cookies.map(c => c.split(';')[0]).join('; ');

        try {
          let loginData = JSON.parse(body);
          if (Array.isArray(loginData)) loginData = loginData[0];

          if (loginData && loginData.Nombres) {
            const authPayload = JSON.stringify({
              correo: creds.correo,
              contraseña: creds.contrasena,
              usuario: `${loginData.Nombres || ''} ${loginData.apellido_paterno || ''}`.trim(),
              strTipoUsuario: loginData.strTipoUsuario,
              Cod_matricula: loginData.Cod_Matricula,
              strCentroCostoAsignado: loginData.centro_costo,
              strDescripcionCentroCosto: loginData.DescripcionCentroCosto
            });

            const reqAuth = https.request('https://temisinventory.sodexoapp.pe/auth/login', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Cookie': cookieHeader,
                'Content-Length': Buffer.byteLength(authPayload)
              },
              timeout: 15000
            }, (resAuth) => {
              const extraCookies = resAuth.headers['set-cookie'];
              if (extraCookies) {
                const newCookies = extraCookies.map(c => c.split(';')[0]);
                cookieHeader += '; ' + newCookies.join('; ');
              }
              temisSessionCookies = cookieHeader;
              console.log('✅ Sesión Temis SGI autenticada y autorizada en vivo.');
              resolve(temisSessionCookies);
            });

            reqAuth.on('error', (errAuth) => {
              console.warn('Aviso auth/login Temis:', errAuth.message);
              temisSessionCookies = cookieHeader;
              resolve(temisSessionCookies);
            });
            reqAuth.on('timeout', () => {
              reqAuth.destroy();
              temisSessionCookies = cookieHeader;
              resolve(temisSessionCookies);
            });
            reqAuth.write(authPayload);
            reqAuth.end();
            return;
          }
        } catch (e) {
          console.warn('Aviso parseando loginData de Temis:', e.message);
        }

        temisSessionCookies = cookieHeader;
        console.log('✅ Autenticado en PortalPro SGI en vivo.');
        resolve(temisSessionCookies);
      });
    });

    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Timeout Temis Login')); });
    req.write(postData);
    req.end();
  });
}

// 1. BÚSQUEDA OFICIAL Y DIRECTA EN PORTALPRO API (getAllWorkOrders)
function searchWorkOrderPortalProAPI(cleanCode) {
  return new Promise(async (resolve) => {
    try {
      if (!portalProToken) {
        await authenticatePortalPro();
      }

      const queryParams = new URLSearchParams({
        numeroPagina: '1',
        proveedorId: portalProProveedorId || '',
        numeroOrdenTrabajo: cleanCode
      }).toString();

      const req = https.request('https://serviciotemis.sodexoapp.pe/api/bankinsurance/getAllWorkOrders?' + queryParams, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${portalProToken}`,
          'Accept': 'application/json'
        },
        timeout: 10000
      }, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          try {
            const json = JSON.parse(body);
            const list = json && json.ListarOrdenesTrabajoResult && json.ListarOrdenesTrabajoResult.data
              ? json.ListarOrdenesTrabajoResult.data.ordenesTrabajo || []
              : [];

            if (list.length > 0) {
              const match = list.find(x => 
                (x.NumeroOrdenTrabajo && x.NumeroOrdenTrabajo.toUpperCase() === cleanCode) ||
                (x.NumeroOrdenTrabajo && x.NumeroOrdenTrabajo.toUpperCase().includes(cleanCode))
              ) || list[0];

              console.log(`✅ OT encontrada en PortalPro API: ${match.NumeroOrdenTrabajo} | ProveedorId: ${match.OrdenTrabajoProveedorId}`);
              return resolve(match);
            }
          } catch (e) {}
          resolve(null);
        });
      });

      req.on('error', () => resolve(null));
      req.on('timeout', () => { req.destroy(); resolve(null); });
      req.end();
    } catch (e) {
      resolve(null);
    }
  });
}

// 2. BÚSQUEDA FALLBACK EN TEMIS SGI
function queryEndpointTemis(ep, cleanCode) {
  return new Promise((resolve) => {
    const searchBody = `draw=1&start=0&length=100&OrdenesTrabajo=${encodeURIComponent(cleanCode)}`;
    const req = https.request('https://temisinventory.sodexoapp.pe' + ep, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        'Cookie': temisSessionCookies,
        'Content-Length': Buffer.byteLength(searchBody)
      },
      timeout: 8000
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

            if (match) return resolve(match);
          }
        } catch (e) {}
        resolve(null);
      });
    });

    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.write(searchBody);
    req.end();
  });
}

async function queryLivePortalProAPI(otCode) {
  const cleanCode = String(otCode || '').trim().toUpperCase();
  if (!cleanCode) return null;

  // Paso 1: Búsqueda oficial en PortalPro API
  const officialMatch = await searchWorkOrderPortalProAPI(cleanCode);
  if (officialMatch) {
    return officialMatch;
  }

  // Paso 2: Fallback en Temis SGI
  try {
    if (!temisSessionCookies) await authenticateTemis();
    const temisEndpoints = [
      '/RADEC_BankInsurance_OrdenTrabajo/GetTableConfirmacionFechaVisita',
      '/RADEC_BankInsurance_OrdenTrabajo/GetTableOrdenTrabajo'
    ];

    const results = await Promise.all(
      temisEndpoints.map(ep => queryEndpointTemis(ep, cleanCode))
    );

    return results.find(r => r !== null) || null;
  } catch (e) {
    return null;
  }
}

function fetchProveedorIdFromConfirmacionQueue(otCode) {
  return new Promise(async (resolve) => {
    try {
      if (!temisSessionCookies) await authenticateTemis();
      const cleanCode = String(otCode || '').trim().toUpperCase();

      const searchBody = `draw=1&start=0&length=50&NumOT=${encodeURIComponent(cleanCode)}&Ticket=${encodeURIComponent(cleanCode)}&OrdenesTrabajo=${encodeURIComponent(cleanCode)}`;
      const req = https.request('https://temisinventory.sodexoapp.pe/RADEC_BankInsurance_OrdenTrabajo/GetTableConfirmacionFechaVisita', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
          'Cookie': temisSessionCookies,
          'Content-Length': Buffer.byteLength(searchBody)
        },
        timeout: 15000
      }, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          try {
            const json = JSON.parse(body);
            if (json.data && json.data.length > 0) {
              const match = json.data.find(x => 
                (x.NumeroOrdenTrabajo && x.NumeroOrdenTrabajo.toUpperCase().includes(cleanCode)) ||
                (x.DescripcionOT && x.DescripcionOT.toUpperCase().includes(cleanCode))
              );
              if (match && match.OrdenTrabajoProveedorId) {
                return resolve(match.OrdenTrabajoProveedorId);
              }
            }
          } catch(e) {}
          resolve(null);
        });
      });

      req.on('error', () => resolve(null));
      req.on('timeout', () => { req.destroy(); resolve(null); });
      req.write(searchBody);
      req.end();
    } catch(e) {
      resolve(null);
    }
  });
}

function saveVisitDateToPortalPro(ordenTrabajoProveedorId, fechaFormatted, otCode, isSegundaVisita = false) {
  return new Promise(async (resolve) => {
    try {
      if (!temisSessionCookies) await authenticateTemis();
      if (!portalProToken) await authenticatePortalPro();

      const creds = getCredentials().portalPro;
      let cleanProveedorId = String(ordenTrabajoProveedorId || '').trim();

      // Si el proveedorId es vacío o fallback, buscarlo en Temis por el código de la OT
      if (!cleanProveedorId || cleanProveedorId === "102063" || cleanProveedorId === "-") {
        if (otCode) {
          const resolvedId = await fetchProveedorIdFromConfirmacionQueue(otCode);
          if (resolvedId) {
            cleanProveedorId = String(resolvedId);
          }
        }
      }
      if (!cleanProveedorId) cleanProveedorId = "102063";

      console.log(`🚀 Transmitiendo y autoaprobando fecha (${isSegundaVisita ? '2da Visita / Ejecución' : '1ra Visita'}) ${fechaFormatted} en PortalPro y Temis para ID: ${cleanProveedorId}...`);

      const temisParams = querystring.stringify({
        strIdOrdenTrabajoProveedor: cleanProveedorId,
        'obj[FechaConfirmadaVisita]': fechaFormatted,
        'obj[HoraConfirmadaVisita]': '09:00:00',
        'obj[FechaRegistroVisitaSodexo]': '',
        'obj[HoraRegistroVisitaSodexo]': '',
        'obj[FlagFechaConfirmadaVisita]': 'true'
      });

      function executePostTemis(ep, postData, cookies) {
        return new Promise((res1) => {
          const req1 = https.request('https://temisinventory.sodexoapp.pe' + ep, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
              'X-Requested-With': 'XMLHttpRequest',
              'Cookie': cookies,
              'Content-Length': Buffer.byteLength(postData)
            },
            timeout: 30000
          }, (res) => {
            let body = '';
            res.on('data', chunk => body += chunk);
            res.on('end', () => res1({ statusCode: res.statusCode, body }));
          });
          req1.on('error', (e) => res1({ error: e.message }));
          req1.on('timeout', () => { req1.destroy(); res1({ error: 'Timeout Temis' }); });
          req1.write(postData);
          req1.end();
        });
      }

      let resTemisObj = await executePostTemis('/RADEC_BankInsurance_OrdenTrabajo/IngresafechaConfirmada', temisParams, temisSessionCookies);
      if (resTemisObj.statusCode === 302 || (resTemisObj.body && (resTemisObj.body.includes('LoginSGI') || resTemisObj.body.includes('Object moved')))) {
        console.log('🔄 Re-autenticando en Temis SGI para autoaprobación de fecha...');
        await authenticateTemis();
        resTemisObj = await executePostTemis('/RADEC_BankInsurance_OrdenTrabajo/IngresafechaConfirmada', temisParams, temisSessionCookies);
      }

      console.log('📌 Respuesta Temis SGI IngresafechaConfirmada (Autoaprobada):', resTemisObj.body || resTemisObj.statusCode);

      let resTemisEjecObj = null;
      if (isSegundaVisita) {
        const ejecParams = querystring.stringify({
          strIdOrdenTrabajoProveedor: cleanProveedorId,
          'obj[FechaInicioEjecucion]': fechaFormatted,
          'obj[FechaFinEjecucion]': fechaFormatted,
          'obj[HoraInicioEjecucion]': '09:00:00',
          'obj[HoraFinEjecucion]': '18:00:00',
          'obj[FlagFechaEjecucion]': 'true'
        });
        resTemisEjecObj = await executePostTemis('/RADEC_BankInsurance_OrdenTrabajo/IngresafechaEjecucion', ejecParams, temisSessionCookies);
        if (resTemisEjecObj.statusCode === 302 || (resTemisEjecObj.body && (resTemisEjecObj.body.includes('LoginSGI') || resTemisEjecObj.body.includes('Object moved')))) {
          await authenticateTemis();
          resTemisEjecObj = await executePostTemis('/RADEC_BankInsurance_OrdenTrabajo/IngresafechaEjecucion', ejecParams, temisSessionCookies);
        }
        console.log('📌 Respuesta Temis SGI IngresafechaEjecucion (2da Visita Autoaprobada):', resTemisEjecObj.body || resTemisEjecObj.statusCode);
      }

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
          },
          timeout: 20000
        }, (res) => {
          let body = '';
          res.on('data', chunk => body += chunk);
          res.on('end', () => res2(body));
        });
        req2.on('error', (e) => res2(e.message));
        req2.on('timeout', () => { req2.destroy(); res2('Timeout PortalPro'); });
        req2.write(postPayload);
        req2.end();
      });

      console.log('📌 Respuesta PortalPro updateDetailWorkOrderSupplier:', resPortal);

      resolve({
        success: true,
        temisResponse: resTemisObj.body || resTemisObj.statusCode,
        temisEjecResponse: resTemisEjecObj ? (resTemisEjecObj.body || resTemisEjecObj.statusCode) : null,
        portalProResponse: resPortal
      });

    } catch (e) {
      console.error('Error al guardar y autoaprobar fecha en PortalPro/Temis:', e.message);
      resolve({ success: false, error: e.message });
    }
  });
}

function uploadDocumentToTemis(ordenTrabajoProveedorId, fileName, fileBuffer, tipo = 'finales') {
  return new Promise(async (resolve) => {
    try {
      if (!temisSessionCookies) await authenticateTemis();
      const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
      const parts = [];

      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="strIdOrdenTrabajoProveedor"\r\n\r\n${ordenTrabajoProveedorId}\r\n`));

      let contentType = 'application/pdf';
      const ext = (fileName || '').split('.').pop().toLowerCase();
      if (ext === 'jpg' || ext === 'jpeg') contentType = 'image/jpeg';
      else if (ext === 'png') contentType = 'image/png';
      else if (ext === 'doc') contentType = 'application/msword';
      else if (ext === 'docx') contentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      else if (ext === 'xls') contentType = 'application/vnd.ms-excel';
      else if (ext === 'xlsx') contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="archivosAdjuntos"; filename="${fileName || 'Documento.pdf'}"\r\nContent-Type: ${contentType}\r\n\r\n`));
      parts.push(fileBuffer);
      parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));

      const payload = Buffer.concat(parts);
      const ep = tipo === 'finales'
        ? '/RADEC_BankInsurance_OrdenTrabajo/InsertDocumentacionFinal'
        : '/RADEC_BankInsurance_OrdenTrabajo/InsertDocumentacionInicial';

      console.log(`📤 Subiendo documento directamente a Temis SGI (${ep}): ${fileName} para ProveedorId: ${ordenTrabajoProveedorId}...`);

      function sendUpload(cookies) {
        return new Promise((resUp) => {
          const req = https.request('https://temisinventory.sodexoapp.pe' + ep, {
            method: 'POST',
            headers: {
              'Cookie': cookies,
              'Content-Type': `multipart/form-data; boundary=${boundary}`,
              'Content-Length': payload.length,
              'X-Requested-With': 'XMLHttpRequest'
            },
            timeout: 30000
          }, (res) => {
            let body = '';
            res.on('data', chunk => body += chunk);
            res.on('end', () => resUp({ statusCode: res.statusCode, body }));
          });
          req.on('error', e => resUp({ error: e.message }));
          req.on('timeout', () => { req.destroy(); resUp({ error: 'Timeout en Temis subiendo archivo' }); });
          req.write(payload);
          req.end();
        });
      }

      let upRes = await sendUpload(temisSessionCookies);
      if (upRes.statusCode === 302 || (upRes.body && (upRes.body.includes('LoginSGI') || upRes.body.includes('Object moved')))) {
        console.log('🔄 Re-autenticando en Temis SGI para subida de archivo...');
        await authenticateTemis();
        upRes = await sendUpload(temisSessionCookies);
      }

      if (upRes.error) {
        return resolve({ success: false, error: upRes.error });
      }
      console.log(`📌 Respuesta Temis ${ep}:`, upRes.body);
      resolve({ success: true, body: upRes.body });
    } catch (e) {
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
      addField('usuarioRegistro', creds.user || 'adm.hvac2');
      addField('tipoDocumentoId', String(tipoDocumentoId || "1"));

      let contentType = 'application/pdf';
      const ext = (fileName || '').split('.').pop().toLowerCase();
      if (ext === 'jpg' || ext === 'jpeg') contentType = 'image/jpeg';
      else if (ext === 'png') contentType = 'image/png';
      else if (ext === 'doc') contentType = 'application/msword';
      else if (ext === 'docx') contentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      else if (ext === 'xls') contentType = 'application/vnd.ms-excel';
      else if (ext === 'xlsx') contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="archivos[]"; filename="${fileName || 'Documento.pdf'}"\r\nContent-Type: ${contentType}\r\n\r\n`));
      parts.push(fileBuffer);
      parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));

      const payload = Buffer.concat(parts);

      console.log(`📤 Transmitiendo documento inicial (Tipo ${tipoDocumentoId}: ${fileName}) a PortalPro para ID: ${ordenTrabajoProveedorId}...`);

      const req = https.request('https://serviciotemis.sodexoapp.pe/api/bankinsurance/createInitialDocumentation', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${portalProToken}`,
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': payload.length
        },
        timeout: 20000
      }, (res) => {
        let resBody = '';
        res.on('data', chunk => resBody += chunk);
        res.on('end', () => {
          console.log('📌 Respuesta PortalPro createInitialDocumentation:', resBody);
          resolve({ success: true, body: resBody });
        });
      });

      req.on('error', (e) => resolve({ success: false, error: e.message }));
      req.on('timeout', () => { req.destroy(); resolve({ success: false, error: 'Timeout subiendo documento' }); });
      req.write(payload);
      req.end();
    } catch (e) {
      resolve({ success: false, error: e.message });
    }
  });
}

function uploadFinalDocumentToPortalPro(ordenTrabajoProveedorId, tipoDocumentoId, fileName, fileBuffer) {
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
      addField('usuarioRegistro', creds.user || 'adm.hvac2');
      addField('tipoDocumentoId', String(tipoDocumentoId || "3"));

      let contentType = 'application/pdf';
      const ext = (fileName || '').split('.').pop().toLowerCase();
      if (ext === 'jpg' || ext === 'jpeg') contentType = 'image/jpeg';
      else if (ext === 'png') contentType = 'image/png';
      else if (ext === 'doc') contentType = 'application/msword';
      else if (ext === 'docx') contentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      else if (ext === 'xls') contentType = 'application/vnd.ms-excel';
      else if (ext === 'xlsx') contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="archivos[]"; filename="${fileName || 'DocumentoFinal.pdf'}"\r\nContent-Type: ${contentType}\r\n\r\n`));
      parts.push(fileBuffer);
      parts.push(Buffer.from(`\r\n--${boundary}--\r\n`));

      const payload = Buffer.concat(parts);

      console.log(`📤 Transmitiendo documento final (Tipo ${tipoDocumentoId}: ${fileName}) a PortalPro createFinalDocumentation para ID: ${ordenTrabajoProveedorId}...`);

      const req = https.request('https://serviciotemis.sodexoapp.pe/api/bankinsurance/createFinalDocumentation', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${portalProToken}`,
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': payload.length
        },
        timeout: 20000
      }, (res) => {
        let resBody = '';
        res.on('data', chunk => resBody += chunk);
        res.on('end', () => {
          console.log('📌 Respuesta PortalPro createFinalDocumentation:', resBody);
          let hasApiError = false;
          try {
            const parsed = JSON.parse(resBody);
            if (parsed && parsed.error) hasApiError = true;
          } catch (e) {}
          resolve({ success: !hasApiError, body: resBody });
        });
      });

      req.on('error', (e) => resolve({ success: false, error: e.message }));
      req.on('timeout', () => { req.destroy(); resolve({ success: false, error: 'Timeout subiendo documento final' }); });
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

      console.log(`💰 Transmitiendo montos a PortalPro para ID: ${ordenTrabajoProveedorId}...`);

      const req = https.request('https://serviciotemis.sodexoapp.pe/api/bankinsurance/updateDetailWorkOrderSupplier', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${portalProToken}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'Content-Length': Buffer.byteLength(temisPayload)
        },
        timeout: 12000
      }, (res) => {
        let resBody = '';
        res.on('data', chunk => resBody += chunk);
        res.on('end', () => {
          console.log('📌 Respuesta PortalPro montos:', resBody);
          resolve({ success: true, body: resBody });
        });
      });

      req.on('error', (e) => resolve({ success: false, error: e.message }));
      req.on('timeout', () => { req.destroy(); resolve({ success: false, error: 'Timeout enviando montos' }); });
      req.write(temisPayload);
      req.end();
    } catch (e) {
      resolve({ success: false, error: e.message });
    }
  });
}

function autoApproveDocumentationTemis(ordenTrabajoProveedorId, montos, isFinal = false, fechaPrimeraVisita = '') {
  return new Promise(async (resolve) => {
    try {
      if (!temisSessionCookies) await authenticateTemis();

      const cleanProveedorId = String(ordenTrabajoProveedorId || '').trim();
      if (!cleanProveedorId || cleanProveedorId === '102063') {
        return resolve({ success: false, message: 'ID de proveedor inválido' });
      }

      console.log(`🚀 Iniciando autoaprobación total (${isFinal ? 'FINAL / CIERRE' : 'INICIAL Y COTIZACIÓN'}) en Temis SGI para ID: ${cleanProveedorId}...`);

      function rawPostTemis(ep, params, cookies) {
        return new Promise((res1) => {
          const data = querystring.stringify(params);
          const req = https.request('https://temisinventory.sodexoapp.pe' + ep, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
              'X-Requested-With': 'XMLHttpRequest',
              'Cookie': cookies,
              'Content-Length': Buffer.byteLength(data)
            },
            timeout: 25000
          }, (res) => {
            let body = '';
            res.on('data', chunk => body += chunk);
            res.on('end', () => {
              try {
                res1({ status: res.statusCode, data: JSON.parse(body), raw: body });
              } catch (e) {
                res1({ status: res.statusCode, raw: body });
              }
            });
          });
          req.on('error', err => res1({ error: err.message }));
          req.on('timeout', () => { req.destroy(); res1({ error: 'Timeout' }); });
          req.write(data);
          req.end();
        });
      }

      async function postTemis(ep, params) {
        let resObj = await rawPostTemis(ep, params, temisSessionCookies);
        if (resObj.status === 302 || (resObj.raw && (resObj.raw.includes('LoginSGI') || resObj.raw.includes('Object moved')))) {
          console.log(`🔄 Sesión Temis expirada en ${ep}; re-autenticando y reintentando...`);
          await authenticateTemis();
          resObj = await rawPostTemis(ep, params, temisSessionCookies);
        }
        return resObj;
      }

      function resolveFechaBase(rawDate) {
        if (rawDate && typeof rawDate === 'string' && rawDate.trim() !== '' && rawDate.trim() !== '-') {
          const clean = rawDate.trim();
          const matchSlash = clean.match(/(\d{2})\/(\d{2})\/(\d{4})/);
          if (matchSlash) return `${matchSlash[1]}/${matchSlash[2]}/${matchSlash[3]}`;
          const matchDash = clean.match(/(\d{4})-(\d{2})-(\d{2})/);
          if (matchDash) return `${matchDash[3]}/${matchDash[2]}/${matchDash[1]}`;
        }
        return new Date().toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
      }

      // Pausa breve para sincronización en BD de Temis
      await new Promise(r => setTimeout(r, 2000));

      let fechaEjecucionUsar = resolveFechaBase(fechaPrimeraVisita);
      if (!fechaPrimeraVisita || String(fechaPrimeraVisita).trim() === '' || fechaPrimeraVisita === '-') {
        try {
          const otProvRes = await postTemis('/RADEC_BankInsurance_OrdenTrabajo/GetOrdenTrabajoProveedor', {
            strIdOrdenTrabajoProveedor: cleanProveedorId
          });
          if (Array.isArray(otProvRes.data) && otProvRes.data.length > 0) {
            const dProv = otProvRes.data[0];
            const fConfirmada = dProv.FechaInicioEjecucion || dProv.FechaConfirmadaVisita || dProv.FechaRegistroVisitaSodexo || dProv.FechaRegistroVisita;
            if (fConfirmada) {
              fechaEjecucionUsar = resolveFechaBase(fConfirmada);
            }
          }
        } catch (errF) {}
      }

      // ============================================================
      // FLUJO DE DOCUMENTACIÓN FINAL Y CIERRE AUTÓNOMO (FASE 2)
      // ============================================================
      if (isFinal) {
        console.log(`🏁 Asegurando fecha de ejecución (${fechaEjecucionUsar}) antes de validar cierre para ID: ${cleanProveedorId}...`);
        await postTemis('/RADEC_BankInsurance_OrdenTrabajo/IngresafechaEjecucion', {
          strIdOrdenTrabajoProveedor: cleanProveedorId,
          'obj[FechaInicioEjecucion]': fechaEjecucionUsar,
          'obj[FechaFinEjecucion]': fechaEjecucionUsar,
          'obj[HoraInicioEjecucion]': '09:00:00',
          'obj[HoraFinEjecucion]': '18:00:00',
          'obj[FlagFechaEjecucion]': 'true'
        });

        console.log(`🔍 Consultando modal de documentos finales de ejecución para ID: ${cleanProveedorId}...`);
        let finalDocsList = [];
        for (let intento = 1; intento <= 4; intento++) {
          const finalDocsRes = await postTemis('/RADEC_BankInsurance_OrdenTrabajo/GetTableInformeCotizacionEjecucionRealModal', {
            OrdenTrabajoProveedorId: cleanProveedorId
          });
          finalDocsList = Array.isArray(finalDocsRes.data) ? finalDocsRes.data : [];
          console.log(`📄 (Intento ${intento}) Documentos finales encontrados en modal Temis: ${finalDocsList.length}`);
          if (finalDocsList.length > 0) break;
          await new Promise(r => setTimeout(r, 1500));
        }

        let validadosCount = 0;
        for (const fDoc of finalDocsList) {
          if (fDoc.DocumentoFinalId && fDoc.Estado !== 'Validado' && fDoc.EstadoAcronimo !== 'APR') {
            console.log(`✅ Aceptando y validando Documento Final ID ${fDoc.DocumentoFinalId} (${fDoc.NombreArchivo || ''})...`);
            await postTemis('/RADEC_BankInsurance_OrdenTrabajo/AceptarDocumentoFinal', {
              strIdOrdenTrabajoProveedor: cleanProveedorId,
              idDocumentoFinal: fDoc.DocumentoFinalId,
              strCodMatricula: ''
            });
            validadosCount++;
          }
        }

        const docsRes = await postTemis('/RADEC_BankInsurance_OrdenTrabajo/GetTableInformeCotizacionModal', {
          OrdenTrabajoProveedorId: cleanProveedorId
        });
        const docsList = Array.isArray(docsRes.data) ? docsRes.data : [];
        for (const doc of docsList) {
          if (doc.DocumentoInicialId && doc.Estado !== 'Validado' && doc.EstadoAcronimo !== 'APR') {
            console.log(`✅ Aceptando Documento Inicial residual ID ${doc.DocumentoInicialId}...`);
            await postTemis('/RADEC_BankInsurance_OrdenTrabajo/AceptarDocumentoInicial', {
              strIdOrdenTrabajoProveedor: cleanProveedorId,
              idDocumentoInicial: doc.DocumentoInicialId,
              strCodMatricula: ''
            });
          }
        }

        console.log(`🎉 Confirmando conformidad de cierre en Temis SGI para ID: ${cleanProveedorId}...`);
        const confResult = await postTemis('/RADEC_BankInsurance_OrdenTrabajo/ConfirmarConformidadOT', {
          strIdOrdenTrabajoProveedor: cleanProveedorId
        });
        console.log('📌 Resultado ConfirmarConformidadOT final:', confResult.raw);

        return resolve({
          success: true,
          fase: 'final',
          fechaEjecucion: fechaEjecucionUsar,
          documentosFinalesValidados: validadosCount,
          totalDocumentosFinales: finalDocsList.length,
          confResult: confResult.data || confResult.raw,
          nuevoEstado: 'Validado y Conforme'
        });
      }

      // ============================================================
      // FLUJO DE INFORME INICIAL Y COTIZACIÓN (FASE 1 - SIN LÍMITE DE MONTO)
      // ============================================================
      let docsList = [];
      for (let intento = 1; intento <= 4; intento++) {
        const docsRes = await postTemis('/RADEC_BankInsurance_OrdenTrabajo/GetTableInformeCotizacionModal', {
          OrdenTrabajoProveedorId: cleanProveedorId
        });
        docsList = Array.isArray(docsRes.data) ? docsRes.data : [];
        console.log(`📄 (Intento ${intento}) Documentos iniciales encontrados en modal Temis: ${docsList.length}`);
        if (docsList.length > 0) break;
        await new Promise(r => setTimeout(r, 1500));
      }

      for (const doc of docsList) {
        if (doc.DocumentoInicialId && doc.Estado !== 'Validado' && doc.EstadoAcronimo !== 'APR') {
          console.log(`✅ Aceptando Documento Inicial ID ${doc.DocumentoInicialId} (${doc.NombreArchivo})...`);
          await postTemis('/RADEC_BankInsurance_OrdenTrabajo/AceptarDocumentoInicial', {
            strIdOrdenTrabajoProveedor: cleanProveedorId,
            idDocumentoInicial: doc.DocumentoInicialId,
            strCodMatricula: ''
          });
        }
      }

      const finalDocsResInit = await postTemis('/RADEC_BankInsurance_OrdenTrabajo/GetTableInformeCotizacionEjecucionRealModal', {
        OrdenTrabajoProveedorId: cleanProveedorId
      });
      const finalDocsListInit = Array.isArray(finalDocsResInit.data) ? finalDocsResInit.data : [];
      for (const fDoc of finalDocsListInit) {
        if (fDoc.DocumentoFinalId && fDoc.Estado !== 'Validado' && fDoc.EstadoAcronimo !== 'APR') {
          console.log(`✅ Aceptando Documento Final ID ${fDoc.DocumentoFinalId} (${fDoc.NombreArchivo || ''})...`);
          await postTemis('/RADEC_BankInsurance_OrdenTrabajo/AceptarDocumentoFinal', {
            strIdOrdenTrabajoProveedor: cleanProveedorId,
            idDocumentoFinal: fDoc.DocumentoFinalId,
            strCodMatricula: ''
          });
        }
      }

      const parsedMontoTotal = montos && montos.montoTotal !== undefined && montos.montoTotal !== ''
        ? parseFloat(montos.montoTotal)
        : 0;
      const isMontoCero = isNaN(parsedMontoTotal) || parsedMontoTotal === 0;

      const montoVal = isNaN(parsedMontoTotal) ? '0.00' : parsedMontoTotal.toFixed(2);
      const monedaVal = (montos && montos.moneda === 'DOL') ? 'USD' : 'SOL';

      console.log(`💰 Registrando monto de cotización en Temis (${monedaVal} ${montoVal}) | ¿Es monto 0?: ${isMontoCero}...`);
      const montoResult = await postTemis('/RADEC_BankInsurance_OrdenTrabajo/ActualizarMontoCotizacion', {
        'datos[MonedaCotizacionCliente]': monedaVal,
        'datos[MontoCotizacionCliente]': montoVal,
        'ordenTrabajoProveedorId': cleanProveedorId
      });

      console.log(`📤 Actualizando subestado a 'Cotización Enviada al Cliente'...`);
      const subEstadoResult = await postTemis('/RADEC_BankInsurance_OrdenTrabajo/ActualizarSubEstadoCotizacionEnvidaCliente', {
        strIdOrdenTrabajoProveedor: cleanProveedorId
      });

      console.log(`🎉 Confirmando y autoaprobando cotización en Temis SGI...`);
      const aprobResult = await postTemis('/RADEC_BankInsurance_OrdenTrabajo/ConfirmarAprobacionCotizacionCliente', {
        strIdOrdenTrabajoProveedor: cleanProveedorId
      });
      console.log('📌 Resultado ConfirmarAprobacionCotizacionCliente:', aprobResult.raw);

      console.log(`🏁 Registrando fecha de ejecución (${fechaEjecucionUsar}) en Temis SGI...`);
      const ejecResult = await postTemis('/RADEC_BankInsurance_OrdenTrabajo/IngresafechaEjecucion', {
        strIdOrdenTrabajoProveedor: cleanProveedorId,
        'obj[FechaInicioEjecucion]': fechaEjecucionUsar,
        'obj[FechaFinEjecucion]': fechaEjecucionUsar,
        'obj[HoraInicioEjecucion]': '09:00:00',
        'obj[HoraFinEjecucion]': '18:00:00',
        'obj[FlagFechaEjecucion]': 'true'
      });
      console.log('📌 Resultado IngresafechaEjecucion:', ejecResult.raw);

      const confResult = await postTemis('/RADEC_BankInsurance_OrdenTrabajo/ConfirmarConformidadOT', {
        strIdOrdenTrabajoProveedor: cleanProveedorId
      });
      console.log('📌 Resultado ConfirmarConformidadOT:', confResult.raw);

      const estadoFinalResultante = isMontoCero ? 'Validado y Conforme' : 'Terminado';

      resolve({
        success: true,
        isMontoCero,
        fechaEjecucion: fechaEjecucionUsar,
        documentosAprobados: docsList.length,
        montoResult: montoResult.data,
        subEstadoResult: subEstadoResult.data,
        aprobResult: aprobResult.data,
        ejecResult: ejecResult.data,
        confResult: confResult.data,
        nuevoEstado: estadoFinalResultante
      });

    } catch (e) {
      console.error('Error autoaprobando documentación en Temis:', e.message);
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
  uploadFinalDocumentToPortalPro,
  uploadDocumentToTemis,
  sendMontosToPortalPro,
  autoApproveDocumentationTemis
};
