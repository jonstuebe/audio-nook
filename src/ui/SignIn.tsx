// The contents of the sign-in window: a small, fixed-size window like a Mac account sign-in panel.
// The app's icon and one line at the top, right-aligned labels beside real text fields
// (an NSComboBox for the server, listing the servers signed in to before; NSTextField for the
// username and NSSecureTextField for the password), an inline error, and Cancel and Sign In at the
// bottom right. Sign In is the default button (Return); Escape in a text field presses Cancel.
import { useEffect, useRef, useState } from 'react'
import { Button, ComboBox, ProgressIndicator } from 'nitro-ui-desktop'
import { Image, Text, View } from 'nitro-ui-renderer'
import { ImageFactory, ImageLoader } from 'nitro-ui-renderer/hybrids'
import { TextField, type TextFieldHandle } from 'app-nookkit'
import { Icon } from './Cover'
import { useTheme, type Theme } from './theme'

// The app's own icon (AppIcon.icns in the bundle's Resources), as macOS sign-in panels show it.
const appIcon = (() => {
  try { return ImageFactory.hasResource('AppIcon') ? new ImageLoader(() => ImageFactory.loadFromResourcesAsync('AppIcon')) : undefined } catch { return undefined }
})()

/** The sign-in window's content size, in points. */
export const SIGN_IN_SIZE = { width: 420, height: 290 }

const LABEL = 84

function Row({ t, label, children }: { t: Theme; label: string; children: React.ReactNode }) {
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Text fontSize={13} color={t.label} textAlign="end" layout={{ width: LABEL }}>{label}</Text>
      <View layout={{ flex: 1 }}>{children}</View>
    </View>
  )
}

export function SignIn({ initialServer, recentServers, ended, onSignIn, onCancel }: {
  initialServer: string
  recentServers: string[]
  ended: boolean
  onSignIn: (server: string, username: string, password: string) => Promise<string>
  onCancel: () => void
}) {
  const t = useTheme()
  const [server, setServer] = useState(initialServer)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(ended ? 'Your session has ended. Sign in again.' : '')
  const user = useRef<TextFieldHandle | null>(null)

  // With a server already filled in, start in Username; otherwise AppKit starts in the server box.
  useEffect(() => {
    if (!initialServer) return
    const id = setTimeout(() => { user.current?.focus() }, 50)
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
    <View layout={{ flex: 1, paddingTop: 18, paddingHorizontal: 20, paddingBottom: 20, gap: 16 }} style={{ background: t.canvas }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {appIcon
          ? <Image image={appIcon} resizeMode="contain" layout={{ width: 56, height: 56 }} />
          : <Icon name="headphones.circle.fill" size={48} color={t.accent} />}
        <View layout={{ flex: 1, gap: 2 }}>
          <Text fontSize={13} fontWeight="bold" color={t.label}>Sign in to your Audiobookshelf server.</Text>
          <Text fontSize={11} color={t.secondary}>Audio Nook keeps your sign-in in your keychain.</Text>
        </View>
      </View>
      <View layout={{ gap: 8 }}>
        <Row t={t} label="Server:">
          <ComboBox items={recentServers} value={server} placeholder="http://192.168.1.10:13378" accessibilityLabel="Server" tooltip="Your Audiobookshelf server’s address" disabled={busy} onValueChange={setServer} />
        </Row>
        <Row t={t} label="Username:">
          <TextField ref={user} value={username} placeholder="Required" accessibilityLabel="Username" disabled={busy} onChange={setUsername} onCancel={onCancel} />
        </Row>
        <Row t={t} label="Password:">
          <TextField value={password} secure placeholder="Required" accessibilityLabel="Password" disabled={busy} onChange={setPassword} onCancel={onCancel} />
        </Row>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 16, marginLeft: LABEL + 8 }}>
          {error && !busy ? (
            <>
              <Icon name="exclamationmark.triangle.fill" size={12} color={t.red} />
              <Text fontSize={11} color={t.red} layout={{ flex: 1 }}>{error}</Text>
            </>
          ) : null}
        </View>
      </View>
      <View layout={{ flex: 1 }} />
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View layout={{ flex: 1 }} />
        {busy ? <ProgressIndicator variant="spinner" indeterminate size="small" accessibilityLabel="Signing In" /> : null}
        <Button title="Cancel" onPress={onCancel} accessibilityLabel="Cancel" layout={{ minWidth: 80 }} />
        <Button title="Sign In" variant="default" disabled={!ready} onPress={submit} accessibilityLabel="Sign In" layout={{ minWidth: 80 }} />
      </View>
    </View>
  )
}
