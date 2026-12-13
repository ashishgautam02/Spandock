import { endSpan } from '@spandock/core'
import { startClientSpan } from '../span'
import { getTransport, getClientConfig } from '../config'
import { getElementDescriptor } from '../session'

let attached = false

export function patchClicks(): void {
  if (attached || typeof document === 'undefined') return
  attached = true

  document.addEventListener('click', (event) => {
    const config = getClientConfig()
    if (!config?.enabled) return

    const target = event.target
    if (!(target instanceof Element)) return

    const interactive = target.closest('a, button, [role="button"], input[type="submit"], [data-spandock], [data-fluxory]')
    if (!interactive) return

    const descriptor = getElementDescriptor(interactive)
    const span = startClientSpan({
      operationName: `click: ${descriptor}`,
      kind: 'internal',
      serviceType: 'browser',
      attributes: {
        'interaction.type': 'click',
        'interaction.element': descriptor,
        'interaction.tag': interactive.tagName.toLowerCase(),
        'page.url': window.location.pathname,
      },
    })

    endSpan(span, 'ok')
    getTransport()?.add(span)
  }, { capture: true, passive: true })
}
