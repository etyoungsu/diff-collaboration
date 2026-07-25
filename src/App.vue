<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  Download,
  FileDown,
  FileText,
  FolderOpen,
  GitCompareArrows,
  Info,
  RefreshCcw,
  RotateCcw,
  Save,
  Sparkles,
} from '@lucide/vue'
import {
  buildMergedText,
  compareTexts,
  getSimilarity,
  type DiffBlock,
  type DiffMode,
  type Resolution,
} from './lib/diff'

type ViewMode = 'split' | 'unified'

const STORAGE_KEY = 'diff-collaboration-v2'
const sourceA = ref('')
const sourceB = ref('')
const diffMode = ref<DiffMode>('full')
const viewMode = ref<ViewMode>('split')
const blocks = ref<DiffBlock[]>([])
const finalText = ref('')
const hasCompared = ref(false)
const finalEdited = ref(false)
const lastComparedA = ref('')
const lastComparedB = ref('')
const currentChangeIndex = ref(0)
const toast = ref('')
let toastTimer: number | undefined

const modeOptions: { value: DiffMode; label: string; description: string }[] = [
  { value: 'full', label: 'Entire document', description: 'Compare both drafts as a whole' },
  { value: 'sentence', label: 'Sentence', description: 'Review changes sentence by sentence' },
]

const sampleA = `# A New Way to Collaborate on Research

Researchers revise the same draft from different perspectives. In a conventional workflow, they switch between files and identify every changed sentence by hand.

Efficient collaboration requires a fast way to compare revisions and select the clearest phrasing.

## Conclusion

The right tool should go beyond showing differences and help the team finish the final draft.`

const sampleB = `# A Better Way to Collaborate on Research

Multiple researchers revise one draft from their own perspectives. Previously, they had to open files side by side and inspect every sentence manually.

An efficient workflow should compare revisions clearly and make it easy to choose the strongest expression.

The completed draft should also be ready to copy or export as Markdown.

## Conclusion

The right comparison tool does more than identify changes. It turns multiple viewpoints into one polished document.`

const changeBlocks = computed(() => blocks.value.filter((block) => block.kind === 'change'))
const unresolvedCount = computed(
  () =>
    changeBlocks.value.filter((block) => block.resolution === 'unresolved').length,
)
const resolvedCount = computed(() => changeBlocks.value.length - unresolvedCount.value)
const similarity = computed(() =>
  hasCompared.value
    ? getSimilarity(sourceA.value, sourceB.value, diffMode.value)
    : 0,
)
const finalStats = computed(() => {
  const text = finalText.value.trim()
  return {
    chars: text.length,
    words: text ? text.split(/\s+/).length : 0,
    paragraphs: text ? text.split(/\n\s*\n/).filter(Boolean).length : 0,
  }
})
const progress = computed(() =>
  changeBlocks.value.length
    ? Math.round((resolvedCount.value / changeBlocks.value.length) * 100)
    : 100,
)
const comparisonStale = computed(
  () =>
    hasCompared.value &&
    (sourceA.value !== lastComparedA.value || sourceB.value !== lastComparedB.value),
)

function notify(message: string) {
  toast.value = message
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toast.value = ''
  }, 2200)
}

function runComparison() {
  if (!sourceA.value.trim() && !sourceB.value.trim()) {
    notify('Add at least one draft before comparing.')
    return
  }

  blocks.value = compareTexts(sourceA.value, sourceB.value, diffMode.value)
  finalText.value = buildMergedText(blocks.value, diffMode.value)
  hasCompared.value = true
  lastComparedA.value = sourceA.value
  lastComparedB.value = sourceB.value
  finalEdited.value = false
  currentChangeIndex.value = 0

  nextTick(() => {
    document.querySelector('#comparison')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  })
}

function setResolution(block: DiffBlock, resolution: Resolution) {
  block.resolution = resolution
  if (resolution === 'custom' && !block.customText) {
    block.customText = block.aText || block.bText
  }
  syncMergeFromBlocks()
}

function syncMergeFromBlocks() {
  finalText.value = buildMergedText(blocks.value, diffMode.value)
  finalEdited.value = false
}

function markFinalEdited() {
  finalEdited.value = true
}

function selectAllFrom(source: 'a' | 'b') {
  changeBlocks.value.forEach((block) => {
    block.resolution = source
  })
  syncMergeFromBlocks()
  notify(`Draft ${source.toUpperCase()} was applied to every change.`)
}

function loadSample() {
  sourceA.value = sampleA
  sourceB.value = sampleB
  runComparison()
}

function swapSources() {
  ;[sourceA.value, sourceB.value] = [sourceB.value, sourceA.value]
  if (hasCompared.value) runComparison()
}

function resetAll() {
  if (
    (sourceA.value || sourceB.value || finalText.value) &&
    !window.confirm('Clear both drafts and the merged result?')
  ) {
    return
  }
  sourceA.value = ''
  sourceB.value = ''
  blocks.value = []
  finalText.value = ''
  hasCompared.value = false
  localStorage.removeItem(STORAGE_KEY)
}

async function handleFile(event: Event, target: 'a' | 'b') {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  if (!/\.(txt|md|markdown|tex)$/i.test(file.name)) {
    notify('Only TXT, Markdown, or TEX files can be opened.')
    input.value = ''
    return
  }

  const text = await file.text()
  if (target === 'a') sourceA.value = text
  else sourceB.value = text
  input.value = ''
  notify(`${file.name} was opened.`)
}

function navigateChange(direction: -1 | 1) {
  if (!changeBlocks.value.length) return
  currentChangeIndex.value =
    (currentChangeIndex.value + direction + changeBlocks.value.length) %
    changeBlocks.value.length
  document
    .getElementById(changeBlocks.value[currentChangeIndex.value].id)
    ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

async function copyText(text: string, label = 'Text') {
  try {
    await navigator.clipboard.writeText(text)
    notify(`${label} copied to the clipboard.`)
  } catch {
    notify('Could not copy. Check your browser permissions.')
  }
}

function downloadText(content: string, extension: 'txt' | 'md') {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `diff-collaboration-result.${extension}`
  anchor.click()
  URL.revokeObjectURL(url)
  notify(`The .${extension} file was saved.`)
}

function handleShortcut(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault()
    runComparison()
  }
}

watch(
  [sourceA, sourceB, finalText, diffMode, blocks],
  () => {
    const snapshot = {
      sourceA: sourceA.value,
      sourceB: sourceB.value,
      finalText: finalText.value,
      diffMode: diffMode.value,
      resolutions: changeBlocks.value.map((block) => ({
        aText: block.aText,
        bText: block.bText,
        resolution: block.resolution,
        customText: block.customText,
      })),
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
  },
  { deep: true },
)

onMounted(() => {
  window.addEventListener('keydown', handleShortcut)
  const saved = localStorage.getItem(STORAGE_KEY)
  if (!saved) return
  try {
    const snapshot = JSON.parse(saved)
    sourceA.value = snapshot.sourceA ?? ''
    sourceB.value = snapshot.sourceB ?? ''
    finalText.value = snapshot.finalText ?? ''
    diffMode.value = ['full', 'sentence'].includes(snapshot.diffMode)
      ? snapshot.diffMode
      : 'full'
    if (sourceA.value || sourceB.value) {
      blocks.value = compareTexts(sourceA.value, sourceB.value, diffMode.value)
      const savedResolutions = Array.isArray(snapshot.resolutions)
        ? snapshot.resolutions
        : []
      const restoredChanges = blocks.value.filter((block) => block.kind === 'change')
      restoredChanges.forEach((block, index) => {
        const savedResolution = savedResolutions[index]
        if (
          savedResolution &&
          savedResolution.aText === block.aText &&
          savedResolution.bText === block.bText
        ) {
          block.resolution = savedResolution.resolution
          block.customText = savedResolution.customText
        }
      })
      hasCompared.value = true
      lastComparedA.value = sourceA.value
      lastComparedB.value = sourceB.value
      if (!finalText.value) finalText.value = buildMergedText(blocks.value, diffMode.value)
    }
  } catch {
    localStorage.removeItem(STORAGE_KEY)
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleShortcut)
  window.clearTimeout(toastTimer)
})
</script>

<template>
  <div class="app-shell">
    <header class="site-header">
      <a class="brand" href="#top" aria-label="diff collaboration home">
        <span class="brand-mark"><GitCompareArrows :size="19" stroke-width="2.3" /></span>
        <span>diff collaboration</span>
      </a>
      <nav class="header-actions" aria-label="Document actions">
        <span class="privacy-note"><span class="status-dot"></span> Your drafts stay on this device</span>
        <button class="icon-text-button" type="button" @click="resetAll">
          <RotateCcw :size="15" />
          <span>Start over</span>
        </button>
      </nav>
    </header>

    <main id="top">
      <section class="hero">
        <div class="eyebrow"><Sparkles :size="14" /> From comparison to completion, in one place</div>
        <h1>Turn two different drafts<br />into <em>one stronger document.</em></h1>
        <p>
          Review what changed, choose the strongest phrasing, and export your
          final draft as plain text or Markdown.
        </p>
      </section>

      <section class="workspace-card source-section" aria-labelledby="source-title">
        <div class="section-heading">
          <div>
            <span class="step-number">01</span>
            <h2 id="source-title">Add the drafts you want to compare</h2>
          </div>
          <button class="text-button" type="button" @click="loadSample">
            <FileText :size="15" />
            Load sample drafts
          </button>
        </div>

        <div class="source-grid">
          <article class="source-panel source-a">
            <header>
              <div class="source-label">
                <span class="source-badge">A</span>
                <div>
                  <strong>Original draft</strong>
                  <small>{{ sourceA.length.toLocaleString() }} characters</small>
                </div>
              </div>
              <label class="file-button">
                <FolderOpen :size="15" />
                Open file
                <input
                  type="file"
                  accept=".txt,.md,.markdown,.tex,text/plain,text/markdown"
                  @change="handleFile($event, 'a')"
                />
              </label>
            </header>
            <textarea
              v-model="sourceA"
              aria-label="Original draft A"
              placeholder="Paste the first draft or open a file."
              spellcheck="true"
            ></textarea>
          </article>

          <button
            class="swap-button"
            type="button"
            title="Swap drafts A and B"
            aria-label="Swap drafts A and B"
            @click="swapSources"
          >
            <ArrowLeftRight :size="18" />
          </button>

          <article class="source-panel source-b">
            <header>
              <div class="source-label">
                <span class="source-badge">B</span>
                <div>
                  <strong>Revised draft</strong>
                  <small>{{ sourceB.length.toLocaleString() }} characters</small>
                </div>
              </div>
              <label class="file-button">
                <FolderOpen :size="15" />
                Open file
                <input
                  type="file"
                  accept=".txt,.md,.markdown,.tex,text/plain,text/markdown"
                  @change="handleFile($event, 'b')"
                />
              </label>
            </header>
            <textarea
              v-model="sourceB"
              aria-label="Revised draft B"
              placeholder="Paste the second draft or open a file."
              spellcheck="true"
            ></textarea>
          </article>
        </div>

        <div class="compare-bar">
          <label class="select-field">
            <span>Comparison level</span>
            <span class="select-wrap">
              <select v-model="diffMode" aria-label="Comparison level">
                <option v-for="option in modeOptions" :key="option.value" :value="option.value">
                  {{ option.label }}
                </option>
              </select>
              <ChevronDown :size="14" />
            </span>
          </label>
          <span class="mode-description">
            {{ modeOptions.find((option) => option.value === diffMode)?.description }}
          </span>
          <span class="shortcut">⌘/Ctrl + Enter</span>
          <button class="primary-button" type="button" @click="runComparison">
            Compare drafts
            <ArrowDown :size="17" />
          </button>
        </div>
      </section>

      <section
        v-if="hasCompared"
        id="comparison"
        class="workspace-card comparison-section"
        aria-labelledby="comparison-title"
      >
        <div class="section-heading comparison-heading">
          <div>
            <span class="step-number">02</span>
            <h2 id="comparison-title">Review the differences and choose</h2>
          </div>
          <div class="view-toggle" aria-label="Comparison view">
            <button
              type="button"
              :class="{ active: viewMode === 'split' }"
              @click="viewMode = 'split'"
            >
              Side by side
            </button>
            <button
              type="button"
              :class="{ active: viewMode === 'unified' }"
              @click="viewMode = 'unified'"
            >
              Unified
            </button>
          </div>
        </div>

        <div v-if="comparisonStale" class="stale-notice">
          <RefreshCcw :size="16" />
          <span>The source drafts changed after this comparison was created.</span>
          <button type="button" @click="runComparison">Compare again</button>
        </div>

        <div class="comparison-summary">
          <div class="summary-stat">
            <strong>{{ similarity }}%</strong>
            <span>Match</span>
          </div>
          <div class="summary-stat">
            <strong>{{ changeBlocks.length }}</strong>
            <span>Changes</span>
          </div>
          <div class="summary-stat unresolved">
            <strong>{{ unresolvedCount }}</strong>
            <span>Unresolved</span>
          </div>
          <div class="progress-area">
            <div class="progress-copy">
              <span>Merge decisions</span>
              <strong>{{ resolvedCount }}/{{ changeBlocks.length }}</strong>
            </div>
            <div class="progress-track">
              <span :style="{ width: `${progress}%` }"></span>
            </div>
          </div>
          <div class="change-navigation">
            <button type="button" aria-label="Previous change" @click="navigateChange(-1)">
              <ChevronLeft :size="16" />
            </button>
            <span>{{ changeBlocks.length ? currentChangeIndex + 1 : 0 }} / {{ changeBlocks.length }}</span>
            <button type="button" aria-label="Next change" @click="navigateChange(1)">
              <ChevronRight :size="16" />
            </button>
          </div>
        </div>

        <div v-if="!changeBlocks.length" class="identical-state">
          <span class="identical-icon"><Check :size="24" /></span>
          <h3>The drafts are identical</h3>
          <p>There are no differences to resolve, so the original draft is ready to use.</p>
        </div>

        <div v-else class="diff-list">
          <template v-for="(block, blockIndex) in blocks" :key="block.id">
            <div v-if="block.kind === 'same'" class="same-block">
              <span></span>
              <p>{{ block.aText }}</p>
              <small>Same</small>
            </div>

            <article
              v-else
              :id="block.id"
              class="diff-block"
              :class="{ resolved: block.resolution !== 'unresolved' }"
            >
              <header class="diff-header">
                <div>
                  <span class="change-number">
                    Change {{ blocks.slice(0, blockIndex + 1).filter((item) => item.kind === 'change').length }}
                  </span>
                  <span
                    class="resolution-status"
                    :class="{ done: block.resolution !== 'unresolved' }"
                  >
                    {{ block.resolution === 'unresolved' ? 'Choose an option' : 'Resolved' }}
                  </span>
                </div>
                <div class="resolution-actions" aria-label="Merge options">
                  <button
                    type="button"
                    :class="{ selected: block.resolution === 'a' }"
                    @click="setResolution(block, 'a')"
                  >
                    Use A
                  </button>
                  <button
                    type="button"
                    :class="{ selected: block.resolution === 'b' }"
                    @click="setResolution(block, 'b')"
                  >
                    Use B
                  </button>
                  <button
                    type="button"
                    :class="{ selected: block.resolution === 'both' }"
                    @click="setResolution(block, 'both')"
                  >
                    Use both
                  </button>
                  <button
                    type="button"
                    :class="{ selected: block.resolution === 'custom' }"
                    @click="setResolution(block, 'custom')"
                  >
                    Edit
                  </button>
                </div>
              </header>

              <div v-if="viewMode === 'split'" class="split-diff">
                <div class="diff-side old">
                  <span class="diff-side-label"><b>A</b> Original draft</span>
                  <p v-if="block.aText">
                    <span
                      v-for="(part, index) in block.aParts"
                      :key="index"
                      :class="`inline-${part.type}`"
                    >{{ part.value }}</span>
                  </p>
                  <p v-else class="empty-copy">No content</p>
                </div>
                <div class="diff-side new">
                  <span class="diff-side-label"><b>B</b> Revised draft</span>
                  <p v-if="block.bText">
                    <span
                      v-for="(part, index) in block.bParts"
                      :key="index"
                      :class="`inline-${part.type}`"
                    >{{ part.value }}</span>
                  </p>
                  <p v-else class="empty-copy">No content</p>
                </div>
              </div>

              <div v-else class="unified-diff">
                <div class="unified-row removed-row">
                  <span>−</span>
                  <p>{{ block.aText || 'No content' }}</p>
                </div>
                <div class="unified-row added-row">
                  <span>+</span>
                  <p>{{ block.bText || 'No content' }}</p>
                </div>
              </div>

              <div v-if="block.resolution === 'custom'" class="custom-resolution">
                <label :for="`custom-${block.id}`">Text to use for this change</label>
                <textarea
                  :id="`custom-${block.id}`"
                  v-model="block.customText"
                  rows="4"
                  @input="syncMergeFromBlocks"
                ></textarea>
              </div>
            </article>
          </template>
        </div>

        <div v-if="changeBlocks.length" class="bulk-actions">
          <span><Info :size="15" /> Resolve quickly</span>
          <button type="button" @click="selectAllFrom('a')">Use A for all</button>
          <button type="button" @click="selectAllFrom('b')">Use B for all</button>
        </div>
      </section>

      <section
        v-if="hasCompared"
        class="workspace-card final-section"
        aria-labelledby="final-title"
      >
        <div class="section-heading final-heading">
          <div>
            <span class="step-number">03</span>
            <h2 id="final-title">Finish your final draft</h2>
          </div>
          <div class="autosave"><span class="status-dot"></span><Save :size="14" /> Saved automatically</div>
        </div>

        <div v-if="unresolvedCount" class="unresolved-notice">
          <Info :size="17" />
          <span>
            <strong>{{ unresolvedCount }}</strong>
            {{ unresolvedCount === 1 ? 'change is' : 'changes are' }} still unresolved.
            Draft A is used as a placeholder for each unresolved change.
          </span>
          <button type="button" @click="navigateChange(1)">Go to changes</button>
        </div>

        <div class="editor-shell">
          <div class="editor-toolbar">
            <div class="document-title">
              <FileText :size="17" />
              <span>merged-draft.md</span>
              <small v-if="finalEdited">Edited</small>
            </div>
            <button
              v-if="finalEdited"
              class="restore-button"
              type="button"
              title="Rebuild from merge decisions"
              @click="syncMergeFromBlocks"
            >
              <RefreshCcw :size="14" />
              Reapply decisions
            </button>
          </div>
          <textarea
            v-model="finalText"
            class="final-editor"
            aria-label="Final merged draft"
            spellcheck="true"
            @input="markFinalEdited"
          ></textarea>
          <footer class="editor-footer">
            <span>{{ finalStats.chars.toLocaleString() }} characters</span>
            <span>{{ finalStats.words.toLocaleString() }} words</span>
            <span>{{ finalStats.paragraphs.toLocaleString() }} paragraphs</span>
            <span class="format-hint">Markdown supported</span>
          </footer>
        </div>

        <div class="export-row">
          <div>
            <h3>Export your finished draft</h3>
            <p>Copy it directly or save it in the format you need.</p>
          </div>
          <div class="export-actions">
            <button type="button" @click="copyText(finalText, 'Final draft')">
              <Clipboard :size="16" /> Copy
            </button>
            <button type="button" @click="downloadText(finalText, 'txt')">
              <Download :size="16" /> TXT
            </button>
            <button type="button" @click="downloadText(finalText, 'md')">
              <FileDown :size="16" /> Markdown
            </button>
          </div>
        </div>
      </section>

      <section v-if="!hasCompared" class="process-strip" aria-label="How it works">
        <div><span>1</span><b>Compare drafts</b><small>Entire document or sentence level</small></div>
        <ArrowRight :size="18" />
        <div><span>2</span><b>Choose the wording</b><small>Use A, B, both, or edit</small></div>
        <ArrowRight :size="18" />
        <div><span>3</span><b>Finish the draft</b><small>Copy or save as Markdown</small></div>
      </section>
    </main>

    <footer class="site-footer">
      <div class="brand footer-brand">
        <span class="brand-mark"><GitCompareArrows :size="17" /></span>
        <span>diff collaboration</span>
      </div>
      <p>Every comparison is processed locally in your browser.</p>
    </footer>

    <Transition name="toast">
      <div v-if="toast" class="toast-message" role="status">
        <Check :size="16" />
        {{ toast }}
      </div>
    </Transition>
  </div>
</template>
