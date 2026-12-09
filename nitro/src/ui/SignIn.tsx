// The sign-in window, laid out like a standard macOS account form: the app's symbol and a title,
// right-aligned labels beside real text fields (NSTextField, and NSSecureTextField for the
// password), an inline error, and a default Sign In button that Return presses, with a spinner
// beside it while the server answers.
import { useEffect, useRef, useState } from 'react'
import { Button, ProgressIndicator } from 'nitro-ui-desktop'
import { Text, View } from 'nitro-ui-renderer'
import { TextField, type TextFieldHandle } from 'app-nookkit'
import { Icon } from './Cover'
import { useTheme, type Theme } from './theme'

const LABEL = 90
const FIELD = 280

function Row({ t, label, children }: { t: Theme; label: string; children: React.ReactNode }) {
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text fontSize={13} color={t.label} textAlign="end" layout={{ width: LABEL }}>{label}</Text>
      <View layout={{ width: FIELD }}>{children}</View>
    </View>
  )
}

export function SignIn({ initialServer, ended, onSignIn }: {
  initialServer: string
  ended: boolean
  onSignIn: (server: string, username: string, password: string) => Promise<string>
}) {
  const t = useTheme()
  const [server, setServer] = useState(initialServer)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(ended ? 'Your session has ended. Sign in again.' : '')
  const first = useRef<TextFieldHandle | null>(null)
  const user = useRef<TextFieldHandle | null>(null)

  useEffect(() => {
    const id = setTimeout(() => { (initialServer ? user : first).current?.focus() }, 50)
    return () => clearTimeout(id)
  }, [initialServer])

  const ready = !busy && !!server.trim() && !!username.trim()
  const submit = async () => {
    if (!ready) return
    setBusy(true)
    setError('')
    const message = await onSignIn(server, username, password)
    setBusy(false)
    setError(message)
  }

  return (
    <View layout={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 }} style={{ background: t.canvas }}>
      <View layout={{ width: LABEL + 8 + FIELD, gap: 20 }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Icon name="headphones.circle.fill" size={56} color={t.accent} />
          <View layout={{ flex: 1, gap: 3 }}>
            <Text fontSize={15} fontWeight="bold" color={t.label}>Sign In to Audiobookshelf</Text>
            <Text fontSize={12} color={t.secondary}>Enter your server’s address and the user name and password of your account.</Text>
          </View>
        </View>
        <View layout={{ gap: 10 }}>
          <Row t={t} label="Server:">
            <TextField ref={first} value={server} placeholder="http://192.168.1.10:13378" accessibilityLabel="Server" disabled={busy} onChange={setServer} />
          </Row>
          <Row t={t} label="User Name:">
            <TextField ref={user} value={username} placeholder="Required" accessibilityLabel="User Name" disabled={busy} onChange={setUsername} />
          </Row>
          <Row t={t} label="Password:">
            <TextField value={password} secure placeholder="Required" accessibilityLabel="Password" disabled={busy} onChange={setPassword} />
          </Row>
        </View>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 }}>
          <View layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {error && !busy ? (
              <>
                <Icon name="exclamationmark.triangle.fill" size={14} color={t.red} />
                <Text fontSize={12} color={t.red} layout={{ flex: 1 }}>{error}</Text>
              </>
            ) : null}
          </View>
          {busy ? <ProgressIndicator variant="spinner" indeterminate size="small" accessibilityLabel="Signing In" /> : null}
          <Button title="Sign In" variant="default" disabled={!ready} onPress={submit} accessibilityLabel="Sign In" layout={{ minWidth: 90 }} />
        </View>
      </View>
    </View>
  )
}
