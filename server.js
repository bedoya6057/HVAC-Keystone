const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

// Import modular services & serverless handlers
const { authenticatePortalPro, authenticateTemis } = require('./api/_lib/temis-service');
const searchOtHandler = require('./api/search-ot');
const saveDateHandler = require('./api/save-date');
const uploadDocHandler = require('./api/upload-doc');
const loginHandler = require('./api/login');

const PORT = process.env.PORT || 3333;
const PUBLIC_DIR = path.join(__dirname, 'public');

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
  // Si req.body ya fue parseado (en algunos entornos serverless de Vercel)
  if (req.body && typeof req.body === 'object') {
    req.query = req.query || queryParams;
    if (!res.status) {
      res.status = function (code) { res.statusCode = code; return res; };
    }
    if (!res.json) {
      res.json = function (obj) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify(obj));
      };
    }
    return handler(req, res);
  }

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

    req.query = req.query || queryParams;
    req.body = parsedBody;

    if (!res.status) {
      res.status = function (code) {
        res.statusCode = code;
        return res;
      };
    }

    if (!res.json) {
      res.json = function (obj) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify(obj));
      };
    }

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

// Request Handler principal compatible con Vercel Serverless Function & HTTP Server
async function requestHandler(req, res) {
  const parsedUrl = url.parse(req.url, true);

  // 1. API Endpoints
  if (parsedUrl.pathname === '/api/login') {
    return adaptServerless(loginHandler, req, res, parsedUrl.query);
  }

  if (parsedUrl.pathname === '/api/search-ot') {
    return adaptServerless(searchOtHandler, req, res, parsedUrl.query);
  }

  if (parsedUrl.pathname === '/api/save-date') {
    return adaptServerless(saveDateHandler, req, res, parsedUrl.query);
  }

  if (parsedUrl.pathname === '/api/upload-doc') {
    return adaptServerless(uploadDocHandler, req, res, parsedUrl.query);
  }

  // 2. Servir Archivos Estáticos desde /public
  let relativePath = parsedUrl.pathname === '/' ? 'index.html' : parsedUrl.pathname.replace(/^\//, '');
  let filePath = path.join(PUBLIC_DIR, relativePath);

  const extname = String(path.extname(filePath)).toLowerCase();
  const contentType = MIME_TYPES[extname] || 'application/octet-stream';

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<h1>404 Not Found</h1>', 'utf-8');
      } else {
        res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`Server Error: ${error.code}`, 'utf-8');
      }
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
}

// Exportar handler para Vercel Serverless Function
module.exports = requestHandler;

// Ejecución local (solo cuando se ejecuta `node server.js` o `npm start`)
if (require.main === module) {
  const { exec } = require('child_process');
  const server = http.createServer(requestHandler);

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
}
