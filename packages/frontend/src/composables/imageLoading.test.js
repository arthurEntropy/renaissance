import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createRenderer, h, nextTick, ref } from 'vue'
import { createServer } from 'vite'
import { useNearViewport } from './useNearViewport.js'

const renderer = createRenderer({
  createElement: () => ({}),
  insert: () => {},
  remove: () => {},
  setElementText: () => {},
  patchProp: () => {},
  createText: () => ({}),
  setText: () => {},
  createComment: () => ({}),
  setComment: () => {},
  parentNode: () => null,
  nextSibling: () => null
})

function mount(setup) {
  const app = renderer.createApp({ setup })
  app.mount({})
  return app
}

test('offscreen elements share an observer and are released when revealed or unmounted', async () => {
  const original = globalThis.IntersectionObserver
  const instances = []
  class Observer {
    constructor(callback, options) {
      this.callback = callback
      this.options = options
      this.targets = new Set()
      instances.push(this)
    }
    observe(target) { this.targets.add(target) }
    unobserve(target) { this.targets.delete(target) }
  }
  globalThis.IntersectionObserver = Observer

  let first, second
  const makeComponent = (save) => () => {
    const element = ref(null)
    save(useNearViewport(element))
    return () => h('div', { ref: element })
  }
  const app1 = mount(makeComponent(value => { first = value }))
  const app2 = mount(makeComponent(value => { second = value }))
  try {
    assert.equal(instances.length, 1)
    assert.equal(instances[0].options.rootMargin, '600px')
    assert.equal(instances[0].targets.size, 2)
    assert.equal(first.value, false)
    assert.equal(second.value, false)
    const [target] = instances[0].targets
    instances[0].callback([{ target, isIntersecting: true }])
    assert.equal(first.value, true)
    assert.equal(second.value, false)
    assert.equal(instances[0].targets.size, 1)
    app2.unmount()
    assert.equal(instances[0].targets.size, 0)
  } finally {
    app1.unmount()
    globalThis.IntersectionObserver = original
  }
})

test('visibility falls back to loading when IntersectionObserver is unavailable', () => {
  const original = globalThis.IntersectionObserver
  delete globalThis.IntersectionObserver
  let visible
  const app = mount(() => {
    const element = ref(null)
    visible = useNearViewport(element)
    return () => h('div', { ref: element })
  })
  try {
    assert.equal(visible.value, true)
  } finally {
    app.unmount()
    globalThis.IntersectionObserver = original
  }
})

test('progressive loading waits for visibility and ignores a stale decoded image', async () => {
  const server = await createServer({
    configFile: false,
    appType: 'custom',
    server: { middlewareMode: true },
    logLevel: 'silent',
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('../', import.meta.url)),
        '@shared': fileURLToPath(new URL('../../../../shared/', import.meta.url))
      }
    }
  })
  const originalImage = globalThis.Image
  const images = []
  let finishDecode
  globalThis.Image = class {
    constructor() { images.push(this) }
    decode() { return new Promise(resolve => { finishDecode = resolve }) }
  }
  let app
  try {
    const { useProgressiveOptimizedImage } = await server.ssrLoadModule(
      fileURLToPath(new URL('./useOptimizedImage.js', import.meta.url))
    )
    const open = ref(false)
    const url = 'https://images.renaissancegame.com/midjourney/v1/b380594a-e352-4deb-b7b0-c3fff0095472/3/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/original.png'
    let image
    app = mount(() => {
      image = useProgressiveOptimizedImage(() => open.value ? url : '', {
        previewContext: 'large',
        finalContext: 'xlarge'
      })
      return () => h('div')
    })
    assert.equal(images.length, 0)
    open.value = true
    await nextTick()
    assert.match(images[0].src, /w2048\.webp$/)
    assert.match(image.activeUrl.value, /w1024\.webp$/)
    const loading = images[0].onload()
    open.value = false
    await nextTick()
    finishDecode()
    await loading
    assert.equal(image.isFinalLoaded.value, false)
    assert.equal(image.activeUrl.value, '')
    open.value = true
    await nextTick()
    assert.equal(images.length, 2)
    const reloading = images[1].onload()
    finishDecode()
    await reloading
    assert.match(image.activeUrl.value, /w2048\.webp$/)
  } finally {
    app?.unmount()
    globalThis.Image = originalImage
    await server.close()
  }
})
