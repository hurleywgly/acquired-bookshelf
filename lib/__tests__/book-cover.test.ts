import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import BookCover from '../../app/components/BookCover'
import { hasRenderableCoverDimensions } from '../cover-policy'

test.each(['https://covers.openlibrary.org/b/id/missing-L.jpg', '', '/covers/top-of-the-rock-9780307739766.jpg'])(
  'renders a visible title and author before image events or hydration: %s', coverUrl => {
    const html = renderToStaticMarkup(createElement(BookCover, {
      book: { title: 'Top of the Rock', author: 'Warren Littlefield', coverUrl }, priority: true
    }))
    expect(html).toContain('class="cover-fallback" aria-hidden="false"')
    expect(html).toContain('<strong>Top of the Rock</strong>')
    expect(html).toContain('<span>Warren Littlefield</span>')
    expect(html).toContain('Cover unavailable')
    if (coverUrl) expect(html).toContain('opacity:0')
  }
)

test('does not apply the original-file size requirement to density-corrected browser dimensions', () => {
  expect(hasRenderableCoverDimensions(43, 65)).toBe(true)
  expect(hasRenderableCoverDimensions(63, 81)).toBe(true)
  expect(hasRenderableCoverDimensions(1, 1)).toBe(false)
  expect(hasRenderableCoverDimensions(0, 0)).toBe(false)
})

test('serves already-sized bundled artwork directly and keeps responsive optimization for remote covers', () => {
  const render = (coverUrl: string) => renderToStaticMarkup(createElement(BookCover, {
    book: { title: 'Miraklet i LEGO', author: 'Niels Lunde', coverUrl }, priority: true
  }))
  expect(render('/covers/miraklet-i-lego-9788776922399.jpg'))
    .toContain('src="/covers/miraklet-i-lego-9788776922399.jpg"')
  expect(render('/covers/miraklet-i-lego-9788776922399.jpg')).not.toContain('srcSet=')
  expect(render('https://m.media-amazon.com/images/I/cover.jpg')).toContain('srcSet=')
})
