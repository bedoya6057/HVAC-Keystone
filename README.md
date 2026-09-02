# Command Center OT — Sodexo FIX

Plataforma unificada para la gestión ágil de Órdenes de Trabajo (OT), búsqueda en vivo, programación de fechas de visita y carga dual de documentación (Informe Inicial + Cotización con montos) en **PortalPro** y **Temis SGI**.

---

## 🚀 Despliegue en Vercel

Este proyecto está 100% optimizado para desplegarse como frontend estático y **Serverless Functions** en [Vercel](https://vercel.com).

### Pasos para desplegar:
1. Conecta tu repositorio de GitHub `https://github.com/bedoya6057/OTPRoveedorTemis.git` en tu panel de Vercel.
2. Vercel detectará la configuración automáticamente sirviendo la interfaz estática desde `public/` y las funciones serverless desde `api/`.
3. *(Opcional)* Si deseas personalizar las credenciales sin modificar el código, puedes agregarlas en **Settings > Environment Variables** en Vercel:
   - `TEMIS_CORREO`
   - `TEMIS_CONTRASENA`
   - `PORTALPRO_USER`
   - `PORTALPRO_PASSWORD`
   - `PORTALPRO_USER_ACTUALIZACION`

> **Nota de Seguridad:** El código cuenta con cifrado AES-256 en memoria como fallback seguro para proteger las credenciales ante accesos directos al repositorio.

---

## 💻 Ejecución Local

Para ejecutarlo localmente en tu equipo:

```bash
# Iniciar servidor local
npm start
# o directamente:
node scripts/local-server.js
```

El sistema abrirá automáticamente tu navegador en `http://localhost:3333`.

---

## 📁 Estructura del Proyecto

```
GestorOT_Express/
├── api/
│   ├── _lib/
│   │   ├── crypto-helper.js    # Criptografía AES-256 y gestión de credenciales
│   │   └── temis-service.js    # Conexión con APIs de PortalPro y Temis SGI
│   ├── search-ot.js            # Serverless GET /api/search-ot
│   ├── save-date.js            # Serverless POST /api/save-date
│   └── upload-doc.js           # Serverless POST /api/upload-doc
├── public/                     # Frontend estático para Vercel CDN
│   ├── index.html              # Interfaz Command Center
│   ├── app.js                  # Lógica de cliente y modales
│   └── styles.css              # Estilos visuales
├── scripts/
│   └── local-server.js         # Servidor para desarrollo local
├── vercel.json                 # Configuración de despliegue Vercel
├── package.json                # Metadatos del proyecto
└── .gitignore                  # Exclusiones de control de versiones
```
