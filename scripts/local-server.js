const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const { exec } = require('child_process');

// Import modular services & serverless handlers
const ROOT_DIR = path.resolve(__dirname, '..');
const { authenticatePortalPro, authenticateTemis } = require(path.join(ROOT_DIR, 'api/_lib/temis-service'));
const searchOtHandler = require(path.join(ROOT_DIR, 'api/search-ot'));
const saveDateHandler = require(path.join(ROOT_DIR, 'api/save-date'));
const uploadDocHandler = require(path.join(ROOT_DIR, 'api/upload-doc'));

const PORT = process.env.PORT || 3333;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

function adaptServerless(handler, req, res, queryParams = {}) {
  let bodyData = '';
  req.on('data', chunk => bodyData += chunk);
  req.on('end', async () => {
    let parsedBody = {};
    if (bodyData) {
      try {
        parsedBody = JSON.parse(bodyData);
      } catch (e) {
        parsedBody = bodyData;
      }
    }

    req.query = queryParams;
    req.body = parsedBody;

    res.status = function (code) {
      res.statusCode = code;
      return res;
    };

    res.json = function (obj) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify(obj));
    };

    try {
      await handler(req, res);
    } catch (err) {
      console.error('Error procesando solicitud:', err);
      if (!res.headersSent) {
        res.status(500).json({ success: false, message: err.message });
      }
    }
  });
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url, true);

  // API ROUTE: /api/search-ot
  if (parsedUrl.pathname === '/api/search-ot') {
    return adaptServerless(searchOtHandler, req, res, parsedUrl.query);
  }

  // API ROUTE: /api/save-date
  if (parsedUrl.pathname === '/api/save-date' && req.method === 'POST') {
    return adaptServerless(saveDateHandler, req, res, parsedUrl.query);
  }

  // API ROUTE: /api/upload-doc
  if (parsedUrl.pathname === '/api/upload-doc' && req.method === 'POST') {
    return adaptServerless(uploadDocHandler, req, res, parsedUrl.query);
  }

  // STATIC FILE SERVING DESDE /public
  let relativePath = parsedUrl.pathname === '/' ? 'index.html' : parsedUrl.pathname.replace(/^\//, '');
  let filePath = path.join(PUBLIC_DIR, relativePath);
  const extname = String(path.extname(filePath)).toLowerCase();
  const contentType = MIME_TYPES[extname] || 'application/octet-stream';

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/html' });
        res.end('<h1>404 Not Found</h1>', 'utf-8');
      } else {
        res.writeHead(500);
        res.end(`Server Error: ${error.code}`, 'utf-8');
      }
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
});

// Autenticación inicial en segundo plano
authenticatePortalPro().catch(err => console.log("Aviso auth PortalPro:", err.message));
authenticateTemis().catch(err => console.log("Aviso auth Temis:", err.message));

server.listen(PORT, () => {
  const serverUrl = `http://localhost:${PORT}`;
  console.log(`\n==================================================`);
  console.log(`🚀 Servidor Command Center activo en: ${serverUrl}`);
  console.log(`🔒 Credenciales cifradas en memoria (AES-256)`);
  console.log(`==================================================\n`);

  const startCmd = process.platform === 'win32' ? `start "" "${serverUrl}"` : `open "${serverUrl}"`;
  exec(startCmd, () => {});
});
