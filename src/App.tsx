import { useEffect, useMemo, useRef, useState } from 'react'
import html2canvas from 'html2canvas'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import './App.css'

type SupportLevel = 'supported' | 'partial' | 'unsupported'

type DownloadItem = {
  id: number
  name: string
  url: string
  status: 'queued' | 'downloading' | 'done' | 'failed'
  sizeLabel?: string
  localUri?: string
  error?: string
}

type CapabilityRow = {
  name: string
  status: SupportLevel
  detail: string
}

const MAX_DOWNLOADS = 3
const FONT_SAMPLES = ['PingFang SC', 'Microsoft YaHei', 'Arial', 'Times New Roman', 'Courier New']
const DEFAULT_URL = 'https://example.com'

function normalizeUrl(raw: string) {
  const value = raw.trim()
  if (!value) {
    return ''
  }

  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(value)) {
    return value
  }

  return `https://${value}`
}

function parseIncomingUrl(raw?: string | null) {
  if (!raw) {
    return ''
  }

  try {
    const outer = new URL(raw)
    const embeddedUrl = outer.searchParams.get('url')
    if (embeddedUrl) {
      return normalizeUrl(decodeURIComponent(embeddedUrl))
    }
  } catch {
    return normalizeUrl(raw)
  }

  return ''
}

function toBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('base64 conversion failed'))
    reader.onloadend = () => {
      const result = String(reader.result ?? '')
      resolve(result.includes(',') ? result.split(',')[1] : result)
    }
    reader.readAsDataURL(blob)
  })
}

function formatBytes(size: number) {
  if (size < 1024) {
    return `${size} B`
  }

  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`
  }

  return `${(size / (1024 * 1024)).toFixed(2)} MB`
}

function supportLevel(value: boolean, fallback = false): SupportLevel {
  if (value) {
    return 'supported'
  }

  return fallback ? 'partial' : 'unsupported'
}

function App() {
  const [targetUrl, setTargetUrl] = useState(DEFAULT_URL)
  const [activeUrl, setActiveUrl] = useState(DEFAULT_URL)
  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [incomingLink, setIncomingLink] = useState('')
  const [statusMessage, setStatusMessage] = useState('等待浏览器深链或手动输入链接。')
  const [permissionSummary, setPermissionSummary] = useState('未检测')
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([])
  const [downloads, setDownloads] = useState<DownloadItem[]>([])
  const [downloadUrl, setDownloadUrl] = useState('https://speed.hetzner.de/1MB.bin')
  const [clipboardValue, setClipboardValue] = useState('Capacitor clipboard probe')
  const [clipboardStatus, setClipboardStatus] = useState('未操作')
  const [fontSummary, setFontSummary] = useState('未检测')
  const [captureSummary, setCaptureSummary] = useState('未检测')
  const [captureImage, setCaptureImage] = useState('')
  const [toolSummary, setToolSummary] = useState('等待检测')
  const [gestureLog, setGestureLog] = useState('请在下方画板或页面上进行触摸/指针操作。')
  const [inkEnabled, setInkEnabled] = useState(false)
  const captureRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawingRef = useRef(false)

  const isNative = Capacitor.isNativePlatform()

  useEffect(() => {
    const launchUrl = parseIncomingUrl(window.location.href)
    if (launchUrl) {
      setIncomingLink(launchUrl)
      setTargetUrl(launchUrl)
      setActiveUrl(launchUrl)
      setIsPanelOpen(true)
      setStatusMessage(`已接收启动链接: ${launchUrl}`)
    }

    let cleanup = () => Promise.resolve()

    if (isNative) {
      CapacitorApp.getLaunchUrl().then(result => {
        const parsed = parseIncomingUrl(result?.url)
        if (parsed) {
          setIncomingLink(parsed)
          setTargetUrl(parsed)
          setActiveUrl(parsed)
          setIsPanelOpen(true)
          setStatusMessage(`通过深链启动: ${parsed}`)
        }
      })

      CapacitorApp.addListener('appUrlOpen', ({ url }) => {
        const parsed = parseIncomingUrl(url)
        if (parsed) {
          setIncomingLink(parsed)
          setTargetUrl(parsed)
          setActiveUrl(parsed)
          setIsPanelOpen(true)
          setStatusMessage(`收到新的深链地址: ${parsed}`)
        }
      }).then(handle => {
        cleanup = () => handle.remove()
      })
    }

    return () => {
      cleanup()
    }
  }, [isNative])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }

    const context = canvas.getContext('2d')
    if (!context) {
      return
    }

    const resetCanvas = () => {
      const ratio = window.devicePixelRatio || 1
      const rect = canvas.getBoundingClientRect()
      canvas.width = rect.width * ratio
      canvas.height = rect.height * ratio
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.scale(ratio, ratio)
      context.lineWidth = 3
      context.lineCap = 'round'
      context.strokeStyle = '#0f766e'
    }

    resetCanvas()
    window.addEventListener('resize', resetCanvas)

    const pointerDown = (event: PointerEvent) => {
      drawingRef.current = true
      context.beginPath()
      context.moveTo(event.offsetX, event.offsetY)
      setInkEnabled(true)
      setGestureLog(`手势事件: pointerdown @ ${event.offsetX}, ${event.offsetY}`)
    }

    const pointerMove = (event: PointerEvent) => {
      if (!drawingRef.current) {
        return
      }

      context.lineTo(event.offsetX, event.offsetY)
      context.stroke()
    }

    const pointerUp = (event: PointerEvent) => {
      drawingRef.current = false
      setGestureLog(`手势事件: pointerup @ ${event.offsetX}, ${event.offsetY}`)
    }

    canvas.addEventListener('pointerdown', pointerDown)
    canvas.addEventListener('pointermove', pointerMove)
    canvas.addEventListener('pointerup', pointerUp)
    canvas.addEventListener('pointerleave', pointerUp)

    return () => {
      window.removeEventListener('resize', resetCanvas)
      canvas.removeEventListener('pointerdown', pointerDown)
      canvas.removeEventListener('pointermove', pointerMove)
      canvas.removeEventListener('pointerup', pointerUp)
      canvas.removeEventListener('pointerleave', pointerUp)
    }
  }, [])

  const capabilityRows = useMemo<CapabilityRow[]>(() => {
    const supportsMediaDevices = Boolean(navigator.mediaDevices?.enumerateDevices)
    const supportsClipboard = Boolean(navigator.clipboard)
    const supportsScreenCapture = Boolean(navigator.mediaDevices?.getDisplayMedia)
    const supportsFonts = Boolean(document.fonts?.check)
    const supportsPointer = 'PointerEvent' in window
    const supportsTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0
    const supportsFileSystem = isNative || 'showSaveFilePicker' in window

    return [
      { name: '录音权限', status: supportLevel(Boolean(navigator.mediaDevices?.getUserMedia)), detail: '基于 getUserMedia 请求麦克风权限。' },
      { name: '音频设备读取', status: supportLevel(supportsMediaDevices), detail: `已识别 ${audioDevices.length} 个音频设备。` },
      { name: '下载与文件保存', status: supportLevel(supportsFileSystem, true), detail: `最大并行下载限制 ${MAX_DOWNLOADS} 个。` },
      { name: '笔迹绘制', status: supportLevel(Boolean(canvasRef.current)), detail: inkEnabled ? '已完成至少一次绘制。' : '画板可用，等待绘制。' },
      { name: '工具 API 支持度', status: supportLevel(true), detail: toolSummary },
      { name: '手势支持', status: supportLevel(supportsPointer || supportsTouch, supportsTouch), detail: `Pointer=${supportsPointer} Touch=${supportsTouch}` },
      { name: '字体支持', status: supportLevel(supportsFonts, true), detail: fontSummary },
      { name: '截图能力', status: supportLevel(supportsScreenCapture || Boolean(captureRef.current), Boolean(captureRef.current)), detail: captureSummary },
      { name: '剪切板', status: supportLevel(supportsClipboard, true), detail: clipboardStatus },
      { name: '浏览器深链唤起', status: supportLevel(isNative, true), detail: incomingLink || '可通过 launch-demo.html 测试' },
      { name: '内嵌链接打开/关闭', status: supportLevel(true), detail: isPanelOpen ? `当前已打开 ${activeUrl}` : '当前已关闭' },
      { name: 'Android/iOS 工程', status: supportLevel(true), detail: '通过 Capacitor 生成 android/ 与 ios/ 原生工程。' },
      { name: '关闭 App', status: supportLevel(isNative, true), detail: 'Android 可退出应用；iOS 建议只关闭内嵌页面。' },
      { name: '查看下载文件', status: supportLevel(downloads.some(item => item.status === 'done'), true), detail: '下载完成后可点击“查看”或“分享”。' },
    ]
  }, [audioDevices.length, clipboardStatus, downloads, fontSummary, incomingLink, inkEnabled, isNative, isPanelOpen, activeUrl, captureSummary, toolSummary])

  async function requestMicrophone() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.getTracks().forEach(track => track.stop())
      setPermissionSummary('麦克风权限已获取')
    } catch (error) {
      setPermissionSummary(`麦克风权限失败: ${String(error)}`)
    }
  }

  async function loadAudioDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setStatusMessage('当前环境不支持 enumerateDevices')
      return
    }

    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      setAudioDevices(devices.filter(device => device.kind.startsWith('audio')))
      setStatusMessage(`已读取 ${devices.length} 个媒体设备`)
    } catch (error) {
      setStatusMessage(`读取音频设备失败: ${String(error)}`)
    }
  }

  function inspectToolApis() {
    const checks = [
      `MediaDevices=${Boolean(navigator.mediaDevices)}`,
      `MediaRecorder=${'MediaRecorder' in window}`,
      `Permissions=${Boolean(navigator.permissions)}`,
      `Clipboard=${Boolean(navigator.clipboard)}`,
      `ScreenCapture=${Boolean(navigator.mediaDevices?.getDisplayMedia)}`,
      `Share=${Boolean(navigator.share) || isNative}`,
      `Fonts=${Boolean(document.fonts)}`,
      `CapacitorNative=${isNative}`,
    ]
    setToolSummary(checks.join(' | '))
  }

  function openEmbeddedUrl() {
    const normalized = normalizeUrl(targetUrl)
    if (!normalized) {
      setStatusMessage('请输入有效链接地址')
      return
    }

    setActiveUrl(normalized)
    setTargetUrl(normalized)
    setIsPanelOpen(true)
    setStatusMessage(`已在应用内打开: ${normalized}`)
  }

  function closeEmbeddedUrl() {
    setIsPanelOpen(false)
    setStatusMessage('已关闭内嵌页面')
  }

  async function exitApplication() {
    if (isNative) {
      await CapacitorApp.exitApp()
      return
    }

    closeEmbeddedUrl()
  }

  async function writeClipboard() {
    try {
      await navigator.clipboard.writeText(clipboardValue)
      setClipboardStatus(`已写入剪切板: ${clipboardValue}`)
    } catch (error) {
      setClipboardStatus(`写入失败: ${String(error)}`)
    }
  }

  async function readClipboard() {
    try {
      const text = await navigator.clipboard.readText()
      setClipboardStatus(`已读取: ${text || '(空)'}`)
      if (text) {
        setClipboardValue(text)
      }
    } catch (error) {
      setClipboardStatus(`读取失败: ${String(error)}`)
    }
  }

  function inspectFonts() {
    if (!document.fonts?.check) {
      setFontSummary('当前环境不支持 document.fonts.check')
      return
    }

    const supported = FONT_SAMPLES.filter(font => document.fonts.check(`16px "${font}"`))
    setFontSummary(supported.length ? `可用字体: ${supported.join(', ')}` : '未命中预设字体')
  }

  async function captureElement() {
    if (!captureRef.current) {
      setCaptureSummary('未找到可截取元素')
      return
    }

    const canvas = await html2canvas(captureRef.current, { useCORS: true, backgroundColor: '#f8fafc' })
    setCaptureImage(canvas.toDataURL('image/png'))
    setCaptureSummary('元素截图成功，可预览下方结果。')
  }

  async function captureScreenProbe() {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setCaptureSummary('当前环境不支持屏幕捕获 API')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true })
      stream.getTracks().forEach(track => track.stop())
      setCaptureSummary('屏幕捕获 API 可调用，但系统级截图能力仍需分别验证 Android/iOS。')
    } catch (error) {
      setCaptureSummary(`屏幕捕获探测失败: ${String(error)}`)
    }
  }

  async function queueDownload() {
    const normalized = normalizeUrl(downloadUrl)
    if (!normalized) {
      setStatusMessage('请输入可下载的链接地址')
      return
    }

    const running = downloads.filter(item => item.status === 'queued' || item.status === 'downloading').length
    if (running >= MAX_DOWNLOADS) {
      setStatusMessage(`下载数量已达上限 ${MAX_DOWNLOADS}`)
      return
    }

    if (!window.confirm(`确认下载该资源？\n${normalized}`)) {
      setStatusMessage('已取消下载')
      return
    }

    const id = Date.now()
    const name = normalized.split('/').pop() || `download-${id}.bin`
    setDownloads(current => [...current, { id, name, url: normalized, status: 'queued' }])

    try {
      setDownloads(current => current.map(item => item.id === id ? { ...item, status: 'downloading' } : item))
      const response = await fetch(normalized)
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      const blob = await response.blob()
      const sizeLabel = formatBytes(blob.size)

      if (isNative) {
        const base64 = await toBase64(blob)
        const saved = await Filesystem.writeFile({
          path: `downloads/${name}`,
          data: base64,
          directory: Directory.Documents,
          recursive: true,
        })

        setDownloads(current => current.map(item => item.id === id ? { ...item, status: 'done', sizeLabel, localUri: saved.uri } : item))
      } else {
        const objectUrl = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = objectUrl
        anchor.download = name
        anchor.click()
        setDownloads(current => current.map(item => item.id === id ? { ...item, status: 'done', sizeLabel, localUri: objectUrl } : item))
      }

      setStatusMessage(`下载完成: ${name}`)
    } catch (error) {
      setDownloads(current => current.map(item => item.id === id ? { ...item, status: 'failed', error: String(error) } : item))
      setStatusMessage(`下载失败: ${String(error)}`)
    }
  }

  function viewDownload(item: DownloadItem) {
    window.open(item.localUri || item.url, '_blank', 'noopener,noreferrer')
  }

  async function shareDownload(item: DownloadItem) {
    if (!item.localUri) {
      setStatusMessage('该下载项尚未生成可分享地址')
      return
    }

    try {
      await Share.share({
        title: item.name,
        text: item.name,
        url: item.localUri,
      })
    } catch (error) {
      setStatusMessage(`分享失败: ${String(error)}`)
    }
  }

  function clearInk() {
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }

    const context = canvas.getContext('2d')
    if (!context) {
      return
    }

    context.clearRect(0, 0, canvas.width, canvas.height)
    setInkEnabled(false)
  }

  const deepLinkExample = `dubprobe://open?url=${encodeURIComponent(activeUrl || targetUrl || DEFAULT_URL)}`

  return (
    <div className="app-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">Dub App / Capability Probe</p>
          <h1>浏览器深链唤起 + 内嵌页面打开 + 原生能力预研</h1>
          <p className="hero-copy">
            用一个跨 Android / iOS 的壳应用验证录音、音频设备、下载、笔迹、手势、字体、截图与剪切板能力。
          </p>
        </div>
        <div className="hero-status">
          <span>运行环境</span>
          <strong>{isNative ? 'Capacitor Native' : 'Browser Preview'}</strong>
          <span>{statusMessage}</span>
        </div>
      </header>

      <section className="panel primary">
        <div className="section-heading">
          <h2>链接唤起与内嵌打开</h2>
          <span>浏览器按钮通过自定义 Scheme 传入 URL</span>
        </div>
        <div className="link-toolbar">
          <input
            value={targetUrl}
            onChange={event => setTargetUrl(event.target.value)}
            placeholder="输入要在 App 内打开的链接"
          />
          <button onClick={openEmbeddedUrl}>打开</button>
          <button className="ghost" onClick={closeEmbeddedUrl}>关闭</button>
          <button className="ghost" onClick={exitApplication}>退出 App</button>
        </div>
        <div className="deep-link-box">
          <span>最近接收链接: {incomingLink || '(暂无)'}</span>
          <code>{deepLinkExample}</code>
        </div>
        <div className="frame-wrap" ref={captureRef}>
          {isPanelOpen ? (
            <iframe src={activeUrl} title="embedded-browser" />
          ) : (
            <div className="frame-placeholder">内嵌页面已关闭，点击“打开”可重新加载。</div>
          )}
        </div>
      </section>

      <section className="panel-grid">
        <article className="panel">
          <div className="section-heading">
            <h2>权限与设备</h2>
            <span>{permissionSummary}</span>
          </div>
          <div className="button-row">
            <button onClick={requestMicrophone}>请求录音权限</button>
            <button onClick={loadAudioDevices}>读取音频设备</button>
            <button onClick={inspectToolApis}>检测工具 API</button>
          </div>
          <ul className="device-list">
            {audioDevices.length === 0 ? <li>尚未读取音频设备</li> : null}
            {audioDevices.map(device => (
              <li key={device.deviceId || device.label || device.kind}>
                <div>
                  <strong>{device.label || '未授权时设备名可能为空'}</strong>
                  <span>{device.kind}</span>
                </div>
              </li>
            ))}
          </ul>
        </article>

        <article className="panel">
          <div className="section-heading">
            <h2>下载能力</h2>
            <span>支持弹窗确认、查看、数量上限</span>
          </div>
          <div className="link-toolbar">
            <input
              value={downloadUrl}
              onChange={event => setDownloadUrl(event.target.value)}
              placeholder="输入下载地址"
            />
            <button onClick={queueDownload}>下载</button>
          </div>
          <ul className="download-list">
            {downloads.length === 0 ? <li>暂无下载任务</li> : null}
            {downloads.map(item => (
              <li key={item.id}>
                <div>
                  <strong>{item.name}</strong>
                  <span>{item.status}{item.sizeLabel ? ` / ${item.sizeLabel}` : ''}</span>
                  {item.error ? <em>{item.error}</em> : null}
                </div>
                <div className="button-row compact">
                  <button className="ghost" onClick={() => viewDownload(item)}>查看</button>
                  <button className="ghost" onClick={() => shareDownload(item)}>分享</button>
                </div>
              </li>
            ))}
          </ul>
        </article>

        <article className="panel">
          <div className="section-heading">
            <h2>笔迹与手势</h2>
            <span>{gestureLog}</span>
          </div>
          <canvas ref={canvasRef} className="ink-board" />
          <div className="button-row">
            <button className="ghost" onClick={clearInk}>清空笔迹</button>
          </div>
        </article>

        <article className="panel">
          <div className="section-heading">
            <h2>字体、截图、剪切板</h2>
            <span>预研性能力面板</span>
          </div>
          <div className="button-row wrap">
            <button onClick={inspectFonts}>检查字体</button>
            <button onClick={captureElement}>截取元素</button>
            <button onClick={captureScreenProbe}>探测屏幕截取</button>
            <button onClick={writeClipboard}>写入剪切板</button>
            <button onClick={readClipboard}>读取剪切板</button>
          </div>
          <textarea
            value={clipboardValue}
            onChange={event => setClipboardValue(event.target.value)}
            rows={3}
          />
          <p className="summary-line">字体: {fontSummary}</p>
          <p className="summary-line">截图: {captureSummary}</p>
          <p className="summary-line">剪切板: {clipboardStatus}</p>
          {captureImage ? <img className="capture-preview" src={captureImage} alt="capture preview" /> : null}
        </article>
      </section>

      <section className="panel">
        <div className="section-heading">
          <h2>能力总览</h2>
          <span>用于确认当前设备/系统的支持情况</span>
        </div>
        <div className="capability-grid">
          {capabilityRows.map(row => (
            <article key={row.name} className={`capability-card ${row.status}`}>
              <span className="status-tag">{row.status}</span>
              <h3>{row.name}</h3>
              <p>{row.detail}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}

export default App

