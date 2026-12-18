const MESSAGE_KEY = 'tabletop:conflict'

function reloadWithNotice(message) {
  try {
    sessionStorage.setItem(MESSAGE_KEY, message)
  } catch (error) {
    console.error('Could not retain tabletop conflict notice:', error)
  }
  window.location.reload()
}

export function reloadForTabletopConflict() {
  reloadWithNotice('The tabletop changed elsewhere. Your unsaved changes were discarded and the latest version was loaded.')
}

export function reloadForCharacterConflict() {
  reloadWithNotice('The character changed elsewhere. Your unsaved changes were discarded and the latest version was loaded.')
}

export function takeTabletopConflictNotice() {
  try {
    const message = sessionStorage.getItem(MESSAGE_KEY)
    sessionStorage.removeItem(MESSAGE_KEY)
    return message
  } catch (error) {
    console.error('Could not read tabletop conflict notice:', error)
    return null
  }
}
