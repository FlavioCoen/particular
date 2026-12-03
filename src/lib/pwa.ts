import { useSyncExternalStore } from 'react'

export const APP_VERSION = '2026.12.03.2'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export interface PwaState {
  appVersion: string
  latestVersion: string | null
  updateAvailable: boolean
  canInstall: boolean
  isStandalone: boolean
  isIos: boolean
  checking: boolean
  updating: boolean
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { standalone?: boolean }
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    nav.standalone === true
  )
}

function detectIos(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !('MSStream' in window)
}

let state: PwaState = {
  appVersion: APP_VERSION,
  latestVersion: null,
  updateAvailable: false,
  canInstall: false,
  isStandalone: detectStandalone(),
  isIos: detectIos(),
  checking: false,
  updating: false,
}

let initialized = false
let deferredPrompt: BeforeInstallPromptEvent | null = null
let swRegistration: ServiceWorkerRegistration | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) {
    listener()
  }
}

function setState(patch: Partial<PwaState>) {
  state = { ...state, ...patch }
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot(): PwaState {
  return state
}

export function usePwaState(): PwaState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

export async function checkAppVersion(): Promise<{
  updateAvailable: boolean
  latestVersion: string | null
}> {
  if (typeof window === 'undefined') {
    return { updateAvailable: false, latestVersion: null }
  }
  setState({ checking: true })
  try {
    const response = await fetch(`./version.json?t=${Date.now()}`, {
      cache: 'no-store',
    })
    if (!response.ok) {
      setState({ checking: false })
      return {
        updateAvailable: state.updateAvailable,
        latestVersion: state.latestVersion,
      }
    }
    const data = (await response.json()) as { version?: string }
    const remoteVersion =
      typeof data?.version === 'string' ? data.version.trim() : null
    const updateAvailable = Boolean(remoteVersion && remoteVersion !== APP_VERSION)
    setState({
      checking: false,
      latestVersion: remoteVersion ?? APP_VERSION,
      updateAvailable,
    })
    return {
      updateAvailable,
      latestVersion: remoteVersion ?? APP_VERSION,
    }
  } catch {
    setState({ checking: false })
    return {
      updateAvailable: state.updateAvailable,
      latestVersion: state.latestVersion,
    }
  }
}

export function initPwa() {
  if (typeof window === 'undefined' || initialized) return
  initialized = true

  setState({
    isStandalone: detectStandalone(),
    isIos: detectIos(),
  })

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register(`./sw.js?v=${encodeURIComponent(APP_VERSION)}`, { scope: './' })
      .then((registration) => {
        swRegistration = registration
        registration.update().catch(() => {})
      })
      .catch(() => {})
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    setState({ canInstall: true })
  })

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    setState({ canInstall: false, isStandalone: true })
  })

  const displayMedia = window.matchMedia?.('(display-mode: standalone)')
  displayMedia?.addEventListener?.('change', () => {
    setState({ isStandalone: detectStandalone() })
  })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkAppVersion()
    }
  })

  void checkAppVersion()
}

export async function installApp(): Promise<boolean> {
  if (!deferredPrompt) return false
  try {
    await deferredPrompt.prompt()
    const choice = await deferredPrompt.userChoice
    deferredPrompt = null
    setState({
      canInstall: false,
      isStandalone: choice.outcome === 'accepted' || detectStandalone(),
    })
    return choice.outcome === 'accepted'
  } catch {
    deferredPrompt = null
    setState({ canInstall: false })
    return false
  }
}

export async function updateAppNow(): Promise<void> {
  if (typeof window === 'undefined') return
  setState({ updating: true })
  try {
    if (swRegistration) {
      await swRegistration.update().catch(() => {})
    } else if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker
        .getRegistration('./')
        .catch(() => undefined)
      await reg?.update().catch(() => {})
    }
    if ('caches' in window) {
      const keys = await caches.keys()
      await Promise.all(keys.map((key) => caches.delete(key)))
    }
  } finally {
    const url = new URL(window.location.href)
    url.searchParams.set('v', String(Date.now()))
    window.location.replace(url.toString())
  }
}
