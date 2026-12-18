// 翻译核心：词典编译、文本/属性替换与还原。以普通 content script 注入，通过 globalThis.LangfuseZh 暴露
(() => {
  if (globalThis.LangfuseZh) return
  const ATTRS = ["placeholder", "title", "aria-label"]
  const ATTR_SELECTOR = ATTRS.map(a => `[${a}]`).join(",")
  // 用户数据区域（调用链输入/输出、JSON 视图、代码编辑器）不翻译
  const SKIP_SELECTOR = [
    "input", "textarea", "code", "pre", "script", "style", "[contenteditable]", "[data-no-translate]",
    ".cm-editor", ".json-view", ".io-message-content", "[data-media-tag]"
  ].join(", ")

  const state = { debug: false, dictExact: {}, dictNorm: {}, dictLower: {}, rulesCompiled: [], contextRules: [] }
  // 记录已替换的文本节点 / 属性，关闭翻译时据此还原
  const textOrig = new Map() // Text -> { orig, translated }
  const attrOrig = new Map() // Element -> { [attr]: { orig, translated } }

  function log(...args) {
    if (state.debug) try { console.log("langfuse-zh:", ...args) } catch {}
  }

  function norm(s) { return String(s).replace(/\s+/g, " ").trim() }

  function i18n_configure({ userDict, debug } = {}) {
    state.debug = !!debug
    const base = globalThis.LANGFUSE_ZH_DICT
    if (!base) try { console.warn("langfuse-zh: translations/zh.js 未加载，词典为空") } catch {}
    const user = userDict || {}
    const exact = Object.assign({}, base && base.exact, user.exact)
    const rules = [].concat((base && base.regex) || [], user.regex || [])
    const dictNorm = {}
    const dictLower = {}
    Object.keys(exact).forEach(k => {
      if (!exact[k]) return
      const n = norm(k)
      dictNorm[n] = exact[k]
      if (!(n.toLowerCase() in dictLower)) dictLower[n.toLowerCase()] = exact[k]
    })
    const compiled = []
    for (const r of rules) {
      try {
        compiled.push({ re: new RegExp(r.pattern, r.flags || ""), replace: r.replace, relookup: !!r.relookup })
      } catch (e) {
        try { console.warn("langfuse-zh: invalid regex skipped", r) } catch {}
      }
    }
    state.dictExact = exact
    state.dictNorm = dictNorm
    state.dictLower = dictLower
    state.rulesCompiled = compiled
    // 上下文覆盖：同一个英文词在不同位置含义不同，靠「关联控件的当前值」区分
    state.contextRules = ((base && base.context) || []).map(r => ({
      text: norm(r.text),
      values: new Set((r.values || []).map(norm)),
      to: r.to
    }))
    log("dict loaded", { exactCount: Object.keys(exact).length, regexCount: compiled.length, contextCount: state.contextRules.length })
  }

  // 取 <label for=...> 关联控件（或 label 所在字段块里的下拉框）当前显示的值
  function labelControlValue(label) {
    const forId = label.getAttribute("for")
    let ctl = forId ? document.getElementById(forId) : null
    if (!ctl) {
      let box = label
      for (let i = 0; i < 5 && box; i++) {
        box = box.parentElement
        if (box && box.querySelector('[role="combobox"],button[aria-haspopup]')) break
      }
      ctl = box ? box.querySelector('[role="combobox"],button[aria-haspopup]') : null
    }
    if (!ctl) return null
    const raw = ctl.getAttribute("title") || ctl.textContent || ""
    const v = norm(raw)
    return v || null
  }

  // 文本节点若是某个 <label> 的直接内容，按关联控件的值做上下文覆盖
  function contextTranslate(node, trimmed) {
    if (!state.contextRules.length) return null
    const label = node.parentElement && node.parentElement.closest
      ? node.parentElement.closest("label")
      : null
    if (!label || norm(label.textContent) !== trimmed) return null
    const value = labelControlValue(label)
    if (!value) return null
    for (const r of state.contextRules) {
      if (r.text === trimmed && r.values.has(value)) return r.to
    }
    return null
  }

  function lookup(s) {
    const n = norm(s)
    if (state.dictExact[s]) return state.dictExact[s]
    const hit = state.dictNorm[n] || (/[A-Z]/.test(n) ? state.dictLower[n.toLowerCase()] : null)
    // 译文必须带来变化，否则视作未命中（词典里有“中文→中文”的兜底词条时避免空转）
    return hit && hit !== n ? hit : null
  }

  // 正则替换完成后，把结果里仍是纯英文的片段再查一次精确词典（只查精确词条，不递归跑正则，避免死循环）。
  // 用于「Dec 3, 2026: Count 1.861K」这类日期 + 指标名的拼接文案：日期由正则汉化，指标名靠这里补翻。
  // 只匹配纯字母片段（不吞数字），避免把「Count 1.861K」当成一个整词
  const ASCII_RUN = /[A-Za-z]+(?:[ \-][A-Za-z]+)*/g
  function relookup(out) {
    return out.replace(ASCII_RUN, seg => {
      const hit = lookup(seg)
      return hit || seg
    })
  }

  function i18n_translateText(text) {
    if (!text) return null
    const trimmed = text.trim()
    if (!trimmed || !/[A-Za-z]/.test(trimmed)) return null
    let hit = lookup(trimmed)
    // "Version:" 这类带冒号的标签回退到不带冒号的词条
    if (!hit) {
      const m = trimmed.match(/^(.+?)\s*:$/)
      const base = m && lookup(m[1])
      if (base) hit = base + "："
    }
    // 保留原文首尾空白，避免与相邻节点粘连
    if (hit) return text.replace(trimmed, () => hit)
    let out = text
    for (const { re, replace, relookup: relookupFlag } of state.rulesCompiled) {
      const next = out.replace(re, replace)
      if (next !== out) out = relookupFlag ? relookup(next) : next
    }
    return out !== text ? out : null
  }

  function shouldSkip(el) {
    return !el || !!el.closest(SKIP_SELECTOR)
  }

  function applyText(node) {
    if (shouldSkip(node.parentElement)) return 0
    const rec = textOrig.get(node)
    if (rec && rec.translated === node.nodeValue) return 0
    // 上下文覆盖优先于普通词典
    const trimmed = (node.nodeValue || "").trim()
    const ctx = contextTranslate(node, trimmed)
    const translated = ctx || i18n_translateText(node.nodeValue)
    if (!translated || translated === node.nodeValue) return 0
    textOrig.set(node, { orig: node.nodeValue, translated })
    node.nodeValue = translated
    return 1
  }

  function applyAttrs(el) {
    if (el.closest("[data-no-translate]")) return 0
    let n = 0
    for (const attr of ATTRS) {
      const val = el.getAttribute(attr)
      if (!val) continue
      const recs = attrOrig.get(el) || {}
      if (recs[attr] && recs[attr].translated === val) continue
      const translated = i18n_translateText(val)
      if (!translated || translated === val) continue
      recs[attr] = { orig: val, translated }
      attrOrig.set(el, recs)
      el.setAttribute(attr, translated)
      n++
    }
    return n
  }

  function prune() {
    for (const node of textOrig.keys()) if (!node.isConnected) textOrig.delete(node)
    for (const el of attrOrig.keys()) if (!el.isConnected) attrOrig.delete(el)
  }

  function i18n_apply(root) {
    root = root || document.body
    if (!root) return 0
    if (root.nodeType === Node.TEXT_NODE) return applyText(root)
    if (root.nodeType !== Node.ELEMENT_NODE) return 0
    let replaced = 0
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let node
    while ((node = walker.nextNode())) replaced += applyText(node)
    if (root.matches(ATTR_SELECTOR)) replaced += applyAttrs(root)
    root.querySelectorAll(ATTR_SELECTOR).forEach(el => { replaced += applyAttrs(el) })
    if (textOrig.size + attrOrig.size > 20000) prune()
    if (replaced) log("translate applied", { replaced })
    return replaced
  }

  function i18n_restore() {
    let restored = 0
    for (const [node, rec] of textOrig) {
      if (node.isConnected && node.nodeValue === rec.translated) { node.nodeValue = rec.orig; restored++ }
    }
    for (const [el, recs] of attrOrig) {
      if (!el.isConnected) continue
      for (const attr of Object.keys(recs)) {
        if (el.getAttribute(attr) === recs[attr].translated) { el.setAttribute(attr, recs[attr].orig); restored++ }
      }
    }
    textOrig.clear()
    attrOrig.clear()
    log("restored", { restored })
    return restored
  }

  // 采集页面上仍是英文、词典未覆盖的文案，便于补充词典
  function i18n_collectUntranslated(maxLen = 200) {
    const set = new Set()
    const add = s => {
      s = s && s.trim()
      if (s && s.length <= maxLen && /[A-Za-z]{2,}/.test(s) && !i18n_translateText(s)) set.add(s)
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    let node
    while ((node = walker.nextNode())) {
      if (!shouldSkip(node.parentElement)) add(node.nodeValue)
    }
    document.body.querySelectorAll("[placeholder]").forEach(el => add(el.getAttribute("placeholder")))
    return Array.from(set)
  }

  globalThis.LangfuseZh = {
    ATTRS,
    configure: i18n_configure,
    translateText: i18n_translateText,
    apply: i18n_apply,
    restore: i18n_restore,
    collectUntranslated: i18n_collectUntranslated
  }
})()
