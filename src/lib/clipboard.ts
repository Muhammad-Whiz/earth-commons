// Shared clipboard helper for copy-to-clipboard features.
// The async Clipboard API can be unavailable (permissions, insecure context),
// so an honest execCommand fallback keeps the feature working everywhere.

export async function copyText(text: string): Promise<boolean> {
 if (typeof navigator !== 'undefined' && navigator.clipboard) {
  try {
   await navigator.clipboard.writeText(text)
   return true
  } catch {
   // fall through to the legacy path
  }
 }
 try {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  const ok = document.execCommand('copy')
  document.body.removeChild(ta)
  return ok
 } catch {
  return false
 }
}
