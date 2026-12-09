import { useEffect, useState } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { loadStore } from './data/store'
import { abs } from './platform'
import { onSignedOut } from './ui/hooks'
import { Main } from './ui/Main'
import { SignIn } from './ui/SignIn'
import { useTheme } from './ui/theme'

export function App() {
  const t = useTheme()
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState(() => ({ signedIn: false, server: '', username: '', ended: false }))

  useEffect(() => {
    loadStore().then(() => {
      setSession(abs.session())
      setReady(true)
    })
    return onSignedOut(() => setSession(abs.session()))
  }, [])

  if (!ready) return <View layout={{ flex: 1 }} style={{ background: t.canvas }} />
  if (!session.signedIn) {
    return (
      <SignIn
        initialServer={session.server}
        ended={session.ended}
        onSignIn={async (server, username, password) => {
          const reply = await abs.login(server, username, password)
          if (reply.ok) setSession(abs.session())
          return reply.error
        }}
      />
    )
  }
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
