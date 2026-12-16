const Svg = ({ children, size = 18, ...rest }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...rest}
  >
    {children}
  </svg>
)

export const IconCursor = (p) => (
  <Svg {...p}>
    <path d="M5 3l6.5 17 2.2-6.8L20.5 11 5 3z" />
  </Svg>
)
export const IconText = (p) => (
  <Svg {...p}>
    <path d="M5 6V4h14v2M12 4v16M9 20h6" />
  </Svg>
)
export const IconImage = (p) => (
  <Svg {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="8.5" cy="9.5" r="1.5" />
    <path d="M21 16l-5-5-8 8" />
  </Svg>
)
export const IconSquare = (p) => (
  <Svg {...p}>
    <rect x="4" y="5" width="16" height="14" rx="2" />
  </Svg>
)
export const IconUndo = (p) => (
  <Svg {...p}>
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h10a6 6 0 010 12h-3" />
  </Svg>
)
export const IconRedo = (p) => (
  <Svg {...p}>
    <path d="M15 14l5-5-5-5" />
    <path d="M20 9H10a6 6 0 000 12h3" />
  </Svg>
)
export const IconZoomIn = (p) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="M21 21l-4.3-4.3M8 11h6M11 8v6" />
  </Svg>
)
export const IconZoomOut = (p) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="M21 21l-4.3-4.3M8 11h6" />
  </Svg>
)
export const IconFit = (p) => (
  <Svg {...p}>
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </Svg>
)
export const IconSave = (p) => (
  <Svg {...p}>
    <path d="M12 3v12M7 10l5 5 5-5" />
    <path d="M4 19h16" />
  </Svg>
)
export const IconFolder = (p) => (
  <Svg {...p}>
    <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
  </Svg>
)
export const IconPlus = (p) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
)
export const IconRotateR = (p) => (
  <Svg {...p}>
    <path d="M20 11a8 8 0 10-2.3 6.3" />
    <path d="M20 4v7h-7" />
  </Svg>
)
export const IconRotateL = (p) => (
  <Svg {...p}>
    <path d="M4 11a8 8 0 112.3 6.3" />
    <path d="M4 4v7h7" />
  </Svg>
)
export const IconTrash = (p) => (
  <Svg {...p}>
    <path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v6M14 11v6" />
  </Svg>
)
export const IconCopy = (p) => (
  <Svg {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a2 2 0 012-2h9" />
  </Svg>
)
export const IconPages = (p) => (
  <Svg {...p}>
    <rect x="4" y="3" width="12" height="15" rx="2" />
    <path d="M8 21h10a2 2 0 002-2V8" />
  </Svg>
)
export const IconClose = (p) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
)
export const IconChevronL = (p) => (
  <Svg {...p}>
    <path d="M15 5l-7 7 7 7" />
  </Svg>
)
export const IconChevronR = (p) => (
  <Svg {...p}>
    <path d="M9 5l7 7-7 7" />
  </Svg>
)
export const IconMerge = (p) => (
  <Svg {...p}>
    <path d="M12 3v12M8 7l4-4 4 4" />
    <path d="M4 14v5a2 2 0 002 2h12a2 2 0 002-2v-5" />
  </Svg>
)
export const IconDroplet = (p) => (
  <Svg {...p}>
    <path d="M12 3l5.5 6.8a7 7 0 11-11 0L12 3z" />
  </Svg>
)
export const IconHash = (p) => (
  <Svg {...p}>
    <path d="M5 9h14M5 15h14M10 4L8 20M16 4l-2 16" />
  </Svg>
)
export const IconBold = (p) => (
  <Svg {...p}>
    <path d="M7 5h6a3.5 3.5 0 010 7H7zM7 12h7a3.5 3.5 0 010 7H7z" />
  </Svg>
)
export const IconHighlight = (p) => (
  <Svg {...p}>
    <path d="M9 15l-4 4h7l3-3" />
    <path d="M11 14L5.5 8.5a2 2 0 010-2.8l2.2-2.2a2 2 0 012.8 0L16 9l-2 2-3-3" />
    <path d="M14 9l4.5 4.5a2 2 0 010 2.8L16 19l-5-5" />
  </Svg>
)
export const IconLine = (p) => (
  <Svg {...p}>
    <path d="M5 19L19 5" />
    <circle cx="5" cy="19" r="1.6" />
    <circle cx="19" cy="5" r="1.6" />
  </Svg>
)
export const IconForm = (p) => (
  <Svg {...p}>
    <rect x="4" y="3" width="16" height="18" rx="2" />
    <path d="M8 8h8M8 12h8M8 16h4" />
  </Svg>
)
export const IconDownload = (p) => (
  <Svg {...p}>
    <path d="M12 3v11M8 10l4 4 4-4" />
    <path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
  </Svg>
)
export const IconHeader = (p) => (
  <Svg {...p}>
    <rect x="4" y="4" width="16" height="16" rx="2" />
    <path d="M8 8h8M8 12h8M8 16h5" />
  </Svg>
)
