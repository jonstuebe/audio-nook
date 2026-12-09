import { useRef, useState } from 'react'
import { Button } from 'nitro-ui-desktop'
import { ScrollView, ScrollViewContent, Text, TextInput, View } from 'nitro-ui-renderer'
import type { TextInputEdit } from 'nitro-ui-renderer'
import { Icon } from './Cover'
import { useTheme, type Theme } from './theme'

// NitroUI's TextInput has no secure entry, so the password field shows bullets and keeps the
// real text here: each edit is the change between what the field showed and what it proposes.
function applyMasked(real: string, edit: TextInputEdit): string {
  const was = edit.text, now = edit.proposedText
  let p = 0
  while (p < was.length && p < now.length && was[p] === now[p]) p++
  let s = 0
  while (s < was.length - p && s < now.length - p && was[was.length - 1 - s] === now[now.length - 1 - s]) s++
  const inserted = now.slice(p, now.length - s)
  return real.slice(0, p) + inserted + real.slice(real.length - s)
}

function Field({ t, label, children }: { t: Theme; label: string; children: React.ReactNode }) {
  return (
    <View layout={{ gap: 6 }}>
      <Text fontSize={11} fontWeight="semibold" color={t.secondary}>{label.toUpperCase()}</Text>
      <View style={{ background: t.fill, cornerRadius: 8, borderColor: t.separator }} layout={{ borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 }}>
        {children}
      </View>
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
  const password = useRef('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(ended ? 'Your session has ended. Sign in again.' : '')

  const submit = async () => {
    if (busy || !server.trim() || !username.trim()) return
    setBusy(true)
    setError('')
    const message = await onSignIn(server, username, password.current)
    setBusy(false)
    setError(message)
  }

  return (
    <View layout={{ flex: 1 }} style={{ background: t.canvas }}>
    <ScrollView>
      <ScrollViewContent layout={{ alignItems: 'center', paddingTop: 72, paddingHorizontal: 24, paddingBottom: 24, gap: 6 }}>
        <Icon name="headphones" size={48} color={t.accent} />
        <Text fontSize={26} fontWeight="bold" color={t.label} layout={{ marginTop: 8 }}>Sign In to Audiobookshelf</Text>
        <Text fontSize={13} color={t.secondary}>Enter your server’s address and your account.</Text>
        <View layout={{ width: 380, gap: 14, marginTop: 24 }}>
          <Field t={t} label="Server">
            <TextInput placeholder="http://192.168.1.10:13378" defaultValue={initialServer} onTextChanged={(c) => setServer(c.text)} />
          </Field>
          <Field t={t} label="Username">
            <TextInput placeholder="Username" onTextChanged={(c) => setUsername(c.text)} />
          </Field>
          <Field t={t} label="Password">
            <TextInput
              placeholder="Password"
              onBeforeTextChange={(edit) => {
                password.current = applyMasked(password.current, edit)
                return '•'.repeat(password.current.length)
              }}
            />
          </Field>
          <Text fontSize={12} color={error && !busy ? t.red : t.secondary} layout={{ minHeight: 16 }}>
            {error && !busy ? error : busy ? 'Signing in…' : ''}
          </Text>
          <View layout={{ alignItems: 'flex-end' }}>
            <Button title="Sign In" variant="default" disabled={busy || !server.trim() || !username.trim()} onPress={submit} accessibilityLabel="Sign In" />
          </View>
        </View>
      </ScrollViewContent>
    </ScrollView>
    </View>
  )
}
