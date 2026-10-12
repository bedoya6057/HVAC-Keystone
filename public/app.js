/**
 * SODEXO FIX - COMMAND CENTER OT LOGIC
 * Modal de Informe Inicial y Cotización (Carga Dual de Archivos y Montos a PortalPro API)
 */

(function () {
  'use strict';

  const state = {
    selectedOT: null
  };

  const elements = {
    inputOt: document.getElementById('input-ot'),
    btnClearOt: document.getElementById('btn-clear-ot'),
    btnSearchOt: document.getElementById('btn-search-ot'),
    suggestionsBox: document.getElementById('suggestions-box'),

    searchResultContainer: document.getElementById('search-result-container'),
    detailTableBody: document.getElementById('detail-table-body'),
    resultStatusBadge: document.getElementById('result-status-badge'),

    stepDate: document.getElementById('step-date'),
    btnOpenDate: document.getElementById('btn-open-date'),
    datePreview: document.getElementById('date-preview'),
    displayDateText: document.getElementById('display-date-text'),

    stepDoc: document.getElementById('step-doc'),
    btnOpenDoc: document.getElementById('btn-open-doc'),
    docPreview: document.getElementById('doc-preview'),
    displayDocText: document.getElementById('display-doc-text'),

    modalDate: document.getElementById('modal-date'),
    inputDateVal: document.getElementById('input-date-val'),
    btnSaveDateModal: document.getElementById('btn-save-date-modal'),

    modalDoc: document.getElementById('modal-doc'),
    docModalOtId: document.getElementById('doc-modal-ot-id'),
    inputDocInicial: document.getElementById('input-doc-inicial'),
    inputDocCotizacion: document.getElementById('input-doc-cotizacion'),

    montosMoneda: document.getElementById('montos-moneda'),
    montosTotal: document.getElementById('montos-total'),
    montosSinIgv: document.getElementById('montos-sin-igv'),
    montosManoObra: document.getElementById('montos-mano-obra'),
    montosRepuestos: document.getElementById('montos-repuestos'),

    btnSaveDocModal: document.getElementById('btn-save-doc-modal'),

    liveTimeClock: document.getElementById('live-time-clock'),
    toastContainer: document.getElementById('toast-container')
  };

  function init() {
    setupListeners();
    startClock();
    updateIcons();
    
    const today = new Date().toISOString().split('T')[0];
    if (elements.inputDateVal) elements.inputDateVal.min = today;
  }

  function updateIcons() {
    if (window.lucide) window.lucide.createIcons();
  }

  function startClock() {
    setInterval(() => {
      const now = new Date();
      if (elements.liveTimeClock) {
        elements.liveTimeClock.textContent = now.toLocaleTimeString();
      }
    }, 1000);
  }

  function setupListeners() {
    const btnLogout = document.getElementById('btn-logout');
    if (btnLogout) {
      btnLogout.addEventListener('click', () => {
        localStorage.removeItem('cmd_center_auth');
        localStorage.removeItem('cmd_center_user');
        localStorage.removeItem('cmd_center_type');
        window.location.href = '/login.html';
      });
    }

    elements.inputOt.addEventListener('input', () => {
      const val = elements.inputOt.value.trim();
      if (val) {
        elements.btnClearOt.classList.remove('hidden');
      } else {
        elements.btnClearOt.classList.add('hidden');
        resetForm();
      }
    });

    elements.inputOt.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        triggerSearch();
      }
    });

    if (elements.btnSearchOt) {
      elements.btnSearchOt.addEventListener('click', triggerSearch);
    }

    elements.btnClearOt.addEventListener('click', resetForm);

    // Date Modal
    elements.btnOpenDate.addEventListener('click', () => openModal('modal-date'));
    elements.btnSaveDateModal.addEventListener('click', saveDateAction);

    // Doc Modal
    elements.btnOpenDoc.addEventListener('click', () => openDocModal());
    elements.btnSaveDocModal.addEventListener('click', saveDocAction);

    // Close Modals
    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = e.target.closest('[data-close]').getAttribute('data-close');
        closeModal(id);
      });
    });
  }

  function triggerSearch() {
    const val = elements.inputOt.value.trim();
    if (!val) {
      showToast("Ingrese un número de OT para buscar en PortalPro", "info");
      return;
    }
    triggerSearchWithCode(val);
  }

  function triggerSearchWithCode(code) {
    showToast(`Buscando OT "${code}" en PortalPro API...`, "info");

    fetch(`/api/search-ot?query=${encodeURIComponent(code)}`)
      .then(res => res.json())
      .then(res => {
        if (res.success && res.data) {
          selectOT(res.data);
          showToast(`OT ${res.data.wo} encontrada (${res.source})`, "success");
        } else {
          resetForm();
          showToast(res.message || `La OT "${code}" no existe en PortalPro`, "warning");
        }
      })
      .catch(err => {
        console.error("Error en búsqueda:", err);
        showToast("Error consultando la API de PortalPro", "error");
      });
  }

    function selectOT(ot) {
    state.selectedOT = ot;
    elements.inputOt.value = ot.wo;

    renderDetailTable(ot);
    elements.searchResultContainer.classList.remove('hidden');

    elements.stepDate.classList.remove('disabled');
    elements.btnOpenDate.disabled = false;
    elements.stepDoc.classList.remove('disabled');
    elements.btnOpenDoc.disabled = false;

    // Verificar si es segunda fase (aprobada/terminada y ya con fecha inicial)
    const isTerminadaOAprobada = (ot.estado && /aprobad[oa]|terminad[oa]|completad[oa]|validado/i.test(ot.estado)) ||
                                 (ot.subEstado && /aprobad[oa]|terminad[oa]|completad[oa]|validado/i.test(ot.subEstado));
    const isSegundaFase = ot.fechas && ot.fechas !== '-' && isTerminadaOAprobada;
    state.isSegundaFase = isSegundaFase;

    if (isSegundaFase) {
      document.querySelector('#step-date h3').textContent = "Fecha 2da Visita";
      document.querySelector('#step-date .step-title span').textContent = "ProgramaciÃ³n de atenciÃ³n secundaria";
      elements.btnOpenDate.innerHTML = '<i data-lucide="calendar-plus"></i><span>Ingresar Fecha 2da Visita</span>';
      
      document.querySelector('#step-doc h3').textContent = "DocumentaciÃ³n Final";
      document.querySelector('#step-doc .step-title span').textContent = "Adjuntar informe final y documentos de cierre";
      elements.btnOpenDoc.innerHTML = '<i data-lucide="upload-cloud"></i><span>Subir Documentos Finales</span>';
    } else {
      document.querySelector('#step-date h3').textContent = "Fecha Visita";
      document.querySelector('#step-date .step-title span').textContent = "ProgramaciÃ³n de atenciÃ³n";
      elements.btnOpenDate.innerHTML = '<i data-lucide="calendar-plus"></i><span>Ingresar Fecha Visita</span>';
      
      document.querySelector('#step-doc h3').textContent = "Informe Inicial y CotizaciÃ³n";
      document.querySelector('#step-doc .step-title span').textContent = "Adjuntar informe inicial, cotizaciÃ³n y montos";
      elements.btnOpenDoc.innerHTML = '<i data-lucide="upload-cloud"></i><span>Subir Informe Inicial y CotizaciÃ³n</span>';
    }

    if (ot.fechas && ot.fechas !== '-') {
      elements.displayDateText.textContent = `Visita: ${ot.fechas}`;
      elements.datePreview.classList.remove('hidden');
    } else {
      elements.datePreview.classList.add('hidden');
    }

    if (ot.doc) {
      elements.displayDocText.textContent = `Doc: ${ot.doc}`;
      elements.docPreview.classList.remove('hidden');
    } else {
      elements.docPreview.classList.add('hidden');
    }

    updateIcons();
  }

  function renderDetailTable(ot) {
    const statusText = ot.estado || '-';

    elements.resultStatusBadge.textContent = statusText;
    elements.resultStatusBadge.className = `badge-status scheduled`;

    elements.detailTableBody.innerHTML = `
      <tr>
        <td style="min-width: 140px;"><strong>${ot.wo}</strong></td>
        <td style="min-width: 110px;">${ot.ceco || '-'}</td>
        <td style="min-width: 150px;">${ot.familia || '-'}</td>
        <td style="min-width: 100px;">${ot.banco || '-'}</td>
        <td style="min-width: 180px;">${ot.agencia || '-'}</td>
        <td style="min-width: 130px;">${ot.fechaMaxAtencion || '-'}</td>
        <td style="min-width: 320px; white-space: normal;">${ot.detalle || '-'}</td>
        <td style="min-width: 160px;"><span class="badge-status scheduled">${statusText}</span></td>
        <td style="min-width: 130px;">${ot.fechaAsignacion || '-'}</td>
        <td style="min-width: 130px;">${ot.fechas || '-'}</td>
        <td style="min-width: 100px;"><span class="badge-priority ${String(ot.prioridad || 'Media').toLowerCase()}">${ot.prioridad || 'Media'}</span></td>
        <td style="min-width: 200px;">${ot.responsable || '-'}</td>
      </tr>
    `;
  }

  function resetForm() {
    state.selectedOT = null;
    elements.inputOt.value = "";
    elements.btnClearOt.classList.add('hidden');
    elements.suggestionsBox.classList.add('hidden');
    elements.searchResultContainer.classList.add('hidden');

    elements.stepDate.classList.add('disabled');
    elements.btnOpenDate.disabled = true;
    elements.datePreview.classList.add('hidden');

    elements.stepDoc.classList.add('disabled');
    elements.btnOpenDoc.disabled = true;
    elements.docPreview.classList.add('hidden');
  }

  function openModal(id) {
    if (!state.selectedOT) return;
    document.getElementById(id).classList.remove('hidden');
  }

  function openDocModal() {
    if (!state.selectedOT) return;
    if (elements.docModalOtId) {
      elements.docModalOtId.textContent = `(${state.selectedOT.wo})`;
    }
    // Reset form
    if (elements.montosMoneda) elements.montosMoneda.value = '';
    if (elements.inputDocInicial) elements.inputDocInicial.value = '';
    if (elements.inputDocCotizacion) elements.inputDocCotizacion.value = '';
    if (elements.montosTotal) elements.montosTotal.value = '';
    if (elements.montosSinIgv) elements.montosSinIgv.value = '';
    if (elements.montosManoObra) elements.montosManoObra.value = '';
    if (elements.montosRepuestos) elements.montosRepuestos.value = '';

    openModal('modal-doc');
  }

  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  function saveDateAction() {
    const d = elements.inputDateVal.value;
    if (!d) { 
      showToast("Seleccione manualmente la fecha de visita", "warning"); 
      return; 
    }

    if (!state.selectedOT) return;

    elements.btnSaveDateModal.disabled = true;
    elements.btnSaveDateModal.textContent = "Guardando y autoaprobando en Temis...";

    fetch('/api/save-date', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        wo: state.selectedOT.wo,
        fechaVisita: d,
        ordenTrabajoProveedorId: state.selectedOT.ordenTrabajoProveedorId || "102063"
      })
    })
    .then(res => res.json())
    .then(res => {
      elements.btnSaveDateModal.disabled = false;
      elements.btnSaveDateModal.textContent = "Guardar Fecha";

      if (res.success) {
        const parts = d.split('-');
        const formattedDisplay = `${parts[2]}/${parts[1]}/${parts[0]}`;

        state.selectedOT.fechas = formattedDisplay;
        state.selectedOT.estado = state.isSegundaFase ? `Fecha 2da Visita Asignada (${formattedDisplay})` : `Fecha Visita Aprobada (${formattedDisplay})`;

        elements.displayDateText.textContent = state.isSegundaFase ? `2da Visita: ${formattedDisplay}` : `Visita Aprobada: ${formattedDisplay}`;
        elements.datePreview.classList.remove('hidden');

        renderDetailTable(state.selectedOT);
        closeModal('modal-date');
        showToast(res.message || (state.isSegundaFase ? `Fecha de 2da visita ${formattedDisplay} registrada y autoaprobada en Temis` : `Fecha ${formattedDisplay} guardada en PortalPro y autoaprobada en Temis`), "success");
      } else {
        showToast(res.message || "Error al guardar en PortalPro", "error");
      }
    })
    .catch(err => {
      elements.btnSaveDateModal.disabled = false;
      elements.btnSaveDateModal.textContent = "Guardar Fecha";
      console.error("Error guardando fecha en PortalPro:", err);
      showToast("Error de conexión al guardar la fecha en PortalPro", "error");
    });
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onload = e => resolve(e.target.result);
      reader.onerror = err => reject(err);
      reader.readAsDataURL(file);
    });
  }

    async function saveDocAction() {
    if (!state.selectedOT) return;

    let moneda = '', mTotal = '', mSinIgv = '', mManoObra = '', mRepuestos = '';

    if (!state.isSegundaFase) {
      moneda = elements.montosMoneda ? elements.montosMoneda.value : '';
      if (!moneda) {
        showToast("Por favor, selecciona una moneda (Soles / DÃ³lares)", "warning");
        return;
      }
    }

    const docInicialFile = elements.inputDocInicial ? elements.inputDocInicial.files[0] : null;
    if (!docInicialFile) {
      showToast(state.isSegundaFase ? "Por favor, adjunta el Informe Final" : "Por favor, adjunta el Informe Inicial", "warning");
      return;
    }

    const cotizacionFile = elements.inputDocCotizacion ? elements.inputDocCotizacion.files[0] : null;
    if (!cotizacionFile) {
      showToast(state.isSegundaFase ? "Por favor, adjunta el Acta" : "Por favor, adjunta el archivo de CotizaciÃ³n", "warning");
      return;
    }

    if (!state.isSegundaFase) {
      mTotal = elements.montosTotal ? elements.montosTotal.value : '';
      mSinIgv = elements.montosSinIgv ? elements.montosSinIgv.value : '';
      mManoObra = elements.montosManoObra ? elements.montosManoObra.value : '';
      mRepuestos = elements.montosRepuestos ? elements.montosRepuestos.value : '';

      if (!mTotal || !mSinIgv || !mManoObra || !mRepuestos) {
        showToast("Por favor, completa todos los campos de montos de cotizaciÃ³n", "warning");
        return;
      }
    }

    elements.btnSaveDocModal.disabled = true;
    elements.btnSaveDocModal.innerHTML = '<i data-lucide="loader-2"></i> Enviando y autoaprobando en Temis...';
    updateIcons();

    try {
      const docInicialBase64 = await readFileAsBase64(docInicialFile);
      const cotizacionBase64 = await readFileAsBase64(cotizacionFile);

      const payload = {
        ordenTrabajoProveedorId: state.selectedOT.ordenTrabajoProveedorId || "102063",
        wo: state.selectedOT.wo,
        isSegundaFase: !!state.isSegundaFase,
        fileData: docInicialBase64,
        fileName: docInicialFile.name,
        cotizacionData: cotizacionBase64,
        cotizacionFileName: cotizacionFile.name,
        montos: {
          moneda: moneda,
          montoTotal: mTotal,
          montoSinIgv: mSinIgv,
          montoManoObra: mManoObra,
          montoRepuestos: mRepuestos
        }
      };

      const res = await fetch('/api/upload-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();

      elements.btnSaveDocModal.disabled = false;
      elements.btnSaveDocModal.innerHTML = '<i data-lucide="save"></i> Guardar';
      updateIcons();

      if (data.success) {
        state.selectedOT.doc = `${docInicialFile.name} + ${cotizacionFile.name}`;

        if (!state.isSegundaFase) {
          state.selectedOT.estado = data.nuevoEstado || 'Terminado';
          state.selectedOT.subEstado = data.nuevoEstado || 'Terminado';
          elements.displayDocText.textContent = `Informe + Cotización Aprobados (${state.selectedOT.estado})`;
          elements.docPreview.classList.remove('hidden');

          closeModal('modal-doc');
          showToast(data.message || 'Documentación aprobada y OT en estado Terminado. Ahora puede asignar la 2da visita y subir documentos finales.', "success");

          // Activa inmediatamente el flujo de Segunda Fase en la interfaz
          selectOT(state.selectedOT);
        } else {
          state.selectedOT.estado = 'Documentos Finales Aprobados';
          elements.displayDocText.textContent = 'Docs Finales Aprobados';
          elements.docPreview.classList.remove('hidden');

          renderDetailTable(state.selectedOT);
          closeModal('modal-doc');
          showToast(data.message || 'Documentos finales autoaprobados exitosamente en Temis', "success");
        }
      } else {
        showToast(data.message || "Error al transmitir a PortalPro/Temis", "error");
      }
    } catch (err) {
      elements.btnSaveDocModal.disabled = false;
      elements.btnSaveDocModal.innerHTML = '<i data-lucide="save"></i> Guardar';
      updateIcons();
      console.error("Error transmitiendo archivos a PortalPro:", err);
      showToast("Error de conexión al transmitir los archivos a PortalPro", "error");
    }
  }

  function showToast(msg, type = "info") {
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.innerHTML = `<i data-lucide="check-circle-2" style="color: var(--color-executed); width: 18px;"></i> <span>${msg}</span>`;
    elements.toastContainer.appendChild(t);
    updateIcons();
    setTimeout(() => t.remove(), 4000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
