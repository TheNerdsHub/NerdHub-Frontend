// Use only for descriptive labels. Keep filter keys, account names, titles and quotes intact.
const minor = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'of', 'on', 'or', 'per', 'the', 'to', 'with'])

export function titleLabel(value: string) {
  return value.replace(/[\p{L}\p{N}]+/gu, (word: string, index: number) => {
    if (index && index + word.length < value.length && minor.has(word.toLowerCase())) return word.toLowerCase()
    if (/[A-Z]/.test(word.slice(1))) return word
    return word.charAt(0).toUpperCase() + word.slice(1)
  })
}
