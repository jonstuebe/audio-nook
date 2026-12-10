import { DesktopApp } from 'nitro-ui-desktop'
import { registerApp } from 'nitro-ui-renderer'
import { App } from './App'
import { BUNDLE_ID } from './identity'

// One copy at a time: a second launch quits and brings this one forward.
try {
  if (!DesktopApp.requestSingleInstanceLock(BUNDLE_ID)) DesktopApp.quit()
  else DesktopApp.onSecondInstance(() => DesktopApp.activate())
} catch (e) {
  console.warn('[app] single-instance lock unavailable', e)
}

registerApp(App)
