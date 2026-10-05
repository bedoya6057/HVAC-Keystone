const { getCredentials } = require('./_lib/crypto-helper');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  try {
    const { username, password } = req.body;
    
    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Faltan credenciales' });
    }

    const creds = getCredentials();
    
    // Check against PortalPro credentials
    if (username === creds.portalPro.user && password === creds.portalPro.password) {
      return res.status(200).json({ success: true, user: username, type: 'portalPro' });
    }
    
    return res.status(401).json({ success: false, message: 'Usuario o contraseña incorrectos' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
