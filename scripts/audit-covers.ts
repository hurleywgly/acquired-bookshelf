import { readFile } from 'fs/promises'
import path from 'path'
import { downloadCover, normalizeCover } from '../lib/cover-validation'

// Read-only: no credentials, uploads, catalog mutations, or notifications.
const books: { id: string; title: string; coverUrl: string }[] = JSON.parse(
  await readFile(path.join(process.cwd(), 'public/data/books.json'), 'utf8')
)
const checked = new Set<string>()
let failures = 0
for (const book of books) {
  if (checked.has(book.coverUrl)) continue
  checked.add(book.coverUrl)
  try {
    if (!book.coverUrl || book.coverUrl.includes('/default-book.')) throw new Error('Artwork unavailable')
    if (book.coverUrl.startsWith('/')) {
      await normalizeCover(await readFile(path.join(process.cwd(), 'public', book.coverUrl)))
    } else {
      await downloadCover(book.coverUrl)
    }
  } catch (error) {
    failures++
    console.error(`${book.id} | ${book.title} | ${book.coverUrl} | ${String(error)}`)
  }
}
console.log(`Checked ${checked.size} unique covers for ${books.length} books: ${failures} failures`)
process.exitCode = failures ? 1 : 0
