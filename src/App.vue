<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  ArrowDown,
  ArrowLeftRight,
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
  LockKeyhole,
  Maximize2,
  Minimize2,
  RefreshCcw,
  RotateCcw,
  Save,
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
type SectionKey = 'drafts' | 'comparison' | 'final'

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
const sourceAEditorRef = ref<HTMLTextAreaElement | null>(null)
const sourceBEditorRef = ref<HTMLTextAreaElement | null>(null)
const isDraftsExpanded = ref(false)
const finalEditorRef = ref<HTMLTextAreaElement | null>(null)
const isFinalExpanded = ref(false)
const openSections = ref<Record<SectionKey, boolean>>({
  drafts: true,
  comparison: false,
  final: false,
})
const toast = ref('')
let toastTimer: number | undefined
let draftResizeFrame: number | undefined
let editorResizeFrame: number | undefined

const modeOptions: { value: DiffMode; label: string }[] = [
  { value: 'full', label: 'Entire document' },
  { value: 'sentence', label: 'Sentence' },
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
const draftsSummary = computed(
  () =>
    `A ${sourceA.value.length.toLocaleString()} · B ${sourceB.value.length.toLocaleString()} chars`,
)
const comparisonSummary = computed(() =>
  hasCompared.value
    ? `${changeBlocks.value.length} changes · ${unresolvedCount.value} unresolved`
    : 'Not started',
)
const finalSummary = computed(() =>
  hasCompared.value
    ? `${finalStats.value.chars.toLocaleString()} chars${finalEdited.value ? ' · Edited' : ''}`
    : 'Not created',
)

function resizeDraftEditors() {
  window.cancelAnimationFrame(draftResizeFrame ?? 0)
  draftResizeFrame = window.requestAnimationFrame(() => {
    if (!openSections.value.drafts) return

    const isMobile = window.matchMedia('(max-width: 640px)').matches
    const minHeight = isMobile ? 160 : 180
    const defaultMaxHeight = isMobile ? 230 : 310
    const expandedMaxHeight = Math.min(
      720,
      Math.max(defaultMaxHeight, Math.floor(window.innerHeight * 0.7)),
    )
    const maxHeight = isDraftsExpanded.value
      ? expandedMaxHeight
      : defaultMaxHeight

    ;[sourceAEditorRef.value, sourceBEditorRef.value].forEach((editor) => {
      if (!editor) return
      editor.style.height = 'auto'
      const contentHeight = editor.scrollHeight
      const nextHeight = isDraftsExpanded.value
        ? expandedMaxHeight
        : Math.min(maxHeight, Math.max(minHeight, contentHeight))
      editor.style.height = `${nextHeight}px`
      editor.style.overflowY = contentHeight > maxHeight ? 'auto' : 'hidden'
    })
  })
}

function toggleDraftEditorSize() {
  isDraftsExpanded.value = !isDraftsExpanded.value
  resizeDraftEditors()
}

function resizeFinalEditor() {
  window.cancelAnimationFrame(editorResizeFrame ?? 0)
  editorResizeFrame = window.requestAnimationFrame(() => {
    const editor = finalEditorRef.value
    if (!editor || !openSections.value.final) return

    const isMobile = window.matchMedia('(max-width: 640px)').matches
    const minHeight = isMobile ? 180 : 220
    const defaultMaxHeight = isMobile ? 360 : 420
    const expandedMaxHeight = Math.min(
      720,
      Math.max(defaultMaxHeight, Math.floor(window.innerHeight * 0.7)),
    )
    const maxHeight = isFinalExpanded.value
      ? expandedMaxHeight
      : defaultMaxHeight

    editor.style.height = 'auto'
    const contentHeight = editor.scrollHeight
    const nextHeight = isFinalExpanded.value
      ? expandedMaxHeight
      : Math.min(maxHeight, Math.max(minHeight, contentHeight))
    editor.style.height = `${nextHeight}px`
    editor.style.overflowY = contentHeight > maxHeight ? 'auto' : 'hidden'
  })
}

function toggleFinalEditorSize() {
  isFinalExpanded.value = !isFinalExpanded.value
  resizeFinalEditor()
}

function resizeEditors() {
  resizeDraftEditors()
  resizeFinalEditor()
}

function toggleSection(section: SectionKey) {
  if (section !== 'drafts' && !hasCompared.value) {
    notify('Compare the drafts to unlock this step.')
    return
  }

  const willOpen = !openSections.value[section]
  if (willOpen && window.matchMedia('(max-width: 640px)').matches) {
    openSections.value = {
      drafts: false,
      comparison: false,
      final: false,
      [section]: true,
    }
    return
  }
  openSections.value[section] = willOpen
}

function moveToSection(section: SectionKey) {
  if (window.matchMedia('(max-width: 640px)').matches) {
    openSections.value = {
      drafts: false,
      comparison: false,
      final: false,
      [section]: true,
    }
  } else {
    if (section === 'comparison') openSections.value.drafts = false
    if (section === 'final') openSections.value.comparison = false
    openSections.value[section] = true
  }

  nextTick(() => {
    document.getElementById(section)?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  })
}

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
  moveToSection('comparison')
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
  isDraftsExpanded.value = false
  isFinalExpanded.value = false
  openSections.value = {
    drafts: true,
    comparison: false,
    final: false,
  }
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
  openSections.value.comparison = true
  if (window.matchMedia('(max-width: 640px)').matches) {
    openSections.value.drafts = false
    openSections.value.final = false
  }
  currentChangeIndex.value =
    (currentChangeIndex.value + direction + changeBlocks.value.length) %
    changeBlocks.value.length
  nextTick(() => {
    document
      .getElementById(changeBlocks.value[currentChangeIndex.value].id)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  })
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

watch(
  [sourceA, sourceB, () => openSections.value.drafts, isDraftsExpanded],
  resizeDraftEditors,
  { flush: 'post' },
)

watch(
  [finalText, () => openSections.value.final, isFinalExpanded],
  resizeFinalEditor,
  { flush: 'post' },
)

onMounted(() => {
  window.addEventListener('keydown', handleShortcut)
  window.addEventListener('resize', resizeEditors)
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
  window.removeEventListener('resize', resizeEditors)
  window.clearTimeout(toastTimer)
  window.cancelAnimationFrame(draftResizeFrame ?? 0)
  window.cancelAnimationFrame(editorResizeFrame ?? 0)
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
        <button
          class="icon-text-button danger-button"
          type="button"
          aria-label="Start over"
          @click="resetAll"
        >
          <RotateCcw :size="15" />
          <span>Start over</span>
        </button>
      </nav>
    </header>

    <main id="top">
      <section class="compact-intro">
        <h1>Compare drafts. Build one final version.</h1>
        <p>Review, merge, and edit in three steps.</p>
      </section>

      <section
        id="drafts"
        class="workspace-card accordion-section source-section"
        :class="{ 'is-open': openSections.drafts }"
        aria-labelledby="source-title"
      >
        <button
          class="accordion-trigger"
          type="button"
          :aria-expanded="openSections.drafts"
          aria-controls="drafts-panel"
          @click="toggleSection('drafts')"
        >
          <span class="accordion-step" :class="{ complete: hasCompared }">
            <Check v-if="hasCompared" :size="15" />
            <span v-else>01</span>
          </span>
          <span class="accordion-title">
            <strong id="source-title">Drafts</strong>
            <small>{{ draftsSummary }}</small>
          </span>
          <span class="accordion-status" :class="sourceA || sourceB ? 'ready' : 'idle'">
            {{ sourceA || sourceB ? 'Ready' : 'Empty' }}
          </span>
          <span class="accordion-action">
            {{ openSections.drafts ? 'Collapse' : 'Expand' }}
            <ChevronDown :size="18" :class="{ rotated: !openSections.drafts }" />
          </span>
        </button>

        <Transition name="section-reveal">
          <div v-if="openSections.drafts" id="drafts-panel" class="accordion-body">
            <div class="panel-toolbar">
              <span>Original and revised drafts</span>
              <div class="panel-toolbar-actions">
                <button
                  class="control-secondary"
                  type="button"
                  :aria-expanded="isDraftsExpanded"
                  @click="toggleDraftEditorSize"
                >
                  <Minimize2 v-if="isDraftsExpanded" :size="14" />
                  <Maximize2 v-else :size="14" />
                  {{ isDraftsExpanded ? 'Fit drafts' : 'Expand drafts' }}
                </button>
                <button class="text-button control-secondary" type="button" @click="loadSample">
                  <FileText :size="15" />
                  Load sample
                </button>
              </div>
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
                  <label class="file-button control-secondary">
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
                  ref="sourceAEditorRef"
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
                  <label class="file-button control-secondary">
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
                  ref="sourceBEditorRef"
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
              <span class="shortcut">⌘/Ctrl + Enter</span>
              <button class="primary-button" type="button" @click="runComparison">
                Compare drafts
                <ArrowDown :size="17" />
              </button>
            </div>
          </div>
        </Transition>
      </section>

      <section
        id="comparison"
        class="workspace-card accordion-section comparison-section"
        :class="{ 'is-open': openSections.comparison, 'is-locked': !hasCompared }"
        aria-labelledby="comparison-title"
      >
        <button
          class="accordion-trigger"
          type="button"
          :aria-expanded="openSections.comparison"
          :aria-disabled="!hasCompared"
          :disabled="!hasCompared"
          aria-controls="comparison-panel"
          @click="toggleSection('comparison')"
        >
          <span
            class="accordion-step"
            :class="{ complete: hasCompared && unresolvedCount === 0 }"
          >
            <Check v-if="hasCompared && unresolvedCount === 0" :size="15" />
            <span v-else>02</span>
          </span>
          <span class="accordion-title">
            <strong id="comparison-title">Comparison</strong>
            <small>{{ comparisonSummary }}</small>
          </span>
          <span
            class="accordion-status"
            :class="!hasCompared ? 'idle' : unresolvedCount ? 'attention' : 'complete'"
          >
            {{ !hasCompared ? 'Waiting' : unresolvedCount ? `${unresolvedCount} unresolved` : 'Complete' }}
          </span>
          <span class="accordion-action">
            <template v-if="!hasCompared">
              Locked
              <LockKeyhole :size="17" />
            </template>
            <template v-else>
              {{ openSections.comparison ? 'Collapse' : 'Expand' }}
              <ChevronDown :size="18" :class="{ rotated: !openSections.comparison }" />
            </template>
          </span>
        </button>

        <Transition name="section-reveal">
          <div
            v-if="openSections.comparison && hasCompared"
            id="comparison-panel"
            class="accordion-body"
          >
            <div class="panel-toolbar comparison-toolbar">
              <span>{{ similarity }}% match</span>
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
              <span>Drafts changed.</span>
              <button class="control-secondary" type="button" @click="runComparison">Compare again</button>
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
            <button class="icon-button" type="button" aria-label="Previous change" @click="navigateChange(-1)">
              <ChevronLeft :size="16" />
            </button>
            <span>{{ changeBlocks.length ? currentChangeIndex + 1 : 0 }} / {{ changeBlocks.length }}</span>
            <button class="icon-button" type="button" aria-label="Next change" @click="navigateChange(1)">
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
          <button class="control-secondary" type="button" @click="selectAllFrom('a')">Use A for all</button>
          <button class="control-secondary" type="button" @click="selectAllFrom('b')">Use B for all</button>
        </div>

            <div class="section-next">
              <span>{{ unresolvedCount }} unresolved</span>
              <button type="button" @click="moveToSection('final')">
                Review final draft
                <ChevronRight :size="16" />
              </button>
            </div>
          </div>
        </Transition>
      </section>

      <section
        id="final"
        class="workspace-card accordion-section final-section"
        :class="{ 'is-open': openSections.final, 'is-locked': !hasCompared }"
        aria-labelledby="final-title"
      >
        <button
          class="accordion-trigger"
          type="button"
          :aria-expanded="openSections.final"
          :aria-disabled="!hasCompared"
          :disabled="!hasCompared"
          aria-controls="final-panel"
          @click="toggleSection('final')"
        >
          <span
            class="accordion-step"
            :class="{ complete: hasCompared && unresolvedCount === 0 }"
          >
            <Check v-if="hasCompared && unresolvedCount === 0" :size="15" />
            <span v-else>03</span>
          </span>
          <span class="accordion-title">
            <strong id="final-title">Final draft</strong>
            <small>{{ finalSummary }}</small>
          </span>
          <span
            class="accordion-status"
            :class="!hasCompared ? 'idle' : finalEdited ? 'edited' : 'complete'"
          >
            {{ !hasCompared ? 'Waiting' : finalEdited ? 'Edited' : 'Autosaved' }}
          </span>
          <span class="accordion-action">
            <template v-if="!hasCompared">
              Locked
              <LockKeyhole :size="17" />
            </template>
            <template v-else>
              {{ openSections.final ? 'Collapse' : 'Expand' }}
              <ChevronDown :size="18" :class="{ rotated: !openSections.final }" />
            </template>
          </span>
        </button>

        <Transition name="section-reveal">
          <div
            v-if="openSections.final && hasCompared"
            id="final-panel"
            class="accordion-body"
          >
            <div class="panel-toolbar">
              <span>Final draft</span>
              <span class="autosave"><span class="status-dot"></span><Save :size="14" /> Autosaved</span>
            </div>

            <div v-if="unresolvedCount" class="unresolved-notice">
          <Info :size="17" />
          <span>
            <strong>{{ unresolvedCount }}</strong>
            {{ unresolvedCount === 1 ? 'change is' : 'changes are' }} still unresolved.
            Draft A is used as a placeholder for each unresolved change.
          </span>
          <button class="control-secondary" type="button" @click="navigateChange(1)">Go to changes</button>
            </div>

            <div class="editor-shell">
          <div class="editor-toolbar">
            <div class="document-title">
              <FileText :size="17" />
              <span>merged-draft.md</span>
              <small v-if="finalEdited">Edited</small>
            </div>
            <div class="editor-toolbar-actions">
              <button
                v-if="finalEdited"
                class="restore-button control-secondary"
                type="button"
                title="Rebuild from merge decisions"
                @click="syncMergeFromBlocks"
              >
                <RefreshCcw :size="14" />
                Reapply decisions
              </button>
              <button
                class="control-secondary editor-size-button"
                type="button"
                :aria-expanded="isFinalExpanded"
                @click="toggleFinalEditorSize"
              >
                <Minimize2 v-if="isFinalExpanded" :size="14" />
                <Maximize2 v-else :size="14" />
                {{ isFinalExpanded ? 'Fit editor' : 'Expand editor' }}
              </button>
            </div>
          </div>
          <textarea
            ref="finalEditorRef"
            v-model="finalText"
            class="final-editor"
            :class="{ expanded: isFinalExpanded }"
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
            <h3>Export</h3>
          </div>
          <div class="export-actions">
            <button class="control-secondary" type="button" @click="copyText(finalText, 'Final draft')">
              <Clipboard :size="16" /> Copy
            </button>
            <button class="control-secondary" type="button" @click="downloadText(finalText, 'txt')">
              <Download :size="16" /> TXT
            </button>
            <button class="control-secondary" type="button" @click="downloadText(finalText, 'md')">
              <FileDown :size="16" /> Markdown
            </button>
          </div>
        </div>
          </div>
        </Transition>
      </section>
    </main>

    <Transition name="toast">
      <div v-if="toast" class="toast-message" role="status">
        <Check :size="16" />
        {{ toast }}
      </div>
    </Transition>
  </div>
</template>
