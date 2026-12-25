// The search panel in SearchSwitch.astro: queries the Pagefind index, which only
// exists in a production build. In dev it shows made-up results.
import { toggleFadeEffect } from '~/utils/misc'
import { local } from '~/utils/storage'

interface Anchor {
  element: string
  id: string
  text: string
  location: number
}

interface WeightedLocation {
  location: number
  weight: number
  balanced_score: number
}

interface SubResult {
  title: string
  url: string
  anchor: Anchor
  weighted_locations: WeightedLocation[]
  locations: number[]
  excerpt: string
}

interface SearchHit {
  data(): Promise<{ meta: { title?: string }; sub_results: SubResult[] }>
}

interface SearchIndex {
  options(options: Record<string, unknown>): Promise<void>
  debouncedSearch(
    term: string,
    options: { filters?: Record<string, string | string[]> },
    delay: number
  ): Promise<{ results: SearchHit[] } | null>
}

let indexReady: Promise<SearchIndex> | undefined

function getIndex(panel: HTMLElement) {
  indexReady ??= (async () => {
    const url = panel.dataset.indexUrl
    if (!url) throw new Error('Missing search index URL')
    const index: SearchIndex = await import(/* @vite-ignore */ url)
    await index.options({
      excerptLength: 20,
      ...(panel.dataset.highlight === 'true' && { highlightParam: 'search' }),
      ranking: {
        termFrequency: 0.6,
        termSimilarity: 1,
        pageLength: 0,
        termSaturation: 1.4,
      },
    })
    return index
  })().catch((error) => {
    indexReady = undefined
    throw error
  })
  return indexReady
}

const fakeResults = [
  {
    meta: {
      title: 'Simulated Search Result in Dev Env',
    },
    excerpt:
      'Mock data is used to simulate pagefind search <mark>in development</mark>, where files required for indexing exist only in memory.',
  },
  {
    meta: {
      title: 'Testing Search Functionality in Prod Env',
    },
    excerpt: 'Try running <mark>pnpm build && pnpm preview</mark> instead.',
  },
]

class SearchPanel extends HTMLElement {
  #input: HTMLInputElement | null = null
  #label: HTMLLabelElement | null = null
  #results: HTMLElement | null = null
  #feedback: HTMLElement | null = null
  #content: HTMLElement | null = null
  #pagination: HTMLElement | null = null
  #btnMore: HTMLButtonElement | null = null
  #btnAll: HTMLButtonElement | null = null
  #selectedItem: HTMLAnchorElement | null = null

  #filter = this.dataset.filter === 'true'
  #tabs: HTMLElement[] = []
  #currentTab = 0

  #activeRequestId = 0
  #allResults: SearchHit[] = []
  #renderedCount = 0
  #maxItems = this.dataset.maxItems
    ? parseInt(this.dataset.maxItems || '10', 10)
    : undefined

  #batchLoading = false
  #batchSize = this.dataset.batchSize
    ? parseInt(this.dataset.batchSize || '5', 10)
    : undefined

  connectedCallback() {
    this.#input = this.querySelector('#search-input')
    this.#label = this.querySelector('#search-label')
    this.#results = this.querySelector('#search-results')
    this.#feedback = this.querySelector('#search-feedback')
    this.#content = this.querySelector('#search-content')

    this.#initFilter()
    this.#initPagination()

    this.#input?.addEventListener('input', this.#handleInput)

    this.#content?.addEventListener('click', this.#handleResultClick)
    this.#content?.addEventListener(
      'pointerover',
      this.#handleResultsPointerOver
    )

    this.addEventListener('keydown', this.#handleResultsKeyDown)
  }

  disconnectedCallback() {
    this.#input?.removeEventListener('input', this.#handleInput)

    this.#content?.removeEventListener('click', this.#handleResultClick)
    this.#content?.removeEventListener(
      'pointerover',
      this.#handleResultsPointerOver
    )

    this.removeEventListener('keydown', this.#handleResultsKeyDown)

    if (this.#filter)
      for (const tab of this.#tabs) tab.replaceWith(tab.cloneNode(true))
    if (this.#batchSize) {
      this.#btnMore?.removeEventListener('click', this.#handlePaginateClick)
      this.#btnAll?.removeEventListener('click', this.#handlePaginateClick)
    }

    this.#activeRequestId++
  }

  #initFilter = () => {
    if (!this.#filter) {
      this.#updateHint()
      return
    }

    const storedTab = local.get('search-tab')
    this.#currentTab = storedTab ? parseInt(storedTab, 10) : 0

    this.#tabs = Array.from(this.querySelectorAll('[role="tab"]'))
    if (!this.#tabs[this.#currentTab]) this.#currentTab = 0
    for (const [i, tab] of this.#tabs.entries()) {
      const isSelected = i === this.#currentTab
      tab.setAttribute('aria-selected', isSelected.toString())
      if (isSelected) this.#updateHint(tab.dataset.type || '')

      tab.addEventListener('click', () => this.#activateTab(i))
    }
  }

  #initPagination = () => {
    if (!this.#batchSize) return

    this.#pagination = this.querySelector('#search-pagination')
    this.#btnMore = this.querySelector('[data-action="more"]')
    this.#btnAll = this.querySelector('[data-action="all"]')

    this.#btnMore?.addEventListener('click', this.#handlePaginateClick)
    this.#btnAll?.addEventListener('click', this.#handlePaginateClick)
  }

  #handleInput = () => {
    void this.#search(this.#input?.value.trim() ?? '')
  }

  #search = async (value: string) => {
    if (!this.#content) return

    if (import.meta.env.PROD) {
      const requestId = ++this.#activeRequestId
      this.#resetView()
      if (value.length === 0) return

      // start search
      try {
        const options: { filters?: Record<string, string | string[]> } = {}
        if (this.#filter) {
          const type = this.#tabs[this.#currentTab]?.dataset.type
          if (type) options.filters = { collection: type }
        }

        this.#showLoading(requestId)

        const index = await getIndex(this)
        if (requestId !== this.#activeRequestId) return
        const res = await index.debouncedSearch(value, options, 300)
        // a more recent search call has been made, nothing to do
        if (res === null) return
        if (requestId !== this.#activeRequestId) return

        // when no results
        if (res.results.length === 0) {
          this.#showOnlyNoResult(requestId)
          return
        }

        // batch render or single render
        this.#allResults = res.results
        await this.#render({ requestId })
      } catch (_err) {
        this.#showOnlyError(requestId)
      }
    } else {
      if (this.#content.innerHTML && value) return
      if (!value) {
        this.#content.innerHTML = ''
        return
      }
      for (const result of fakeResults) {
        this.#content.innerHTML += `
          <a href="${this.#results?.dataset.base}" class="search-result-item">
            <div class="search-result-title">${result.meta.title}</div>
            <div class="search-result-excerpt">${result.excerpt}</div>
          </a>`
      }
      this.#selectedItem = this.#content.querySelector('a')
      this.#selectedItem?.setAttribute('aria-selected', 'true')
    }
  }

  #handleResultClick = (event: MouseEvent) => {
    if (!this.#getLink(event)) return

    if (!window.matchMedia('(prefers-reduced-motion)').matches)
      this.classList.remove('fade-in')
    this.classList.add('hidden')
    toggleFadeEffect('backdrop', false, 'hidden')
  }

  #handleResultsPointerOver = (event: MouseEvent) => {
    const link = this.#getLink(event)
    if (!link) return

    this.#updateSelectedItem(link)
  }

  #handleResultsKeyDown = (event: KeyboardEvent) => {
    if (!this.#selectedItem || document.activeElement !== this.#input) return

    const key = event.key
    if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Enter') return

    event.preventDefault()

    if (key === 'Enter') {
      this.#selectedItem.click()
      return
    }

    let target =
      key === 'ArrowDown'
        ? this.#getNextItem(this.#selectedItem)
        : this.#getPrevItem(this.#selectedItem)

    // when there's no next/prev item, loop around
    if (!target) {
      target =
        key === 'ArrowDown'
          ? (this.#content?.querySelector('a') ?? null)
          : (this.#content?.querySelector('a:last-child') ?? null)
    }

    if (target) {
      this.#updateSelectedItem(target)
      target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }

  #updateHint = (type?: string) => {
    let hint = 'Search'
    if (type) {
      const cap = type.charAt(0).toUpperCase() + type.slice(1)
      hint = `Search ${cap}`.trim()
    }

    if (this.#input) this.#input.placeholder = hint
    if (this.#label) this.#label.textContent = hint
  }

  #activateTab = (idx: number) => {
    if (idx === this.#currentTab) return

    this.#tabs[this.#currentTab]?.setAttribute('aria-selected', 'false')
    this.#tabs[idx]?.setAttribute('aria-selected', 'true')

    this.#currentTab = idx
    local.set('search-tab', idx.toString())

    const type = this.#tabs[idx]?.dataset.type || ''
    this.#updateHint(type)

    if (this.#input?.value) {
      this.#resetView()
      this.#handleInput()
      this.#input?.focus()
    }
  }

  #handlePaginateClick = (ev: MouseEvent) => {
    void this.#paginate(ev)
  }

  #paginate = async (ev: MouseEvent) => {
    const btn = ev.currentTarget as HTMLButtonElement
    if (!btn || this.#batchLoading) return

    const requestId = this.#activeRequestId

    const action = btn.dataset.action
    if (action === 'more') {
      await this.#render({ requestId, next: true, all: false })
      this.#input?.focus()
    } else if (action === 'all') {
      await this.#render({ requestId, next: true, all: true })
      this.#input?.focus()
    }
  }

  #render = async ({
    requestId,
    next = false,
    all = false,
  }: {
    requestId: number
    next?: boolean
    all?: boolean
  }) => {
    if (!this.#content) return
    if (requestId !== this.#activeRequestId) return
    if (this.#batchSize && this.#batchLoading) return

    try {
      const start = this.#renderedCount
      const end =
        !this.#batchSize || all
          ? this.#allResults.length
          : Math.min(start + this.#batchSize, this.#allResults.length)

      if (next) this.#showLoading(requestId, true)

      const slice = this.#allResults.slice(start, end)
      const settled = await Promise.allSettled(slice.map((r) => r.data()))
      if (requestId !== this.#activeRequestId) return
      const fulfilled = settled.filter((s) => s.status === 'fulfilled')
      if (fulfilled.length === 0) {
        this.#showOnlyError(requestId)
        return
      }

      const frag = document.createDocumentFragment()
      for (const [r, hit] of fulfilled.entries()) {
        if (requestId !== this.#activeRequestId) return
        const data = hit.value

        const h1 = document.createElement('div')
        h1.className = 'search-result-h1'
        h1.textContent = data.meta?.title ?? ''
        frag.appendChild(h1)

        let subResults = data.sub_results
        if (this.#maxItems)
          subResults = this.#sortSubResults(subResults, this.#maxItems)

        for (const [s, result] of subResults.entries()) {
          const a = document.createElement('a')
          a.href = result.url
          a.className = 'search-result-item'
          a.setAttribute('role', 'option')
          a.setAttribute('tabindex', '-1')

          if (r === 0 && s === 0) {
            a.setAttribute('aria-selected', 'true')
            if (this.#selectedItem)
              this.#selectedItem.setAttribute('aria-selected', 'false')
            this.#selectedItem = a
          } else {
            a.setAttribute('aria-selected', 'false')
          }

          a.innerHTML = `
            <div class="search-result-title">${result.title}</div>
            <div class="search-result-excerpt">${result.excerpt}</div>`
          frag.appendChild(a)
        }
      }

      if (requestId !== this.#activeRequestId) return
      this.#showFeedback('')
      this.#content.appendChild(frag)
      this.#selectedItem?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      })

      if (this.#batchSize) {
        this.#renderedCount = end
        const hasMore = this.#renderedCount < this.#allResults.length
        this.#showPagination(hasMore)
      }
    } catch (_err) {
      this.#showOnlyError(requestId)
    } finally {
      this.#results?.removeAttribute('aria-busy')
      if (this.#batchSize) this.#batchLoading = false
    }
  }

  #sortSubResults = (data: SubResult[], maxItems: number) => {
    return data
      .toSorted((a, b) => {
        const aWeightedCount = a.weighted_locations.length
        const bWeightedCount = b.weighted_locations.length
        if (aWeightedCount !== bWeightedCount) {
          return bWeightedCount - aWeightedCount
        }
        const aAvgWeight =
          a.weighted_locations.reduce((sum, loc) => sum + loc.weight, 0) /
          (aWeightedCount || 1)
        const bAvgWeight =
          b.weighted_locations.reduce((sum, loc) => sum + loc.weight, 0) /
          (bWeightedCount || 1)
        return bAvgWeight - aAvgWeight
      })
      .slice(0, maxItems)
  }

  #resetView = () => {
    this.#content?.replaceChildren()
    this.#showFeedback('')
    this.#input?.setAttribute('aria-expanded', 'false')
    this.#results?.removeAttribute('aria-busy')

    this.#allResults = []
    this.#renderedCount = 0
    this.#selectedItem = null

    if (this.#batchSize) {
      this.#batchLoading = false
      this.#showPagination(false)
    }
  }

  #showFeedback = (feedback: string) => {
    if (!this.#feedback) return
    if (feedback) this.#feedback.textContent = feedback
    this.#feedback.classList.toggle('hidden', !feedback)
  }

  #showLoading = (requestId: number, next = false) => {
    if (requestId !== this.#activeRequestId) return

    if (next) {
      this.#showPagination(false)
      this.#batchLoading = true
    }
    this.#showFeedback('Loading...')
    this.#results?.setAttribute('aria-busy', 'true')
    if (!next) this.#input?.setAttribute('aria-expanded', 'true')
  }

  #showOnlyError = (requestId: number) => {
    if (requestId !== this.#activeRequestId) return

    this.#showFeedback('Oops! Something went wrong. Try again.')
    this.#results?.removeAttribute('aria-busy')
  }

  #showOnlyNoResult = (requestId: number) => {
    if (requestId !== this.#activeRequestId) return

    this.#showFeedback('No results found.')
    this.#results?.removeAttribute('aria-busy')
  }

  #showPagination = (show: boolean) => {
    if (!this.#pagination || !this.#batchSize) return

    const all = this.#allResults.length
    const more = Math.min(this.#batchSize, all - this.#renderedCount)

    if (this.#btnMore)
      this.#btnMore.querySelector('span')!.textContent = `More +${more}`
    if (this.#btnAll)
      this.#btnAll.querySelector('span')!.textContent = `All ${all}`

    this.#pagination.style.display = show ? 'flex' : 'none'
  }

  #getLink = (event: Event) => {
    return event.target instanceof HTMLElement && event.target.closest('a')
  }

  #updateSelectedItem = (next: HTMLAnchorElement) => {
    if (!this.#selectedItem || this.#selectedItem === next) return

    this.#selectedItem.setAttribute('aria-selected', 'false')
    this.#selectedItem = next
    this.#selectedItem.setAttribute('aria-selected', 'true')
  }

  #isItem = (el: Element | null): el is HTMLAnchorElement => {
    return !!(el instanceof HTMLAnchorElement)
  }

  #getNextItem = (from: HTMLElement): HTMLAnchorElement | null => {
    let cur: Element | null = from.nextElementSibling
    while (cur) {
      if (this.#isItem(cur)) return cur
      cur = cur.nextElementSibling
    }
    return null
  }

  #getPrevItem = (from: HTMLElement): HTMLAnchorElement | null => {
    let cur: Element | null = from.previousElementSibling
    while (cur) {
      if (this.#isItem(cur)) return cur
      cur = cur.previousElementSibling
    }
    return null
  }
}

if (!customElements.get('search-panel'))
  customElements.define('search-panel', SearchPanel)

/** Marks the words someone searched for on the page they opened. */
async function highlightMatches() {
  const panel = document.querySelector<HTMLElement>('search-panel')
  if (
    panel?.dataset.highlight !== 'true' ||
    !panel.dataset.indexUrl ||
    !new URLSearchParams(location.search).has('search')
  )
    return
  try {
    const url = new URL(
      'pagefind-highlight.js',
      new URL(panel.dataset.indexUrl, location.href)
    ).href
    const { default: Highlight } = await import(/* @vite-ignore */ url)
    if (!panel.isConnected) return
    // The constructor highlights the current page; the module is cached across navigations.
    new Highlight({
      highlightParam: 'search',
      markContext: '[data-pagefind-body]',
      markOptions: {
        className: 'pagefind-highlight',
        exclude: ['[data-pagefind-ignore]', '[data-pagefind-ignore] *'],
      },
      addStyles: false,
    })
  } catch (error) {
    console.warn('Search highlighting unavailable', error)
  }
}

if (import.meta.env.PROD)
  document.addEventListener('astro:page-load', () => void highlightMatches())

/* Handle click on search switch to open or close */
document.addEventListener('astro:page-load', () => {
  const handleToggle = () => {
    toggleFadeEffect('backdrop', true, 'hidden')
    toggleFadeEffect('search-panel', true, 'hidden')

    // auto-focus the search input after panel becomes visible
    requestAnimationFrame(() => {
      const input = document.getElementById('search-input')
      if (input) input.focus()
    })
  }

  const searchSwitch = document.getElementById('search-switch')
  searchSwitch?.addEventListener('click', handleToggle)
})
