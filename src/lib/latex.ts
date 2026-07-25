export interface LatexOptions {
  standalone: boolean
  documentClass: 'article' | 'report'
  title: string
  author: string
  date: string
  toc: boolean
  korean: boolean
  numbered: boolean
}

function escapeLatex(value: string): string {
  const replacements: Record<string, string> = {
    '\\': '\\textbackslash{}',
    '{': '\\{',
    '}': '\\}',
    '#': '\\#',
    '$': '\\$',
    '%': '\\%',
    '&': '\\&',
    '_': '\\_',
    '~': '\\textasciitilde{}',
    '^': '\\textasciicircum{}',
  }
  return value.replace(/[\\{}#$%&_~^]/g, (char) => replacements[char])
}

function inlineMarkdown(value: string): string {
  const tokens: string[] = []
  const stash = (content: string) => {
    const key = `@@LATEXTOKEN${tokens.length}@@`
    tokens.push(content)
    return key
  }

  let output = value
    .replace(/`([^`]+)`/g, (_, code: string) => stash(`\\texttt{${escapeLatex(code)}}`))
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, math: string) => stash(`\\[${math.trim()}\\]`))
    .replace(/\$([^$\n]+)\$/g, (_, math: string) => stash(`$${math}$`))
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label: string, url: string) =>
      stash(`\\href{${escapeLatex(url)}}{${escapeLatex(label)}}`),
    )
    .replace(/\*\*([^*]+)\*\*/g, (_, text: string) =>
      stash(`\\textbf{${escapeLatex(text)}}`),
    )
    .replace(/__([^_]+)__/g, (_, text: string) =>
      stash(`\\textbf{${escapeLatex(text)}}`),
    )
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, (_, text: string) =>
      stash(`\\textit{${escapeLatex(text)}}`),
    )

  output = escapeLatex(output)
  tokens.forEach((token, index) => {
    output = output.split(`@@LATEXTOKEN${index}@@`).join(token)
  })
  return output
}

function markdownBodyToLatex(markdown: string, numbered: boolean): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const output: string[] = []
  let listType: 'itemize' | 'enumerate' | null = null
  let inCode = false
  let codeLanguage = ''

  const closeList = () => {
    if (listType) output.push(`\\end{${listType}}`, '')
    listType = null
  }

  for (const line of lines) {
    const fence = line.match(/^```(.*)$/)
    if (fence) {
      closeList()
      if (!inCode) {
        codeLanguage = fence[1].trim()
        output.push(
          codeLanguage
            ? `\\begin{lstlisting}[language=${escapeLatex(codeLanguage)}]`
            : '\\begin{lstlisting}',
        )
      } else {
        output.push('\\end{lstlisting}', '')
      }
      inCode = !inCode
      continue
    }

    if (inCode) {
      output.push(line)
      continue
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/)
    if (heading) {
      closeList()
      const commands = ['section', 'subsection', 'subsubsection', 'paragraph']
      const command = commands[Math.min(heading[1].length - 1, commands.length - 1)]
      output.push(`\\${command}${numbered ? '' : '*'}{${inlineMarkdown(heading[2])}}`, '')
      continue
    }

    const bullet = line.match(/^\s*[-*+]\s+(.+)$/)
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/)
    if (bullet || ordered) {
      const nextType = bullet ? 'itemize' : 'enumerate'
      if (listType !== nextType) {
        closeList()
        listType = nextType
        output.push(`\\begin{${nextType}}`)
      }
      output.push(`  \\item ${inlineMarkdown((bullet ?? ordered)![1])}`)
      continue
    }

    closeList()

    const quote = line.match(/^>\s?(.*)$/)
    if (quote) {
      output.push('\\begin{quote}', inlineMarkdown(quote[1]), '\\end{quote}', '')
    } else if (/^---+$/.test(line.trim())) {
      output.push('\\noindent\\rule{\\linewidth}{0.4pt}', '')
    } else if (!line.trim()) {
      if (output.at(-1) !== '') output.push('')
    } else {
      output.push(inlineMarkdown(line), '')
    }
  }

  closeList()
  if (inCode) output.push('\\end{lstlisting}')
  return output.join('\n').trim()
}

export function convertToLatex(markdown: string, options: LatexOptions): string {
  const body = markdownBodyToLatex(markdown, options.numbered)
  if (!options.standalone) return body

  const title = escapeLatex(options.title || '제목 없는 문서')
  const author = escapeLatex(options.author)
  const date = options.date ? escapeLatex(options.date) : '\\today'

  return `\\documentclass[11pt]{${options.documentClass}}
${options.korean ? '\\usepackage{kotex}\n\\usepackage{fontspec}' : ''}
\\usepackage{amsmath,amssymb}
\\usepackage{hyperref}
\\usepackage{listings}
\\usepackage[margin=25mm]{geometry}
\\hypersetup{colorlinks=true, urlcolor=blue, linkcolor=black}

\\title{${title}}
\\author{${author}}
\\date{${date}}

\\begin{document}
\\maketitle
${options.toc ? '\\tableofcontents\n\\newpage' : ''}

${body}

\\end{document}
`
}
