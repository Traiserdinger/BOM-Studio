import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'
import { ShopRateLimiter } from '../core/rate-limiter'
import { LocalStore } from '../core/storage'
import { registerIpcHandlers } from './ipc'
import { ShopViewManager } from './shop-views'

let mainWindow: BrowserWindow | null = null
const shopViews = new ShopViewManager()

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  win.once('ready-to-show', () => {
    win.show()
  })

  win.on('closed', () => {
    shopViews.destroy()
    if (mainWindow === win) {
      mainWindow = null
    }
  })

  shopViews.attachToWindow(win)

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) {
    void win.loadURL(rendererUrl)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

app.whenReady().then(() => {
  const store = new LocalStore(app.getPath('userData'))
  const rateLimiter = new ShopRateLimiter()

  registerIpcHandlers({
    getWindow: () => mainWindow,
    store,
    rateLimiter,
    shopViews
  })

  mainWindow = createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  shopViews.destroy()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
