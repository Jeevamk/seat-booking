// Small line icons. They are decoration (aria-hidden): the text next to
// them already says what they mean.

function Icon({ size = 18, strokeWidth = 2.2, children }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export const SeatIcon = (props) => (
  <Icon size={20} {...props}>
    <path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3" />
    <path d="M4 11h16v5H4z" />
    <path d="M6 16v3M18 16v3" />
  </Icon>
)
export const ArrowRight = (props) => <Icon size={16} {...props}><path d="M5 12h14M13 6l6 6-6 6" /></Icon>
export const ArrowLeft = (props) => <Icon size={16} {...props}><path d="M19 12H5M11 6l-6 6 6 6" /></Icon>
export const ChevronDown = (props) => <Icon size={16} {...props}><path d="M6 9l6 6 6-6" /></Icon>
export const Clock = (props) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Icon>
)
export const Plus = (props) => <Icon size={16} {...props}><path d="M12 5v14M5 12h14" /></Icon>
export const ArrowUpRight = (props) => <Icon size={14} {...props}><path d="M7 17L17 7M9 7h8v8" /></Icon>
export const Check = (props) => <Icon strokeWidth={2.6} {...props}><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>
export const Alert = (props) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v5M12 16.5v.5" />
  </Icon>
)
export const Warning = (props) => (
  <Icon {...props}>
    <path d="M12 8v5M12 16.5v.5M10.3 3.9L2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
  </Icon>
)
export const Lock = (props) => (
  <Icon strokeWidth={2} {...props}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Icon>
)
export const Hourglass = (props) => (
  <Icon size={32} strokeWidth={2} {...props}>
    <path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9" />
  </Icon>
)
export const Ticket = (props) => (
  <Icon size={40} strokeWidth={1.8} {...props}>
    <path d="M3 9a2 2 0 0 0 0 6v3h18v-3a2 2 0 0 0 0-6V6H3z" />
    <path d="M13 6v2M13 11v2M13 16v2" />
  </Icon>
)
export const MapPin = (props) => (
  <Icon {...props}>
    <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </Icon>
)
export const Crosshair = (props) => (
  <Icon {...props}>
    <circle cx="12" cy="12" r="7" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    <circle cx="12" cy="12" r="1.5" />
  </Icon>
)
