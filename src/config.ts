/** Astro and search engines read these. */
export const SITE = {
  website: 'https://devadathanmb.in/',
  base: '/',
  title: 'Devadathan M B',
  description:
    "I'm Devadathan, a backend engineer in Kerala, India. I write things down here before they fade.",
  author: 'Devadathan M B',
  lang: 'en',
  ogLocale: 'en_US',
  /** The author's: every date on the site is the day it was there. */
  timezone: 'Asia/Kolkata',
}

export interface InternalNav {
  path: `/${string}`
  title: string
}

export interface SocialLink {
  link: string
  title: string
  icon: string
}

const internalNavs: InternalNav[] = [
  { path: '/blog', title: 'Blog' },
  { path: '/thoughts', title: 'Thoughts' },
  { path: '/uses', title: 'Uses' },
  { path: '/now', title: 'Now' },
]

const socialLinks: SocialLink[] = [
  {
    link: 'https://github.com/devadathanmb',
    title: 'Devadathan on GitHub',
    icon: 'i-ph-github-logo-duotone',
  },
  {
    link: 'https://www.linkedin.com/in/devadathanmb/',
    title: 'Devadathan on LinkedIn',
    icon: 'i-ph-linkedin-logo-duotone',
  },
  {
    link: 'mailto:devadathanmb@gmail.com',
    title: 'Email Devadathan',
    icon: 'i-ph-envelope-simple-duotone',
  },
]

export const UI = { internalNavs, socialLinks }

/** Settings of the parts that talk to another service. */
export const FEATURES = {
  /** Where the sky, the weather and the clock are. */
  location: {
    label: 'Kerala, India',
    timezone: SITE.timezone,
    lat: 10.306808,
    lon: 76.334108,
  },
  listenbrainz: { username: 'dev_listens' },
  github: { username: 'devadathanmb' },
  simkl: { profileUrl: 'https://simkl.com/9095741/' },
  /** https://giscus.app writes these. */
  giscus: {
    'data-repo': 'devadathanmb/personal-blog',
    'data-repo-id': 'R_kgDOMTeYEQ',
    'data-category': 'Comments',
    'data-category-id': 'DIC_kwDOMTeYEc4C0Y-6',
    'data-mapping': 'pathname',
    'data-strict': '0',
    'data-reactions-enabled': '1',
    'data-emit-metadata': '0',
    'data-input-position': 'bottom',
    'data-lang': 'en',
  },
}
