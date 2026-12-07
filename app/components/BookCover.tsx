'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { hasRenderableCoverDimensions } from '../../lib/cover-policy'

type CoverBook = { title: string; author: string; coverUrl: string }

export default function BookCover({ book, priority }: { book: CoverBook; priority: boolean }) {
  // A new source gets fresh state, including when a shelf slot is reused by search.
  return <CoverImage key={book.coverUrl} book={book} priority={priority} />
}

function CoverImage({ book, priority }: { book: CoverBook; priority: boolean }) {
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(!book.coverUrl)
  const image = useRef<HTMLImageElement>(null)
  const checkImage = (element: HTMLImageElement) => {
    const usable = hasRenderableCoverDimensions(element.naturalWidth, element.naturalHeight)
    setLoaded(usable)
    setFailed(!usable)
  }

  useEffect(() => {
    // Errors can occur before hydration attaches event handlers.
    if (image.current?.complete) checkImage(image.current)
  }, [])

  return <div className="cover" data-cover-state={loaded ? 'loaded' : failed ? 'fallback' : 'loading'}>
    <div className="cover-fallback" aria-hidden={loaded}>
      <div><strong>{book.title}</strong><span>{book.author}</span><small>Cover unavailable</small></div>
    </div>
    {!failed && book.coverUrl && <Image ref={image} src={book.coverUrl} alt={`${book.title} cover`} fill
      unoptimized={book.coverUrl.startsWith('/covers/')}
      sizes="(max-width: 539px) 45vw, (max-width: 1099px) 30vw, 250px"
      priority={priority} style={{ opacity: loaded ? 1 : 0 }}
      onLoad={event => checkImage(event.currentTarget)} onError={() => { setLoaded(false); setFailed(true) }} />}
  </div>
}
