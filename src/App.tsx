import { useEffect, useState } from 'react'
import { useRoute } from './lib/useRoute.ts'
import { useStore, setUiLang } from './lib/store.ts'
import { useCopy } from './lib/i18n.ts'
import { voicesReady } from './lib/player.ts'
import Library from './components/Library.tsx'
import Study from './components/Study.tsx'
import Import from './components/Import.tsx'
import Review from './components/Review.tsx'

export default function App() {
  const route = useRoute()
  const { uiLang } = useStore()
  const t = useCopy()
  const [theme, setTheme] = useState<'dark' | 'light'>(
    () => (localStorage.getItem('echoloop:theme') as 'dark' | 'light') ?? 'dark',
  )

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('echoloop:theme', theme)
  }, [theme])

  useEffect(() => {
    document.documentElement.lang = uiLang
  }, [uiLang])

  // Kick the voice list awake once at startup: it loads asynchronously, and without
  // this the first lesson opened would find an empty list and fall back to a wrong voice.
  useEffect(() => {
    void voicesReady()
  }, [])

  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="#/">
          Echo<span>loop</span>
        </a>
        <nav>
          <a className="navlink" href="#/" aria-current={route.name === 'library' ? 'page' : undefined}>
            {t.library}
          </a>
          <a className="navlink" href="#/import" aria-current={route.name === 'import' ? 'page' : undefined}>
            {t.import}
          </a>
          <a className="navlink" href="#/review" aria-current={route.name === 'review' ? 'page' : undefined}>
            {t.review}
          </a>
        </nav>
        <button
          className="iconbtn"
          onClick={() => setUiLang(uiLang === 'zh-TW' ? 'en' : 'zh-TW')}
          aria-label={uiLang === 'zh-TW' ? 'Switch interface to English' : '將介面切換為中文'}
        >
          {uiLang === 'zh-TW' ? 'EN' : '中'}
        </button>
        <button
          className="iconbtn"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {theme === 'dark' ? '☀' : '☾'}
        </button>
      </header>

      <main>
        {route.name === 'library' && <Library />}
        {route.name === 'lesson' && <Study id={route.id} />}
        {route.name === 'import' && <Import />}
        {route.name === 'review' && <Review />}
      </main>
    </div>
  )
}
