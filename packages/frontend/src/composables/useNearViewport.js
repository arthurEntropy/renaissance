import { onBeforeUnmount, onMounted, ref } from 'vue'

let observer
const pending = new Map()

export function useNearViewport(element) {
  const isNearViewport = ref(false)
  let observedElement

  onMounted(() => {
    observedElement = element.value
    if (!observedElement || typeof IntersectionObserver === 'undefined') {
      isNearViewport.value = true
      return
    }

    if (!observer) {
      observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const reveal = pending.get(entry.target)
          if (!reveal) continue
          pending.delete(entry.target)
          observer.unobserve(entry.target)
          reveal()
        }
      }, { rootMargin: '600px' })
    }

    pending.set(observedElement, () => { isNearViewport.value = true })
    observer.observe(observedElement)
  })

  onBeforeUnmount(() => {
    if (observedElement && pending.delete(observedElement)) {
      observer.unobserve(observedElement)
    }
  })

  return isNearViewport
}
