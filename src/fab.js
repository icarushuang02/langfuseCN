// 页面悬浮窗：Shadow DOM 隔离样式，可拖拽，点击切换中/英文。通过 globalThis.LangfuseZhFab 暴露
(() => {
  if (globalThis.LangfuseZhFab) return

  const STYLE = `
    :host { all: initial; }
    .wrap { position: fixed; z-index: 2147483647; display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
      font: 13px/1.4 system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif; user-select: none; }
    .btn { width: 44px; height: 44px; border-radius: 50%; border: none; cursor: grab; color: #fff; font-size: 15px; font-weight: 600;
      box-shadow: 0 4px 14px rgba(0,0,0,.25); background: #64748b; transition: background .15s, transform .15s; }
    .btn:hover { transform: scale(1.06); }
    .btn.on { background: #2563eb; }
    .btn.dragging { cursor: grabbing; transform: none; }
    .menu { display: none; min-width: 180px; padding: 6px; border-radius: 10px; background: #fff; color: #0f172a;
      box-shadow: 0 8px 24px rgba(0,0,0,.18); border: 1px solid #e2e8f0; }
    .wrap.open .menu { display: block; }
    .wrap.up { flex-direction: column-reverse; }
    .item { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; box-sizing: border-box;
      padding: 7px 10px; border: none; border-radius: 6px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    .item:hover { background: #f1f5f9; }
    .switch { width: 30px; height: 17px; border-radius: 9px; background: #cbd5e1; position: relative; flex: none; transition: background .15s; }
    .switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 13px; height: 13px; border-radius: 50%; background: #fff; transition: left .15s; }
    .switch.on { background: #2563eb; }
    .switch.on::after { left: 15px; }
    .sep { height: 1px; margin: 4px 0; background: #e2e8f0; }
    .toast { position: fixed; z-index: 2147483647; left: 50%; bottom: 32px; transform: translateX(-50%); padding: 8px 14px; border-radius: 8px;
      background: rgba(15,23,42,.92); color: #fff; font: 13px system-ui, sans-serif; pointer-events: none; }
    .banner { position: fixed; z-index: 2147483647; left: 50%; bottom: 80px; transform: translateX(-50%); display: flex; align-items: center; gap: 10px;
      padding: 8px 12px; border-radius: 8px; background: #b45309; color: #fff; font: 13px system-ui, sans-serif; box-shadow: 0 6px 18px rgba(0,0,0,.25); }
    .banner-btn { padding: 4px 10px; border: none; border-radius: 6px; background: #fff; color: #7c2d12; font: inherit; cursor: pointer; }
  `

  let host, root, wrap, btn, switchEl, toastTimer
  let handlers = {}
  let pos = null // { right, bottom }，以视口右下角为基准，窗口缩放时位置稳定

  function el(tag, cls, text) {
    const e = document.createElement(tag)
    if (cls) e.className = cls
    if (text) e.textContent = text
    return e
  }

  function applyPos() {
    const right = Math.min(Math.max(pos.right, 4), window.innerWidth - 48)
    const bottom = Math.min(Math.max(pos.bottom, 4), window.innerHeight - 48)
    wrap.style.right = right + "px"
    wrap.style.bottom = bottom + "px"
    // 按钮靠近顶部时菜单向下展开
    wrap.classList.toggle("up", bottom > window.innerHeight / 2)
  }

  function setupDrag() {
    let start = null
    let moved = false
    btn.addEventListener("pointerdown", e => {
      if (e.button !== 0) return
      start = { x: e.clientX, y: e.clientY, right: pos.right, bottom: pos.bottom }
      moved = false
      btn.setPointerCapture(e.pointerId)
    })
    btn.addEventListener("pointermove", e => {
      if (!start) return
      const dx = e.clientX - start.x
      const dy = e.clientY - start.y
      if (!moved && Math.hypot(dx, dy) < 4) return
      moved = true
      btn.classList.add("dragging")
      pos = { right: start.right - dx, bottom: start.bottom - dy }
      applyPos()
    })
    btn.addEventListener("pointerup", () => {
      if (!start) return
      start = null
      btn.classList.remove("dragging")
      if (moved) handlers.onMove && handlers.onMove(pos)
    })
    // 拖拽结束时吞掉 click，避免误切换
    btn.addEventListener("click", e => {
      if (moved) { moved = false; e.stopImmediatePropagation(); return }
      handlers.onToggle && handlers.onToggle()
    })
  }

  function menuItem(label, onClick) {
    const b = el("button", "item", label)
    b.addEventListener("click", () => { wrap.classList.remove("open"); onClick() })
    return b
  }

  function build() {
    host = el("div")
    host.id = "langfuse-zh-fab"
    host.setAttribute("data-no-translate", "")
    root = host.attachShadow({ mode: "closed" })
    const style = el("style")
    style.textContent = STYLE
    wrap = el("div", "wrap")
    btn = el("button", "btn", "中")

    const menu = el("div", "menu")
    const toggleItem = el("button", "item")
    toggleItem.append(el("span", "", "中文翻译"))
    switchEl = el("span", "switch")
    toggleItem.append(switchEl)
    toggleItem.addEventListener("click", () => handlers.onToggle && handlers.onToggle())
    menu.append(
      toggleItem,
      el("div", "sep"),
      menuItem("复制未翻译文案", () => handlers.onCollect && handlers.onCollect()),
      menuItem("翻译设置", () => handlers.onOptions && handlers.onOptions()),
      menuItem("隐藏悬浮窗", () => handlers.onHide && handlers.onHide())
    )

    btn.addEventListener("contextmenu", e => { e.preventDefault(); wrap.classList.toggle("open") })
    btn.addEventListener("mouseenter", () => { clearTimeout(wrap._t); wrap.classList.add("open") })
    wrap.addEventListener("mouseleave", () => { wrap._t = setTimeout(() => wrap.classList.remove("open"), 300) })

    wrap.append(menu, btn)
    root.append(style, wrap)
    setupDrag()
    window.addEventListener("resize", applyPos)
  }

  function i18n_fabShow(opts) {
    handlers = opts.handlers || handlers
    pos = opts.pos || pos || { right: 24, bottom: 96 }
    if (!host) build()
    if (!host.isConnected) document.documentElement.append(host)
    applyPos()
    i18n_fabSetEnabled(opts.enabled)
  }

  function i18n_fabHide() {
    if (host) host.remove()
  }

  function i18n_fabSetEnabled(enabled) {
    if (!btn) return
    btn.classList.toggle("on", !!enabled)
    btn.textContent = enabled ? "中" : "EN"
    btn.title = enabled ? "当前：中文（点击切换为英文，悬停查看更多）" : "当前：英文（点击切换为中文，悬停查看更多）"
    switchEl.classList.toggle("on", !!enabled)
  }

  function i18n_fabToast(msg) {
    if (!root) return
    let t = root.querySelector(".toast")
    if (!t) { t = el("div", "toast"); root.append(t) }
    t.textContent = msg
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => t.remove(), 2200)
  }

  // 常驻提示条：扩展被重新加载后，旧页面的脚本已失效，需要用户手动刷新
  function i18n_fabBanner(msg, actionLabel, onAction) {
    if (!root) build()
    if (!host.isConnected) document.documentElement.append(host)
    let bar = root.querySelector(".banner")
    if (!bar) { bar = el("div", "banner"); root.append(bar) }
    bar.textContent = ""
    bar.append(el("span", "", msg))
    if (actionLabel) {
      const b = el("button", "banner-btn", actionLabel)
      b.addEventListener("click", () => onAction && onAction())
      bar.append(b)
    }
  }

  globalThis.LangfuseZhFab = {
    show: i18n_fabShow,
    hide: i18n_fabHide,
    setEnabled: i18n_fabSetEnabled,
    toast: i18n_fabToast,
    banner: i18n_fabBanner,
    isShown: () => !!(host && host.isConnected)
  }
})()
