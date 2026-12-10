// Two windows, like a Mac app that needs an account: while signed out the main window is hidden
// and a small, fixed-size sign-in window (its own NSWindow, from createDesktopWindow) asks for the
// server and account. Signing in closes it and shows the main window; signing out does the reverse.
import { useEffect, useRef, useState } from 'react'
import { createDesktopWindow, DesktopApp, type DesktopWindow } from 'nitro-ui-desktop'
import { View } from 'nitro-ui-renderer'
import { NookSystem } from 'app-nookkit'
import { loadStore } from './data/store'
import { abs, prefs } from './platform'
import { onSignedOut } from './ui/hooks'
import { Main } from './ui/Main'
import { SignIn, SIGN_IN_SIZE } from './ui/SignIn'
import { useTheme } from './ui/theme'
import { IS_DEV } from './identity'

/** The dev build starts with the local mock server filled in (bun run mock, or test/mock.ts). */
const DEV_SERVER = 'http://127.0.0.1:13378'

type Session = ReturnType<typeof abs.session>

export function App() {
  const t = useTheme()
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<Session>(() => ({ signedIn: false, server: '', username: '', ended: false }))
  const signInWindow = useRef<DesktopWindow | null>(null)

  useEffect(() => {
    loadStore().then(() => {
      setSession(abs.session())
      setReady(true)
    })
    return onSignedOut(() => setSession(abs.session()))
  }, [])

  useEffect(() => {
    if (!ready) return
    NookSystem.setMainWindowVisible(session.signedIn)
    if (session.signedIn) {
      const open = signInWindow.current
      signInWindow.current = null
      open?.close()
      return
    }
    if (signInWindow.current) return
    let signedIn = false
    const win = createDesktopWindow(
      {
        title: 'Audio Nook',
        width: SIGN_IN_SIZE.width,
        height: SIGN_IN_SIZE.height,
        resizable: false,
        minimizable: false,
        closable: true,
      },
      () => (
        <SignIn
          initialServer={session.server || (IS_DEV ? DEV_SERVER : '')}
          recentServers={prefs.get<string[]>('recentServers', session.server ? [session.server] : [])}
          ended={session.ended}
          onCancel={() => DesktopApp.quit()}
          onSignIn={async (server, username, password) => {
            const reply = await abs.login(server, username, password)
            if (reply.ok) {
              const recent = prefs.get<string[]>('recentServers', [])
              prefs.set('recentServers', [server.trim(), ...recent.filter((s) => s !== server.trim())].slice(0, 5))
              signedIn = true
              setSession(abs.session())
            }
            return reply.error
          }}
        />
      ),
    )
    // Closing the sign-in window without signing in leaves nothing to show, so quit, like Cancel.
    win.onClose(() => {
      if (signInWindow.current === win) signInWindow.current = null
      if (!signedIn && !abs.session().signedIn) DesktopApp.quit()
    })
    win.show()
    win.focus()
    signInWindow.current = win
  }, [ready, session.signedIn])

  if (!ready || !session.signedIn) return <View layout={{ flex: 1 }} style={{ background: t.canvas }} />
  return (
    <Main
      session={session}
      onSignOut={async () => {
        await abs.logout()
        setSession(abs.session())
      }}
    />
  )
}
