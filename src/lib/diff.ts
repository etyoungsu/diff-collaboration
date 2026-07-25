export type DiffMode = 'paragraph' | 'sentence' | 'word' | 'line'
export type Resolution = 'unresolved' | 'a' | 'b' | 'both' | 'custom'

export interface InlinePart {
  type: 'same' | 'removed' | 'added'
  value: string
}

export interface DiffBlock {
  id: string
  kind: 'same' | 'change'
  aText: string
  bText: string
  resolution: Resolution
  customText: string
  aParts: InlinePart[]
  bParts: InlinePart[]
}

interface Operation {
  type: 'equal' | 'delete' | 'insert'
  value: string
}

const separators: Record<DiffMode, string> = {
  paragraph: '\n\n',
  sentence: ' ',
  word: '',
  line: '\n',
}

function tokenize(text: string, mode: DiffMode): string[] {
  if (!text) return []

  if (mode === 'paragraph') {
    return text
      .split(/\n\s*\n/)
      .map((item) => item.trim())
      .filter(Boolean)
  }

  if (mode === 'line') return text.replace(/\r\n/g, '\n').split('\n')

  if (mode === 'sentence') {
    return (
      text
        .replace(/\s+/g, ' ')
        .trim()
        .match(/[^.!?。！？]+[.!?。！？]+|[^.!?。！？]+$/g)
        ?.map((item) => item.trim())
        .filter(Boolean) ?? []
    )
  }

  return text.match(/\s+|[^\s]+/g) ?? []
}

function lcsOperations(a: string[], b: string[]): Operation[] {
  const maxCells = 2_000_000
  if ((a.length + 1) * (b.length + 1) > maxCells) {
    return [
      ...a.map((value) => ({ type: 'delete' as const, value })),
      ...b.map((value) => ({ type: 'insert' as const, value })),
    ]
  }

  const rows = a.length + 1
  const cols = b.length + 1
  const matrix = new Uint32Array(rows * cols)

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const index = i * cols + j
      matrix[index] =
        a[i - 1] === b[j - 1]
          ? matrix[(i - 1) * cols + (j - 1)] + 1
          : Math.max(matrix[(i - 1) * cols + j], matrix[i * cols + (j - 1)])
    }
  }

  const result: Operation[] = []
  let i = a.length
  let j = b.length

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      result.push({ type: 'equal', value: a[i - 1] })
      i -= 1
      j -= 1
    } else if (
      j > 0 &&
      (i === 0 || matrix[i * cols + (j - 1)] >= matrix[(i - 1) * cols + j])
    ) {
      result.push({ type: 'insert', value: b[j - 1] })
      j -= 1
    } else {
      result.push({ type: 'delete', value: a[i - 1] })
      i -= 1
    }
  }

  return result.reverse()
}

function wordParts(aText: string, bText: string): {
  aParts: InlinePart[]
  bParts: InlinePart[]
} {
  const aWords = aText.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? []
  const bWords = bText.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? []
  const operations = lcsOperations(aWords, bWords)
  const aParts: InlinePart[] = []
  const bParts: InlinePart[] = []

  for (const operation of operations) {
    if (operation.type === 'equal') {
      aParts.push({ type: 'same', value: operation.value })
      bParts.push({ type: 'same', value: operation.value })
    } else if (operation.type === 'delete') {
      aParts.push({ type: 'removed', value: operation.value })
    } else {
      bParts.push({ type: 'added', value: operation.value })
    }
  }

  return { aParts, bParts }
}

export function compareTexts(aText: string, bText: string, mode: DiffMode): DiffBlock[] {
  const separator = separators[mode]
  const operations = lcsOperations(tokenize(aText, mode), tokenize(bText, mode))
  const blocks: DiffBlock[] = []
  let changeA: string[] = []
  let changeB: string[] = []
  let same: string[] = []
  let index = 0

  const flushSame = () => {
    if (!same.length) return
    const text = same.join(separator)
    blocks.push({
      id: `same-${index++}`,
      kind: 'same',
      aText: text,
      bText: text,
      resolution: 'a',
      customText: '',
      aParts: [{ type: 'same', value: text }],
      bParts: [{ type: 'same', value: text }],
    })
    same = []
  }

  const flushChange = () => {
    if (!changeA.length && !changeB.length) return
    const joinedA = changeA.join(separator)
    const joinedB = changeB.join(separator)
    const parts = wordParts(joinedA, joinedB)
    blocks.push({
      id: `change-${index++}`,
      kind: 'change',
      aText: joinedA,
      bText: joinedB,
      resolution: 'unresolved',
      customText: '',
      ...parts,
    })
    changeA = []
    changeB = []
  }

  for (const operation of operations) {
    if (operation.type === 'equal') {
      flushChange()
      same.push(operation.value)
    } else {
      flushSame()
      if (operation.type === 'delete') changeA.push(operation.value)
      if (operation.type === 'insert') changeB.push(operation.value)
    }
  }

  flushChange()
  flushSame()
  return blocks
}

export function buildMergedText(blocks: DiffBlock[], mode: DiffMode): string {
  const separator = separators[mode]
  return blocks
    .map((block) => {
      if (block.kind === 'same') return block.aText
      if (block.resolution === 'b') return block.bText
      if (block.resolution === 'both') {
        return [block.aText, block.bText].filter(Boolean).join(separator)
      }
      if (block.resolution === 'custom') return block.customText
      return block.aText
    })
    .filter((item) => item !== '')
    .join(separator)
}

export function getSimilarity(aText: string, bText: string, mode: DiffMode): number {
  const a = tokenize(aText, mode)
  const b = tokenize(bText, mode)
  if (!a.length && !b.length) return 100
  const equalCount = lcsOperations(a, b).filter((item) => item.type === 'equal').length
  return Math.round((equalCount / Math.max(a.length, b.length, 1)) * 100)
}
