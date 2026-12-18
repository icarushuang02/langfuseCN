// 入口：判断是否为 Langfuse 页面，挂载悬浮窗，监听 DOM 变化增量翻译
(() => {
  if (globalThis.__langfuseZhStarted) return
  globalThis.__langfuseZhStarted = true

  const zh = globalThis.LangfuseZh
  const fab = globalThis.LangfuseZhFab
  const KEYS = ["enabled", "hostWhitelist", "userDict", "debug", "fabHidden", "fabPos"]
  const state = { active: false, enabled: true, settings: {}, dead: false }
  let observer = null
  let pending = new Set()
  let scheduled = false

  // 扩展被重新加载/更新后，旧页面里的 chrome.* API 全部失效，
  // 此时继续调用会抛 "Extension context invalidated"，需要安静降级并提示用户刷新。
  function ctxAlive() {
    if (state.dead) return false
    try {
      if (chrome && chrome.runtime && chrome.runtime.id) return true
    } catch {}
    state.dead = true
    teardown()
    return false
  }

  function teardown() {
    try { observer && observer.disconnect() } catch {}
    observer = null
    pending.clear()
    scheduled = false
    try {
      fab.banner("扩展已更新，请刷新页面以启用最新翻译", "刷新", () => location.reload())
    } catch {}
  }

  function load(keys) {
    return new Promise(resolve => {
      if (!ctxAlive()) return resolve({})
      try { chrome.storage.local.get(keys, resolve) } catch { resolve({}) }
    })
  }

  function save(obj) {
    if (!ctxAlive()) return Promise.resolve()
    return new Promise(resolve => {
      try { chrome.storage.local.set(obj, resolve) } catch { resolve() }
    })
  }

  // 由于 manifest 匹配所有 http(s) 页面，这里只在白名单域名或识别为 Langfuse 的页面上激活
  function isWhitelisted() {
    const list = state.settings.hostWhitelist
    return Array.isArray(list) && list.includes(location.host)
  }

  function looksLikeLangfuse() {
    if (/langfuse/i.test(document.title)) return true
    if (document.querySelector('link[href*="langfuse" i], img[src*="langfuse" i], img[alt*="langfuse" i], meta[content*="langfuse" i]')) return true
    return false
  }

  function flush() {
    scheduled = false
    if (!state.enabled || state.dead) { pending.clear(); return }
    const nodes = pending
    pending = new Set()
    for (const n of nodes) if (n.isConnected) zh.apply(n)
  }

  function queue(node) {
    pending.add(node)
    if (!scheduled) { scheduled = true; requestAnimationFrame(flush) }
  }

  function startObserver() {
    if (observer) return
    observer = new MutationObserver(muts => {
      if (!state.enabled || state.dead) return
      for (const m of muts) {
        if (m.type === "childList") m.addedNodes.forEach(n => { if (n.nodeType === 1 || n.nodeType === 3) queue(n) })
        else if (m.type === "characterData") queue(m.target)
        else if (m.type === "attributes") queue(m.target)
      }
    })
    observer.observe(document.body, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: zh.ATTRS
    })
  }

  function setEnabled(enabled) {
    state.enabled = enabled
    fab.setEnabled(enabled)
    if (enabled) zh.apply(document.body)
    else zh.restore()
  }

  function copyText(text) {
    // 内网 http 页面不是安全上下文，navigator.clipboard 不可用，退回 execCommand
    const ta = document.createElement("textarea")
    ta.value = text
    ta.style.cssText = "position:fixed;left:-9999px;top:0"
    document.documentElement.append(ta)
    ta.select()
    let ok = false
    try { ok = document.execCommand("copy") } catch {}
    ta.remove()
    return ok
  }

  const fabHandlers = {
    onToggle: () => { if (ctxAlive()) save({ enabled: !state.enabled }) },
    onMove: pos => { if (ctxAlive()) save({ fabPos: pos }) },
    onHide: () => {
      if (!ctxAlive()) return
      save({ fabHidden: true })
      fab.toast && fab.toast("已隐藏，点击浏览器工具栏中的扩展图标可重新显示")
    },
    onOptions: () => {
      if (!ctxAlive()) return
      try { chrome.runtime.sendMessage({ type: "openOptions" }) } catch {}
    },
    onCollect: () => {
      const list = zh.collectUntranslated()
      const exact = {}
      list.forEach(s => { exact[s] = "" })
      const json = JSON.stringify({ exact }, null, 2)
      try { console.log("langfuse-zh: untranslated", list) } catch {}
      fab.toast(copyText(json) ? `已复制 ${list.length} 条未翻译文案（JSON）` : "复制失败，请在控制台查看")
    }
  }

  function showFab() {
    fab.show({ enabled: state.enabled, pos: state.settings.fabPos, handlers: fabHandlers })
  }

  function activate() {
    if (state.active) return
    state.active = true
    zh.configure({ userDict: state.settings.userDict, debug: state.settings.debug })
    state.enabled = state.settings.enabled !== false
    if (!state.settings.fabHidden) showFab()
    if (state.enabled) zh.apply(document.body)
    startObserver()
    try { globalThis.langfuseZhDump = zh.collectUntranslated } catch {}
    if (state.settings.debug) try { console.log("langfuse-zh: activated", { host: location.host, enabled: state.enabled }) } catch {}
    // 扩展重新加载后 chrome.runtime.id 变为 undefined，但已注册的监听器不会主动通知，
    // 所以定时探测一次，尽早给出刷新提示。
    setInterval(() => { if (!state.dead) ctxAlive() }, 5000)
  }

  // 页面标题可能由前端稍后设置，短时间内持续观察
  function waitForLangfuse() {
    const titleObserver = new MutationObserver(() => {
      if (looksLikeLangfuse()) { titleObserver.disconnect(); activate() }
    })
    titleObserver.observe(document.head || document.documentElement, { childList: true, subtree: true, characterData: true })
    setTimeout(() => titleObserver.disconnect(), 15000)
  }

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || state.dead) return
      for (const k of Object.keys(changes)) state.settings[k] = changes[k].newValue
      if (!state.active) {
        if (changes.hostWhitelist && isWhitelisted()) activate()
        return
      }
      if (changes.userDict || changes.debug) {
        zh.restore()
        zh.configure({ userDict: state.settings.userDict, debug: state.settings.debug })
        if (state.enabled) zh.apply(document.body)
      }
      if (changes.enabled) setEnabled(changes.enabled.newValue !== false)
      if (changes.fabHidden) changes.fabHidden.newValue ? fab.hide() : showFab()
    })
  } catch {}

  // 点击工具栏图标：未激活的页面强制激活并加入白名单；已激活则切换悬浮窗显示
  try {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || msg.type !== "actionClicked") return
      if (!state.active) {
        const list = Array.isArray(state.settings.hostWhitelist) ? state.settings.hostWhitelist.slice() : []
        if (!list.includes(location.host)) list.push(location.host)
        state.settings.fabHidden = false
        activate()
        save({ hostWhitelist: list, fabHidden: false })
        fab.toast(`已在 ${location.host} 启用 Langfuse 翻译`)
      } else {
        save({ fabHidden: fab.isShown() })
      }
      sendResponse({ ok: true })
    })
  } catch {}

  load(KEYS).then(settings => {
    state.settings = settings
    if (isWhitelisted() || looksLikeLangfuse()) activate()
    else waitForLangfuse()
  })
})()
