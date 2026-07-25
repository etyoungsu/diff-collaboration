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
  Code2,
  Download,
  FileDown,
  FileText,
  FolderOpen,
  GitCompareArrows,
  Info,
  PanelLeftClose,
  RefreshCcw,
  RotateCcw,
  Save,
  Sparkles,
  X,
} from '@lucide/vue'
import {
  buildMergedText,
  compareTexts,
  getSimilarity,
  type DiffBlock,
  type DiffMode,
  type Resolution,
} from './lib/diff'
import { convertToLatex, type LatexOptions } from './lib/latex'

type ViewMode = 'split' | 'unified'

const STORAGE_KEY = 'draftmerge-v1'
const sourceA = ref('')
const sourceB = ref('')
const diffMode = ref<DiffMode>('paragraph')
const viewMode = ref<ViewMode>('split')
const blocks = ref<DiffBlock[]>([])
const finalText = ref('')
const hasCompared = ref(false)
const finalEdited = ref(false)
const lastComparedA = ref('')
const lastComparedB = ref('')
const currentChangeIndex = ref(0)
const showLatex = ref(false)
const latexText = ref('')
const toast = ref('')
let toastTimer: number | undefined

const latexOptions = ref<LatexOptions>({
  standalone: true,
  documentClass: 'article',
  title: '병합된 원고',
  author: '',
  date: '',
  toc: false,
  korean: true,
  numbered: true,
})

const modeOptions: { value: DiffMode; label: string; description: string }[] = [
  { value: 'paragraph', label: '문단', description: '글의 구조를 중심으로 비교' },
  { value: 'sentence', label: '문장', description: '문장별 표현 차이를 비교' },
  { value: 'word', label: '단어', description: '세밀한 단어와 공백 비교' },
  { value: 'line', label: '줄', description: '원문의 줄바꿈 기준 비교' },
]

const sampleA = `# 연구 협업의 새로운 방식

연구자는 서로 다른 관점에서 같은 초안을 수정한다. 기존 방식에서는 여러 파일을 오가며 어떤 문장이 바뀌었는지 직접 확인해야 했다.

효율적인 협업을 위해서는 변경 내용을 빠르게 비교하고, 필요한 표현만 선택할 수 있어야 한다.

## 결론

좋은 도구는 차이를 보여주는 데서 끝나지 않고 최종 원고를 완성하도록 도와야 한다.`

const sampleB = `# 연구 협업을 위한 새로운 방식

여러 연구자가 각자의 관점에서 하나의 초안을 수정한다. 기존에는 파일을 번갈아 열어 변경된 문장을 일일이 확인해야 했다.

효율적인 협업을 위해서는 수정 내용을 문단과 문장 단위로 비교하고, 더 나은 표현을 선택할 수 있어야 한다.

또한 완성된 원고를 Markdown이나 LaTeX 형식으로 바로 내보낼 수 있다면 출판 과정도 단순해진다.

## 결론

좋은 비교 도구는 차이를 발견하는 데서 그치지 않는다. 여러 의견을 하나의 완성도 높은 원고로 연결해야 한다.`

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
    notify('비교할 원고를 먼저 입력해 주세요.')
    return
  }

  blocks.value = compareTexts(sourceA.value, sourceB.value, diffMode.value)
  finalText.value = buildMergedText(blocks.value, diffMode.value)
  hasCompared.value = true
  lastComparedA.value = sourceA.value
  lastComparedB.value = sourceB.value
  finalEdited.value = false
  currentChangeIndex.value = 0
  showLatex.value = false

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
  showLatex.value = false
}

function selectAllFrom(source: 'a' | 'b') {
  changeBlocks.value.forEach((block) => {
    block.resolution = source
  })
  syncMergeFromBlocks()
  notify(`모든 변경에 원고 ${source.toUpperCase()}를 반영했습니다.`)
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
    !window.confirm('입력한 원고와 병합 결과를 모두 지울까요?')
  ) {
    return
  }
  sourceA.value = ''
  sourceB.value = ''
  blocks.value = []
  finalText.value = ''
  hasCompared.value = false
  showLatex.value = false
  localStorage.removeItem(STORAGE_KEY)
}

async function handleFile(event: Event, target: 'a' | 'b') {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  if (!/\.(txt|md|markdown|tex)$/i.test(file.name)) {
    notify('TXT, Markdown 또는 TEX 파일만 불러올 수 있습니다.')
    input.value = ''
    return
  }

  const text = await file.text()
  if (target === 'a') sourceA.value = text
  else sourceB.value = text
  input.value = ''
  notify(`${file.name}을 불러왔습니다.`)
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

function openLatex() {
  latexText.value = convertToLatex(finalText.value, latexOptions.value)
  showLatex.value = true
  nextTick(() => {
    document.querySelector('#latex-panel')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  })
}

function refreshLatex() {
  latexText.value = convertToLatex(finalText.value, latexOptions.value)
}

async function copyText(text: string, label = '텍스트') {
  try {
    await navigator.clipboard.writeText(text)
    notify(`${label}를 클립보드에 복사했습니다.`)
  } catch {
    notify('복사하지 못했습니다. 브라우저 권한을 확인해 주세요.')
  }
}

function downloadText(content: string, extension: 'txt' | 'md' | 'tex') {
  const mime =
    extension === 'tex'
      ? 'application/x-tex;charset=utf-8'
      : 'text/plain;charset=utf-8'
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  const title = latexOptions.value.title.trim() || 'draftmerge-result'
  anchor.href = url
  anchor.download = `${title.replace(/[\\/:*?"<>|]/g, '-')}.${extension}`
  anchor.click()
  URL.revokeObjectURL(url)
  notify(`.${extension} 파일을 저장했습니다.`)
}

function handleShortcut(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
    event.preventDefault()
    runComparison()
  }
}

watch(
  [sourceA, sourceB, finalText, diffMode, latexOptions, blocks],
  () => {
    const snapshot = {
      sourceA: sourceA.value,
      sourceB: sourceB.value,
      finalText: finalText.value,
      diffMode: diffMode.value,
      latexOptions: latexOptions.value,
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

watch(latexOptions, () => {
  if (showLatex.value) refreshLatex()
}, { deep: true })

onMounted(() => {
  window.addEventListener('keydown', handleShortcut)
  const saved = localStorage.getItem(STORAGE_KEY)
  if (!saved) return
  try {
    const snapshot = JSON.parse(saved)
    sourceA.value = snapshot.sourceA ?? ''
    sourceB.value = snapshot.sourceB ?? ''
    finalText.value = snapshot.finalText ?? ''
    diffMode.value = snapshot.diffMode ?? 'paragraph'
    latexOptions.value = { ...latexOptions.value, ...snapshot.latexOptions }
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
      <a class="brand" href="#top" aria-label="DraftMerge 처음으로">
        <span class="brand-mark"><GitCompareArrows :size="19" stroke-width="2.3" /></span>
        <span>DraftMerge</span>
      </a>
      <nav class="header-actions" aria-label="문서 작업">
        <span class="privacy-note"><span class="status-dot"></span> 원고는 이 기기에만 저장됩니다</span>
        <button class="icon-text-button" type="button" @click="resetAll">
          <RotateCcw :size="15" />
          <span>새로 시작</span>
        </button>
      </nav>
    </header>

    <main id="top">
      <section class="hero">
        <div class="eyebrow"><Sparkles :size="14" /> 비교에서 완성까지, 한 화면에서</div>
        <h1>서로 다른 두 원고를<br /><em>하나의 더 나은 글</em>로.</h1>
        <p>
          바뀐 문장을 확인하고, 원하는 표현을 고른 뒤, 최종 원고를
          Markdown이나 LaTeX로 바로 내보내세요.
        </p>
      </section>

      <section class="workspace-card source-section" aria-labelledby="source-title">
        <div class="section-heading">
          <div>
            <span class="step-number">01</span>
            <h2 id="source-title">비교할 원고를 놓아주세요</h2>
          </div>
          <button class="text-button" type="button" @click="loadSample">
            <FileText :size="15" />
            예시 원고 불러오기
          </button>
        </div>

        <div class="source-grid">
          <article class="source-panel source-a">
            <header>
              <div class="source-label">
                <span class="source-badge">A</span>
                <div>
                  <strong>기준 원고</strong>
                  <small>{{ sourceA.length.toLocaleString() }}자</small>
                </div>
              </div>
              <label class="file-button">
                <FolderOpen :size="15" />
                파일 열기
                <input
                  type="file"
                  accept=".txt,.md,.markdown,.tex,text/plain,text/markdown"
                  @change="handleFile($event, 'a')"
                />
              </label>
            </header>
            <textarea
              v-model="sourceA"
              aria-label="기준 원고 A"
              placeholder="첫 번째 원고를 붙여넣거나 파일을 열어주세요."
              spellcheck="true"
            ></textarea>
          </article>

          <button
            class="swap-button"
            type="button"
            title="원고 A와 B 위치 바꾸기"
            aria-label="원고 A와 B 위치 바꾸기"
            @click="swapSources"
          >
            <ArrowLeftRight :size="18" />
          </button>

          <article class="source-panel source-b">
            <header>
              <div class="source-label">
                <span class="source-badge">B</span>
                <div>
                  <strong>수정 원고</strong>
                  <small>{{ sourceB.length.toLocaleString() }}자</small>
                </div>
              </div>
              <label class="file-button">
                <FolderOpen :size="15" />
                파일 열기
                <input
                  type="file"
                  accept=".txt,.md,.markdown,.tex,text/plain,text/markdown"
                  @change="handleFile($event, 'b')"
                />
              </label>
            </header>
            <textarea
              v-model="sourceB"
              aria-label="수정 원고 B"
              placeholder="두 번째 원고를 붙여넣거나 파일을 열어주세요."
              spellcheck="true"
            ></textarea>
          </article>
        </div>

        <div class="compare-bar">
          <label class="select-field">
            <span>비교 기준</span>
            <span class="select-wrap">
              <select v-model="diffMode" aria-label="비교 기준">
                <option v-for="option in modeOptions" :key="option.value" :value="option.value">
                  {{ option.label }} 단위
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
            두 원고 비교하기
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
            <h2 id="comparison-title">차이를 살펴보고 선택하세요</h2>
          </div>
          <div class="view-toggle" aria-label="비교 보기 방식">
            <button
              type="button"
              :class="{ active: viewMode === 'split' }"
              @click="viewMode = 'split'"
            >
              좌우
            </button>
            <button
              type="button"
              :class="{ active: viewMode === 'unified' }"
              @click="viewMode = 'unified'"
            >
              통합
            </button>
          </div>
        </div>

        <div v-if="comparisonStale" class="stale-notice">
          <RefreshCcw :size="16" />
          <span>입력 원고가 바뀌었습니다. 현재 비교 결과에는 아직 반영되지 않았습니다.</span>
          <button type="button" @click="runComparison">다시 비교</button>
        </div>

        <div class="comparison-summary">
          <div class="summary-stat">
            <strong>{{ similarity }}%</strong>
            <span>내용 일치</span>
          </div>
          <div class="summary-stat">
            <strong>{{ changeBlocks.length }}</strong>
            <span>변경 블록</span>
          </div>
          <div class="summary-stat unresolved">
            <strong>{{ unresolvedCount }}</strong>
            <span>미결정</span>
          </div>
          <div class="progress-area">
            <div class="progress-copy">
              <span>병합 결정</span>
              <strong>{{ resolvedCount }}/{{ changeBlocks.length }}</strong>
            </div>
            <div class="progress-track">
              <span :style="{ width: `${progress}%` }"></span>
            </div>
          </div>
          <div class="change-navigation">
            <button type="button" aria-label="이전 변경" @click="navigateChange(-1)">
              <ChevronLeft :size="16" />
            </button>
            <span>{{ changeBlocks.length ? currentChangeIndex + 1 : 0 }} / {{ changeBlocks.length }}</span>
            <button type="button" aria-label="다음 변경" @click="navigateChange(1)">
              <ChevronRight :size="16" />
            </button>
          </div>
        </div>

        <div v-if="!changeBlocks.length" class="identical-state">
          <span class="identical-icon"><Check :size="24" /></span>
          <h3>두 원고가 같습니다</h3>
          <p>선택할 차이가 없어 기준 원고를 그대로 최종본에 넣었습니다.</p>
        </div>

        <div v-else class="diff-list">
          <template v-for="(block, blockIndex) in blocks" :key="block.id">
            <div v-if="block.kind === 'same'" class="same-block">
              <span></span>
              <p>{{ block.aText }}</p>
              <small>동일</small>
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
                    변경 {{ blocks.slice(0, blockIndex + 1).filter((item) => item.kind === 'change').length }}
                  </span>
                  <span
                    class="resolution-status"
                    :class="{ done: block.resolution !== 'unresolved' }"
                  >
                    {{ block.resolution === 'unresolved' ? '선택 필요' : '결정됨' }}
                  </span>
                </div>
                <div class="resolution-actions" aria-label="병합 선택">
                  <button
                    type="button"
                    :class="{ selected: block.resolution === 'a' }"
                    @click="setResolution(block, 'a')"
                  >
                    A 사용
                  </button>
                  <button
                    type="button"
                    :class="{ selected: block.resolution === 'b' }"
                    @click="setResolution(block, 'b')"
                  >
                    B 사용
                  </button>
                  <button
                    type="button"
                    :class="{ selected: block.resolution === 'both' }"
                    @click="setResolution(block, 'both')"
                  >
                    둘 다
                  </button>
                  <button
                    type="button"
                    :class="{ selected: block.resolution === 'custom' }"
                    @click="setResolution(block, 'custom')"
                  >
                    직접 수정
                  </button>
                </div>
              </header>

              <div v-if="viewMode === 'split'" class="split-diff">
                <div class="diff-side old">
                  <span class="diff-side-label"><b>A</b> 기준 원고</span>
                  <p v-if="block.aText">
                    <span
                      v-for="(part, index) in block.aParts"
                      :key="index"
                      :class="`inline-${part.type}`"
                    >{{ part.value }}</span>
                  </p>
                  <p v-else class="empty-copy">내용 없음</p>
                </div>
                <div class="diff-side new">
                  <span class="diff-side-label"><b>B</b> 수정 원고</span>
                  <p v-if="block.bText">
                    <span
                      v-for="(part, index) in block.bParts"
                      :key="index"
                      :class="`inline-${part.type}`"
                    >{{ part.value }}</span>
                  </p>
                  <p v-else class="empty-copy">내용 없음</p>
                </div>
              </div>

              <div v-else class="unified-diff">
                <div class="unified-row removed-row">
                  <span>−</span>
                  <p>{{ block.aText || '내용 없음' }}</p>
                </div>
                <div class="unified-row added-row">
                  <span>+</span>
                  <p>{{ block.bText || '내용 없음' }}</p>
                </div>
              </div>

              <div v-if="block.resolution === 'custom'" class="custom-resolution">
                <label :for="`custom-${block.id}`">이 블록에 사용할 문장</label>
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
          <span><Info :size="15" /> 빠르게 결정하기</span>
          <button type="button" @click="selectAllFrom('a')">모두 A 사용</button>
          <button type="button" @click="selectAllFrom('b')">모두 B 사용</button>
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
            <h2 id="final-title">최종 원고를 완성하세요</h2>
          </div>
          <div class="autosave"><span class="status-dot"></span><Save :size="14" /> 자동 저장 중</div>
        </div>

        <div v-if="unresolvedCount" class="unresolved-notice">
          <Info :size="17" />
          <span>
            아직 <strong>{{ unresolvedCount }}개</strong> 변경을 결정하지 않았습니다.
            미결정 부분에는 원고 A가 임시로 들어가 있습니다.
          </span>
          <button type="button" @click="navigateChange(1)">변경으로 이동</button>
        </div>

        <div class="editor-shell">
          <div class="editor-toolbar">
            <div class="document-title">
              <FileText :size="17" />
              <span>병합된 원고.md</span>
              <small v-if="finalEdited">직접 편집됨</small>
            </div>
            <button
              v-if="finalEdited"
              class="restore-button"
              type="button"
              title="변경 선택 결과로 다시 만들기"
              @click="syncMergeFromBlocks"
            >
              <RefreshCcw :size="14" />
              선택 결과 다시 적용
            </button>
          </div>
          <textarea
            v-model="finalText"
            class="final-editor"
            aria-label="최종 병합 원고"
            spellcheck="true"
            @input="markFinalEdited"
          ></textarea>
          <footer class="editor-footer">
            <span>{{ finalStats.chars.toLocaleString() }}자</span>
            <span>{{ finalStats.words.toLocaleString() }}단어</span>
            <span>{{ finalStats.paragraphs.toLocaleString() }}문단</span>
            <span class="format-hint">Markdown 지원</span>
          </footer>
        </div>

        <div class="export-row">
          <div>
            <h3>완성된 원고를 내보내세요</h3>
            <p>그대로 복사하거나 필요한 문서 형식으로 저장할 수 있습니다.</p>
          </div>
          <div class="export-actions">
            <button type="button" @click="copyText(finalText, '최종 원고')">
              <Clipboard :size="16" /> 복사
            </button>
            <button type="button" @click="downloadText(finalText, 'txt')">
              <Download :size="16" /> TXT
            </button>
            <button type="button" @click="downloadText(finalText, 'md')">
              <FileDown :size="16" /> Markdown
            </button>
            <button class="latex-button" type="button" @click="openLatex">
              <Code2 :size="17" /> LaTeX로 변환
              <ArrowRight :size="16" />
            </button>
          </div>
        </div>
      </section>

      <section
        v-if="hasCompared && showLatex"
        id="latex-panel"
        class="workspace-card latex-section"
        aria-labelledby="latex-title"
      >
        <div class="section-heading">
          <div>
            <span class="step-number">04</span>
            <h2 id="latex-title">LaTeX 문서를 확인하세요</h2>
          </div>
          <button class="close-button" type="button" aria-label="LaTeX 패널 닫기" @click="showLatex = false">
            <X :size="18" />
          </button>
        </div>

        <div class="latex-layout">
          <aside class="latex-options">
            <div class="option-group">
              <label>출력 범위</label>
              <div class="segmented-control">
                <button
                  type="button"
                  :class="{ active: latexOptions.standalone }"
                  @click="latexOptions.standalone = true"
                >전체 문서</button>
                <button
                  type="button"
                  :class="{ active: !latexOptions.standalone }"
                  @click="latexOptions.standalone = false"
                >본문만</button>
              </div>
            </div>

            <template v-if="latexOptions.standalone">
              <label class="option-field">
                <span>문서 유형</span>
                <select v-model="latexOptions.documentClass">
                  <option value="article">Article</option>
                  <option value="report">Report</option>
                </select>
              </label>
              <label class="option-field">
                <span>문서 제목</span>
                <input v-model="latexOptions.title" type="text" />
              </label>
              <label class="option-field">
                <span>저자</span>
                <input v-model="latexOptions.author" type="text" placeholder="선택 사항" />
              </label>
              <label class="option-field">
                <span>날짜</span>
                <input v-model="latexOptions.date" type="text" placeholder="비워두면 오늘 날짜" />
              </label>
              <label class="check-option">
                <input v-model="latexOptions.korean" type="checkbox" />
                <span><b>한국어 문서 지원</b><small>XeLaTeX와 kotex 사용</small></span>
              </label>
              <label class="check-option">
                <input v-model="latexOptions.toc" type="checkbox" />
                <span><b>목차 포함</b><small>제목 다음에 목차 생성</small></span>
              </label>
            </template>
            <label class="check-option">
              <input v-model="latexOptions.numbered" type="checkbox" />
              <span><b>절 번호 표시</b><small>section에 번호 붙이기</small></span>
            </label>

            <div class="compile-note">
              <Info :size="15" />
              <p>
                한국어 문서는 내려받은 파일을 <strong>XeLaTeX</strong>로 컴파일하세요.
              </p>
            </div>
          </aside>

          <div class="latex-editor-wrap">
            <div class="code-toolbar">
              <span><Code2 :size="16" /> document.tex</span>
              <div>
                <button type="button" @click="refreshLatex">
                  <RefreshCcw :size="14" /> 다시 변환
                </button>
                <button type="button" @click="copyText(latexText, 'LaTeX 코드')">
                  <Clipboard :size="14" /> 복사
                </button>
              </div>
            </div>
            <textarea
              v-model="latexText"
              class="latex-editor"
              aria-label="변환된 LaTeX 코드"
              spellcheck="false"
            ></textarea>
            <button class="download-tex" type="button" @click="downloadText(latexText, 'tex')">
              <Download :size="17" />
              .tex 파일 다운로드
            </button>
          </div>
        </div>
      </section>

      <section v-if="!hasCompared" class="process-strip" aria-label="사용 단계">
        <div><span>1</span><b>원고 비교</b><small>문단·문장·단어·줄 단위</small></div>
        <ArrowRight :size="18" />
        <div><span>2</span><b>표현 선택</b><small>A, B, 둘 다 또는 직접 수정</small></div>
        <ArrowRight :size="18" />
        <div><span>3</span><b>최종본 완성</b><small>Markdown과 LaTeX로 저장</small></div>
      </section>
    </main>

    <footer class="site-footer">
      <div class="brand footer-brand">
        <span class="brand-mark"><GitCompareArrows :size="17" /></span>
        <span>DraftMerge</span>
      </div>
      <p>모든 비교와 변환은 브라우저 안에서 처리됩니다.</p>
    </footer>

    <Transition name="toast">
      <div v-if="toast" class="toast-message" role="status">
        <Check :size="16" />
        {{ toast }}
      </div>
    </Transition>
  </div>
</template>
