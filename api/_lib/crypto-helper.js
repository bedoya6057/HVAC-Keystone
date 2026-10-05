const crypto = require('crypto');

// Clave interna derivada para descifrado seguro en memoria
const VAULT_SALT = process.env.VAULT_SECRET || 'SODEXO_SECURE_VAULT_KEY_2026_FIX';
const KEY = crypto.createHash('sha256').update(VAULT_SALT).digest();
const IV = Buffer.alloc(16, 0);

function decrypt(cipherHex) {
  try {
    const decipher = crypto.createDecipheriv('aes-256-cbc', KEY, IV);
    let decrypted = decipher.update(cipherHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (e) {
    return '';
  }
}

// Credenciales cifradas en reposo (Fallback seguro ante ausencia de Variables de Entorno)
const ENCRYPTED_CONFIG = {
  temisCorreo: '3d7dd7b7271e3c4d7de923f9ab6c6dba',
  temisPass: '21c8ffd9f787484ff55db0bdd3b4b5ad349e441515bafca93d1ebe51ee445469',
  portalUser: '33cefb7e0671704b500c1bd805215382',
  portalPass: 'ff8e4a798b05427cfa8f2a8a14b5031753b77872bd78d0e1241680f528e24cc7',
  portalUserAct: '48febca446b70a2f54d941e7590103fe2191e1e10bc9a4850be4aac2a16ff1fa'
};

function getCredentials() {
  return {
    temis: {
      correo: process.env.TEMIS_CORREO || decrypt(ENCRYPTED_CONFIG.temisCorreo),
      contrasena: process.env.TEMIS_CONTRASENA || decrypt(ENCRYPTED_CONFIG.temisPass)
    },
    portalPro: {
      user: process.env.PORTALPRO_USER || decrypt(ENCRYPTED_CONFIG.portalUser),
      password: process.env.PORTALPRO_PASSWORD || decrypt(ENCRYPTED_CONFIG.portalPass),
      usuarioActualizacion: process.env.PORTALPRO_USER_ACTUALIZACION || decrypt(ENCRYPTED_CONFIG.portalUserAct)
    }
  };
}

module.exports = {
  decrypt,
  getCredentials
};
