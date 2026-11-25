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
    camposMontos: document.getElementById('campos-montos'),
    camposMontosExtra: document.getElementById('campos-montos-extra'),
    labelDocInicial: document.getElementById('label-doc-inicial'),
    labelDocCotizacion: document.getElementById('label-doc-cotizacion'),
    modalDocTitle: document.querySelector('#modal-doc h3'),
    modalDateTitle: document.querySelector('#modal-date h3'),
    inputDateLabel: document.querySelector('#modal-date label'),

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
    
    if (elements.inputDateVal) {
      elements.inputDateVal.removeAttribute('min');
    }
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
    const isPendienteAprob = (ot.estado && /pen\.\s*aprob|pendiente|sin autoaprobar/i.test(ot.estado)) ||
                             (ot.subEstado && /pen\.\s*aprob|pendiente|sin autoaprobar/i.test(ot.subEstado));
    const isTerminadaOAprobada = !isPendienteAprob && (
      (ot.estado && /aprobad[oa]|terminad[oa]|completad[oa]|validado/i.test(ot.estado)) ||
      (ot.subEstado && /aprobad[oa]|terminad[oa]|completad[oa]|validado/i.test(ot.subEstado))
    );
    const isSegundaFase = ot.fechas && ot.fechas !== '-' && isTerminadaOAprobada;
    state.isSegundaFase = isSegundaFase;

    const isTotalmenteConforme = ot.estado && /validado y conforme/i.test(ot.estado);

    if (isTotalmenteConforme) {
      document.querySelector('#step-date h3').textContent = "2da Visita Conforme";
      document.querySelector('#step-date .step-title span').textContent = "Atención secundaria autoaprobada";
      elements.btnOpenDate.innerHTML = '<i data-lucide="check-circle"></i><span>2da Visita Aprobada</span>';
      
      document.querySelector('#step-doc h3').textContent = "Validado y Conforme";
      document.querySelector('#step-doc .step-title span').textContent = "Documentación de cierre aprobada y conforme";
      elements.btnOpenDoc.innerHTML = '<i data-lucide="check-circle-2"></i><span>Validado y Conforme</span>';
    } else if (isSegundaFase) {
      document.querySelector('#step-date h3').textContent = "Fecha 2da Visita";
      document.querySelector('#step-date .step-title span').textContent = "Programación de atención secundaria";
      elements.btnOpenDate.innerHTML = '<i data-lucide="calendar-plus"></i><span>Ingresar Fecha 2da Visita</span>';
      
      document.querySelector('#step-doc h3').textContent = "Documentación Final";
      document.querySelector('#step-doc .step-title span').textContent = "Adjuntar informe final y documentos de cierre";
      elements.btnOpenDoc.innerHTML = '<i data-lucide="upload-cloud"></i><span>Subir Documentos Finales</span>';
    } else {
      document.querySelector('#step-date h3').textContent = "Fecha Visita";
      document.querySelector('#step-date .step-title span').textContent = "Programación de atención";
      elements.btnOpenDate.innerHTML = '<i data-lucide="calendar-plus"></i><span>Ingresar Fecha Visita</span>';
      
      document.querySelector('#step-doc h3').textContent = "Informe Inicial y Cotización";
      document.querySelector('#step-doc .step-title span').textContent = "Adjuntar informe inicial, cotización y montos";
      elements.btnOpenDoc.innerHTML = '<i data-lucide="upload-cloud"></i><span>Subir Informe Inicial y Cotización</span>';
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
    let badgeClass = 'scheduled';
    if (/validado y conforme|conforme/i.test(statusText)) {
      badgeClass = 'conforme';
    } else if (/terminad[oa]|aprobad[oa]|validado/i.test(statusText)) {
      badgeClass = 'documented';
    } else if (/pendiente|sin/i.test(statusText)) {
      badgeClass = 'pending';
    }

    elements.resultStatusBadge.textContent = statusText;
    elements.resultStatusBadge.className = `badge-status ${badgeClass}`;

    elements.detailTableBody.innerHTML = `
      <tr>
        <td style="min-width: 140px;"><strong>${ot.wo}</strong></td>
        <td style="min-width: 110px;">${ot.ceco || '-'}</td>
        <td style="min-width: 150px;">${ot.familia || '-'}</td>
        <td style="min-width: 100px;">${ot.banco || '-'}</td>
        <td style="min-width: 180px;">${ot.agencia || '-'}</td>
        <td style="min-width: 130px;">${ot.fechaMaxAtencion || '-'}</td>
        <td style="min-width: 320px; white-space: normal;">${ot.detalle || '-'}</td>
        <td style="min-width: 160px;"><span class="badge-status ${badgeClass}">${statusText}</span></td>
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
    if (id === 'modal-date') {
      if (elements.modalDateTitle) {
        elements.modalDateTitle.textContent = state.isSegundaFase ? "Ingresar Fecha 2da Visita" : "Ingresar Fecha Visita";
      }
      if (elements.inputDateLabel) {
        elements.inputDateLabel.textContent = state.isSegundaFase ? "Fecha de 2da Visita (Ejecución)" : "Fecha de Visita";
      }
      if (elements.btnSaveDateModal) {
        elements.btnSaveDateModal.textContent = state.isSegundaFase ? "Guardar y Autoaprobar 2da Visita" : "Guardar Fecha";
      }
    }
    document.getElementById(id).classList.remove('hidden');
  }

  function openDocModal() {
    if (!state.selectedOT) return;
    if (elements.docModalOtId) {
      elements.docModalOtId.textContent = `(${state.selectedOT.wo})`;
    }

    if (state.isSegundaFase) {
      if (elements.modalDocTitle) {
        elements.modalDocTitle.innerHTML = `Documentación Final <span id="doc-modal-ot-id" style="color: var(--accent-color);">(${state.selectedOT.wo})</span>`;
      }
      if (elements.labelDocInicial) {
        elements.labelDocInicial.innerHTML = `Informe Final <span style="color: #ef4444;">*</span>`;
      }
      if (elements.labelDocCotizacion) {
        elements.labelDocCotizacion.innerHTML = `Acta de Conformidad / Liquidación <span style="color: #ef4444;">*</span>`;
      }
      if (elements.camposMontos) elements.camposMontos.style.display = 'none';
      if (elements.camposMontosExtra) elements.camposMontosExtra.style.display = 'none';

      if (elements.montosMoneda) elements.montosMoneda.removeAttribute('required');
      if (elements.montosTotal) elements.montosTotal.removeAttribute('required');
      if (elements.montosSinIgv) elements.montosSinIgv.removeAttribute('required');
      if (elements.montosManoObra) elements.montosManoObra.removeAttribute('required');
      if (elements.montosRepuestos) elements.montosRepuestos.removeAttribute('required');

      if (elements.btnSaveDocModal) {
        elements.btnSaveDocModal.innerHTML = `<i data-lucide="shield-check"></i> Subir y Validar Autónomamente`;
      }
    } else {
      if (elements.modalDocTitle) {
        elements.modalDocTitle.innerHTML = `Informe Inicial y Cotización <span id="doc-modal-ot-id" style="color: var(--accent-color);">(${state.selectedOT.wo})</span>`;
      }
      if (elements.labelDocInicial) {
        elements.labelDocInicial.innerHTML = `Informe Inicial <span style="color: #ef4444;">*</span>`;
      }
      if (elements.labelDocCotizacion) {
        elements.labelDocCotizacion.innerHTML = `Cotización <span style="color: #ef4444;">*</span>`;
      }
      if (elements.camposMontos) elements.camposMontos.style.display = 'flex';
      if (elements.camposMontosExtra) elements.camposMontosExtra.style.display = 'flex';

      if (elements.montosMoneda) elements.montosMoneda.setAttribute('required', 'required');
      if (elements.montosTotal) elements.montosTotal.setAttribute('required', 'required');
      if (elements.montosSinIgv) elements.montosSinIgv.setAttribute('required', 'required');
      if (elements.montosManoObra) elements.montosManoObra.setAttribute('required', 'required');
      if (elements.montosRepuestos) elements.montosRepuestos.setAttribute('required', 'required');

      if (elements.btnSaveDocModal) {
        elements.btnSaveDocModal.innerHTML = `<i data-lucide="save"></i> Guardar`;
      }
    }

    // Reset form
    if (elements.montosMoneda) elements.montosMoneda.value = '';
    if (elements.inputDocInicial) elements.inputDocInicial.value = '';
    if (elements.inputDocCotizacion) elements.inputDocCotizacion.value = '';
    if (elements.montosTotal) elements.montosTotal.value = '';
    if (elements.montosSinIgv) elements.montosSinIgv.value = '';
    if (elements.montosManoObra) elements.montosManoObra.value = '';
    if (elements.montosRepuestos) elements.montosRepuestos.value = '';

    updateIcons();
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

    const isSegunda = !!state.isSegundaFase;
    elements.btnSaveDateModal.disabled = true;
    elements.btnSaveDateModal.textContent = isSegunda
      ? "Guardando y autoaprobando 2da visita en Temis..."
      : "Guardando y autoaprobando en Temis...";

    fetch('/api/save-date', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        wo: state.selectedOT.wo,
        fechaVisita: d,
        ordenTrabajoProveedorId: state.selectedOT.ordenTrabajoProveedorId || "102063",
        isSegundaVisita: isSegunda
      })
    })
    .then(res => res.json())
    .then(res => {
      elements.btnSaveDateModal.disabled = false;
      elements.btnSaveDateModal.textContent = isSegunda ? "Guardar y Autoaprobar 2da Visita" : "Guardar Fecha";

      if (res.success) {
        const parts = d.split('-');
        const formattedDisplay = `${parts[2]}/${parts[1]}/${parts[0]}`;

        state.selectedOT.fechas = formattedDisplay;
        state.selectedOT.estado = isSegunda 
          ? `2da Visita Autoaprobada (${formattedDisplay})` 
          : `Fecha Visita Aprobada (${formattedDisplay})`;

        elements.displayDateText.textContent = isSegunda 
          ? `2da Visita: ${formattedDisplay}` 
          : `Visita Aprobada: ${formattedDisplay}`;
        elements.datePreview.classList.remove('hidden');

        renderDetailTable(state.selectedOT);
        closeModal('modal-date');
        showToast(res.message || (isSegunda 
          ? `Fecha de 2da visita ${formattedDisplay} guardada y autoaprobada en Temis` 
          : `Fecha ${formattedDisplay} guardada en PortalPro y autoaprobada en Temis`), "success");
      } else {
        showToast(res.message || "Error al guardar en PortalPro", "error");
      }
    })
    .catch(err => {
      elements.btnSaveDateModal.disabled = false;
      elements.btnSaveDateModal.textContent = isSegunda ? "Guardar y Autoaprobar 2da Visita" : "Guardar Fecha";
      console.error("Error guardando fecha en PortalPro/Temis:", err);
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
        showToast("Por favor, selecciona una moneda (Soles / Dólares)", "warning");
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
      showToast(state.isSegundaFase ? "Por favor, adjunta el Acta de Conformidad" : "Por favor, adjunta el archivo de Cotización", "warning");
      return;
    }

    if (!state.isSegundaFase) {
      mTotal = elements.montosTotal ? elements.montosTotal.value : '';
      mSinIgv = elements.montosSinIgv ? elements.montosSinIgv.value : '';
      mManoObra = elements.montosManoObra ? elements.montosManoObra.value : '';
      mRepuestos = elements.montosRepuestos ? elements.montosRepuestos.value : '';

      if (!mTotal || !mSinIgv || !mManoObra || !mRepuestos) {
        showToast("Por favor, completa todos los campos de montos de cotización", "warning");
        return;
      }
    }

    const parsedTotalUI = parseFloat(mTotal);
    const isSolesUI = moneda === 'SOL' || moneda === 'PEN';
    const willAutoApprove = state.isSegundaFase || (
      !isNaN(parsedTotalUI) &&
      parsedTotalUI >= 0 &&
      parsedTotalUI <= 350 &&
      (isSolesUI || parsedTotalUI === 0)
    );

    elements.btnSaveDocModal.disabled = true;
    const loadingText = state.isSegundaFase
      ? 'Validando autónomamente en Temis...'
      : (willAutoApprove ? 'Enviando y autoaprobando en Temis...' : 'Enviando documentación...');
    elements.btnSaveDocModal.innerHTML = `<i data-lucide="loader-2"></i> ${loadingText}`;
    updateIcons();

    try {
      const docInicialBase64 = await readFileAsBase64(docInicialFile);
      const cotizacionBase64 = await readFileAsBase64(cotizacionFile);

      const payload = {
        ordenTrabajoProveedorId: state.selectedOT.ordenTrabajoProveedorId || "102063",
        wo: state.selectedOT.wo,
        isSegundaFase: !!state.isSegundaFase,
        fechaPrimeraVisita: state.selectedOT.fechas || '',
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
      elements.btnSaveDocModal.innerHTML = state.isSegundaFase 
        ? '<i data-lucide="shield-check"></i> Subir y Validar Autónomamente' 
        : '<i data-lucide="save"></i> Guardar';
      updateIcons();

      if (data.success) {
        state.selectedOT.doc = `${docInicialFile.name} + ${cotizacionFile.name}`;

        if (!state.isSegundaFase && data.autoApproved === false) {
          state.selectedOT.estado = data.nuevoEstado || 'Cot. Enviada Pen. Aprob.';
          state.selectedOT.subEstado = data.nuevoEstado || 'Cot. Enviada Pen. Aprob.';
          elements.displayDocText.textContent = 'Informe + Cotización Enviados (Sin autoaprobar > S/ 350)';
          elements.docPreview.classList.remove('hidden');

          renderDetailTable(state.selectedOT);
          closeModal('modal-doc');
          showToast(data.message || 'Documentación y cotización enviadas. Monto mayor a S/ 350: no se realizó autoaprobación.', "info");
        } else if (!state.isSegundaFase && !data.isMontoCero) {
          state.selectedOT.estado = data.nuevoEstado || 'Terminado';
          state.selectedOT.subEstado = data.nuevoEstado || 'Terminado';
          elements.displayDocText.textContent = `Informe + Cotización Aprobados (${state.selectedOT.estado})`;
          elements.docPreview.classList.remove('hidden');

          closeModal('modal-doc');
          showToast(data.message || 'Documentación inicial aprobada y OT en estado Terminado. Ahora puede asignar la 2da visita y subir documentos finales.', "success");

          // Activa inmediatamente el flujo de Segunda Fase en la interfaz
          selectOT(state.selectedOT);
        } else {
          state.selectedOT.estado = data.nuevoEstado || 'Validado y Conforme';
          state.selectedOT.subEstado = data.nuevoEstado || 'Validado y Conforme';
          if (data.fechaEjecucion && (!state.selectedOT.fechas || state.selectedOT.fechas === '-')) {
            state.selectedOT.fechas = data.fechaEjecucion;
          }
          elements.displayDocText.textContent = data.isMontoCero
            ? `Cotización 0: Validado y Conforme (${data.fechaEjecucion || state.selectedOT.fechas || ''})`
            : 'Docs: Validado y Conforme';
          elements.docPreview.classList.remove('hidden');

          renderDetailTable(state.selectedOT);
          selectOT(state.selectedOT);
          closeModal('modal-doc');
          showToast(data.message || 'OT en estado Validado y Conforme exitosamente en Temis SGI', "success");
        }
      } else {
        showToast(data.message || "Error al transmitir a PortalPro/Temis", "error");
      }
    } catch (err) {
      elements.btnSaveDocModal.disabled = false;
      elements.btnSaveDocModal.innerHTML = state.isSegundaFase 
        ? '<i data-lucide="shield-check"></i> Subir y Validar Autónomamente' 
        : '<i data-lucide="save"></i> Guardar';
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
