(function () {
  'use strict'

  const CLAVE_REBACE = 'sabupc_rebace_version_v1'
  const PREFIJO_CACHE = 'sabupc_'

  const btnReparar = document.getElementById('btn-reparar')
  const listaProgreso = document.getElementById('lista-progreso')
  const resumenEstado = document.getElementById('resumen-estado')
  const linkVolver = document.getElementById('link-volver')

  if (!btnReparar || !listaProgreso || !resumenEstado) {
    return
  }

  let enCurso = false

  function agregarPaso(texto, tipo) {
    const li = document.createElement('li')
    li.textContent = texto
    if (tipo === 'ok') {
      li.className = 'paso-ok'
    } else if (tipo === 'aviso') {
      li.className = 'paso-aviso'
    } else {
      li.className = 'paso-pendiente'
    }
    listaProgreso.appendChild(li)
  }

  function borrarBaseIndexedDb(nombre) {
    return new Promise(function (resolve) {
      try {
        const req = window.indexedDB.deleteDatabase(nombre)
        let finalizado = false
        const terminar = function (estado) {
          if (finalizado) return
          finalizado = true
          resolve(estado)
        }
        req.onsuccess = function () {
          terminar('ok')
        }
        req.onerror = function () {
          terminar('error')
        }
        req.onblocked = function () {
          terminar('bloqueada')
        }
        window.setTimeout(function () {
          terminar('timeout')
        }, 2500)
      } catch {
        resolve('error')
      }
    })
  }

  async function ejecutarReparacion() {
    if (enCurso) return
    enCurso = true
    btnReparar.setAttribute('disabled', 'true')
    btnReparar.textContent = 'Reparando...'
    listaProgreso.textContent = ''
    resumenEstado.textContent = ''

    // 1. Service Workers
    if ('serviceWorker' in navigator) {
      try {
        const registros = await navigator.serviceWorker.getRegistrations()
        await Promise.all(
          registros.map(function (reg) {
            return reg.unregister()
          }),
        )
        agregarPaso(
          'Service Workers desregistrados (' + registros.length + ').',
          'ok',
        )
      } catch {
        agregarPaso('No se pudieron desregistrar todos los Service Workers.', 'aviso')
      }
    } else {
      agregarPaso('Service Worker no disponible en este navegador.', 'pendiente')
    }

    // 2. Cache Storage
    if ('caches' in window) {
      try {
        const nombres = await window.caches.keys()
        await Promise.all(
          nombres.map(function (nombre) {
            return window.caches.delete(nombre)
          }),
        )
        agregarPaso('Cachés del navegador eliminadas (' + nombres.length + ').', 'ok')
      } catch {
        agregarPaso('No se pudo limpiar Cache Storage por completo.', 'aviso')
      }
    } else {
      agregarPaso('Cache Storage no disponible en este navegador.', 'pendiente')
    }

    // 3. localStorage (solo claves de caché de S.A.B.U.P.C.) y sessionStorage
    try {
      let eliminadas = 0
      const claves = []
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i)
        if (k && (k === CLAVE_REBACE || k.indexOf(PREFIJO_CACHE) === 0)) {
          claves.push(k)
        }
      }
      for (let j = 0; j < claves.length; j++) {
        window.localStorage.removeItem(claves[j])
        eliminadas++
      }
      agregarPaso(
        'Claves temporales de caché en localStorage limpiadas (' + eliminadas + ').',
        'ok',
      )
    } catch {
      agregarPaso('No fue posible acceder a localStorage.', 'aviso')
    }

    try {
      window.sessionStorage.clear()
      agregarPaso('Almacenamiento temporal de sesión limpiado.', 'ok')
    } catch {
      agregarPaso('No fue posible limpiar sessionStorage.', 'aviso')
    }

    // 4. Bases IndexedDB locales de Firestore
    if ('indexedDB' in window) {
      if (typeof window.indexedDB.databases === 'function') {
        try {
          const bases = await window.indexedDB.databases()
          const basesFirestore = bases.filter(function (b) {
            return b && typeof b.name === 'string' && b.name.indexOf('firestore') === 0
          })
          let limpiadas = 0
          let bloqueadas = 0
          for (let i = 0; i < basesFirestore.length; i++) {
            const estado = await borrarBaseIndexedDb(basesFirestore[i].name)
            if (estado === 'ok') {
              limpiadas++
            } else if (estado === 'bloqueada' || estado === 'timeout') {
              bloqueadas++
            }
          }
          if (bloqueadas > 0) {
            agregarPaso(
              'IndexedDB de Firestore parcialmente bloqueada por otra pestaña (' +
                bloqueadas +
                '). Cierra otras pestañas de S.A.B.U.P.C. si persiste el problema.',
              'aviso',
            )
          } else {
            agregarPaso(
              'Bases IndexedDB de Firestore limpiadas (' + limpiadas + ').',
              'ok',
            )
          }
        } catch {
          agregarPaso('No se pudo listar IndexedDB de Firestore en este navegador.', 'aviso')
        }
      } else {
        agregarPaso(
          'Este navegador no expone listado automático de IndexedDB; se limpió el resto de cachés.',
          'pendiente',
        )
      }
    }

    resumenEstado.textContent =
      'Limpieza terminada. Toca "Volver a S.A.B.U.P.C." para cargar la versión actualizada.'
    btnReparar.textContent = 'Limpieza completada'
    if (linkVolver) {
      linkVolver.setAttribute('href', '/?reparado=' + Date.now())
      linkVolver.focus()
    }
    enCurso = false
  }

  btnReparar.addEventListener('click', function () {
    void ejecutarReparacion()
  })
})()
