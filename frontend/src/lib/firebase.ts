import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'

// Plan Spark: solo Authentication + Cloud Firestore (sin Cloud Functions ni Storage).
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
auth.languageCode = 'es'

// Offline-First: caché persistente en IndexedDB compartida entre pestañas.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})

function parsearPuertoEmulador(valor: string | undefined, defecto: number): number {
  const numero = Number.parseInt(valor ?? '', 10)
  return Number.isInteger(numero) && numero > 0 && numero <= 65535 ? numero : defecto
}

// ADR-04: conexión opcional a emuladores locales estrictamente en DEV.
if (import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === 'true') {
  const host = (import.meta.env.VITE_EMULATOR_HOST || '127.0.0.1').trim()
  const puertoFirestore = parsearPuertoEmulador(import.meta.env.VITE_FIRESTORE_EMULATOR_PORT, 8080)
  const puertoAuth = parsearPuertoEmulador(import.meta.env.VITE_AUTH_EMULATOR_PORT, 9099)
  connectFirestoreEmulator(db, host, puertoFirestore)
  connectAuthEmulator(auth, `http://${host}:${puertoAuth}`, { disableWarnings: true })
  console.info(
    `[EMULADOR LOCAL] S.A.B.U.P.C. conectado a Firestore (${host}:${puertoFirestore}) y Auth (${host}:${puertoAuth}).`,
  )
}
