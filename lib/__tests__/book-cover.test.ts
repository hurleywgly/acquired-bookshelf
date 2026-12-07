import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import BookCover from '../../app/components/BookCover'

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
