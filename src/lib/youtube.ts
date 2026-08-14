/**
 * YouTube as a lesson source, through the official IFrame Player API.
 *
 * Nothing is downloaded or extracted. The video plays in a real embed and the app only
 * drives it — seek, play, rate, position — which is exactly what that API exists for.
 * Ripping the audio would need a server and would breach YouTube's terms; driving an
 * embed does neither, and the creator still gets the view.
 *
 * The trade-off worth knowing: a YouTube lesson needs the network, so it is the one
 * kind of lesson that will not work offline.
 */

/** Video ids are always 11 characters of this alphabet. */
const ID = /^[A-Za-z0-9_-]{11}$/

/**
 * Pulls the video id out of whatever the learner pasted — a watch link, a share link,
 * a Short, an embed, or the bare id — and rejects anything that is not a YouTube video.
 *
 * Deliberately strict about the host: a `?v=` on some other domain is not a video, and
 * silently accepting it would produce a lesson that can never play.
 */
export function parseVideoId(input: string): string | null {
  const raw = input.trim()
  if (!raw) return null
  if (ID.test(raw)) return raw // someone copied just the id

  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return null
  }

  const host = url.hostname.replace(/^www\./, '').toLowerCase()
  const isShortLink = host === 'youtu.be'
  const isYouTube = host === 'youtube.com' || host.endsWith('.youtube.com')
  if (!isShortLink && !isYouTube) return null

  const [first, second] = url.pathname.split('/').filter(Boolean)

  // youtu.be/<id> puts the id in the path; every other form either uses ?v= or a
  // known path prefix.
  const candidate = isShortLink
    ? first
    : url.searchParams.get('v') ??
      (['embed', 'shorts', 'live', 'v'].includes(first) ? second : undefined)

  return candidate && ID.test(candidate) ? candidate : null
}

/**
 * Snaps a rate to one the player will actually accept.
 *
 * YouTube ignores a rate outside its fixed menu rather than approximating, so the app's
 * 0.6x and 0.8x would silently play at full speed — the opposite of what a learner
 * slowing a line down is asking for. An empty menu means the player has not reported
 * its options yet, in which case passing the value through is the honest default.
 */
export function nearestRate(wanted: number, available: readonly number[]): number {
  if (!available.length) return wanted
  return available.reduce((best, rate) =>
    Math.abs(rate - wanted) < Math.abs(best - wanted) ? rate : best,
  )
}

/* ------------------------------------------------------- iframe player api */

type YTPlayer = {
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  getCurrentTime(): number
  getDuration(): number
  setPlaybackRate(rate: number): void
  getAvailablePlaybackRates(): number[]
  destroy(): void
}

type YTNamespace = {
  Player: new (
    host: HTMLElement,
    options: {
      videoId: string
      playerVars?: Record<string, string | number>
      events?: { onReady?: () => void; onError?: (e: { data: number }) => void }
    },
  ) => YTPlayer
}

declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

let apiPromise: Promise<YTNamespace> | undefined

/** Loads the IFrame API once and shares it; the script installs a global callback. */
function loadApi(): Promise<YTNamespace> {
  apiPromise ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT)
    const previous = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previous?.()
      if (window.YT?.Player) resolve(window.YT)
      else reject(new Error('YouTube API loaded without a Player'))
    }
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.async = true
    script.onerror = () => reject(new Error('could not reach YouTube'))
    document.head.appendChild(script)
    // Offline or blocked by an extension: fail rather than hang the study screen.
    setTimeout(() => reject(new Error('YouTube API timed out')), 15_000)
  })
  return apiPromise
}

export type Embed = {
  /** The element to put on screen. YouTube requires its player be genuinely visible. */
  element: HTMLElement
  ready: Promise<void>
  /** Undefined until `ready` resolves. */
  player(): YTPlayer | undefined
  destroy(): void
}

/**
 * Creates the embed and returns immediately; callers await `ready` before driving it.
 * The element exists from the first moment so React can mount it without waiting on
 * the network.
 */
export function createEmbed(videoId: string): Embed {
  const element = document.createElement('div')
  element.className = 'yt-embed'

  let player: YTPlayer | undefined
  let destroyed = false

  const ready = loadApi().then(
    (YT) =>
      new Promise<void>((resolve, reject) => {
        if (destroyed) return resolve()
        const host = document.createElement('div')
        element.appendChild(host)
        player = new YT.Player(host, {
          videoId,
          playerVars: {
            // No captions and no end-screen suggestions: the blind stage falls apart if
            // the video shows the words, and related videos invite leaving the lesson.
            cc_load_policy: 0,
            iv_load_policy: 3,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
          },
          events: {
            onReady: () => resolve(),
            onError: (e) => reject(new Error(`YouTube refused this video (${e.data})`)),
          },
        })
      }),
  )

  return {
    element,
    ready,
    player: () => player,
    destroy() {
      destroyed = true
      try {
        player?.destroy()
      } catch {
        // Already gone; nothing to release.
      }
      element.remove()
    },
  }
}
