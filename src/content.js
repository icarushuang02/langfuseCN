// 入口：判断是否为 Langfuse 页面，挂载悬浮窗，监听 DOM 变化增量翻译
(() => {
  if (globalThis.__langfuseZhStarted) return
  globalThis.__langfuseZhStarted = true

  const zh = globalThis.LangfuseZh
  const fab = globalThis.LangfuseZhFab
  const KEYS = ["enabled", "hostWhitelist", "userDict", "debug", "fabHidden", "fabPos"]
  const state = { active: false, enabled: true, settings: {} }
  let observer = null
  let pending = new Set()
  let scheduled = false

  function load(keys) {
    return new Promise(resolve => chrome.storage.local.get(keys, resolve))
  }

  function save(obj) {
    return new Promise(resolve => chrome.storage.local.set(obj, resolve))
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
    if (!state.enabled) { pending.clear(); return }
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
      if (!state.enabled) return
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
    onToggle: () => save({ enabled: !state.enabled }),
    onMove: pos => save({ fabPos: pos }),
    onHide: () => {
      save({ fabHidden: true })
      fab.toast && fab.toast("已隐藏，点击浏览器工具栏中的扩展图标可重新显示")
    },
    onOptions: () => chrome.runtime.sendMessage({ type: "openOptions" }),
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
  }

  // 页面标题可能由前端稍后设置，短时间内持续观察
  function waitForLangfuse() {
    const titleObserver = new MutationObserver(() => {
      if (looksLikeLangfuse()) { titleObserver.disconnect(); activate() }
    })
    titleObserver.observe(document.head || document.documentElement, { childList: true, subtree: true, characterData: true })
    setTimeout(() => titleObserver.disconnect(), 15000)
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return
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

  // 点击工具栏图标：未激活的页面强制激活并加入白名单；已激活则切换悬浮窗显示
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

  load(KEYS).then(settings => {
    state.settings = settings
    if (isWhitelisted() || looksLikeLangfuse()) activate()
    else waitForLangfuse()
  })
})()
