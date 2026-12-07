// Exact ASIN overrides only: no fuzzy substitutions for unresolved products.
export const bookMetadataOverrides: Record<string, { title: string; author: string; source: string; coverUrl?: string }> = {
  B007Z96F9E: {
    title: 'Top of the Rock: Inside the Rise and Fall of Must See TV', author: 'Warren Littlefield',
    coverUrl: '/covers/top-of-the-rock-9780307739766.jpg',
    source: 'https://www.penguinrandomhouse.com/books/203845/top-of-the-rock-by-warren-littlefield-former-nbc-president-of-entertainment-with-t-r-pearson/9780307739766/'
  },
  '8776922391': {
    title: 'Miraklet i LEGO', author: 'Niels Lunde',
    coverUrl: '/covers/miraklet-i-lego-9788776922399.jpg',
    source: 'https://www.plusbog.dk/miraklet-i-lego-niels-lunde-9788776922399'
  },
  '1464234418': {
    title: 'The Secret Life of LEGO Bricks: The Story of a Design Icon', author: 'Daniel Konstanski',
    coverUrl: '/covers/the-secret-life-of-lego-bricks-9781464234415.jpg',
    source: 'https://www.sourcebooks.com/9781464234415-the-secret-life-of-lego-bricks-hc.html'
  },
  '1665273631': {
    title: 'Built from Scratch', author: 'Bernie Marcus',
    source: 'https://www.acquired.fm/episodes/home-depot'
  },
  '0063259923': {
    title: 'Kick Up Some Dust: Lessons on Thinking Big, Giving Back, and Doing It Yourself',
    author: 'Bernie Marcus',
    source: 'https://www.harperacademic.com/book/9780063259942/kick-up-some-dust/'
  },
  B0DHQRMZZN: {
    title: "After Disney: Toil, Trouble, and the Transformation of America's Favorite Media Company",
    author: "Neil O'Brien",
    source: 'https://www.simonandschuster.biz/books/After-Disney/Neil-OBrien/9798888451380'
  },
  B01C7ZODVC: {
    title: 'Work in Progress', author: 'Michael Eisner',
    source: 'https://openlibrary.org/books/OL394830M/Work_in_progress'
  }
}
