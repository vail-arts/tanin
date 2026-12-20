/** Small original stroke icon set (no icon library). Always paired with a visible or accessible label. */
type IconName =
  | "home" | "planner" | "teams" | "classroom" | "calendar" | "people" | "more" | "settings"
  | "bell" | "menu" | "close" | "collapse" | "expand" | "external" | "check" | "alert" | "clock" | "info"
  | "plus" | "trash" | "lock" | "unlock" | "grip" | "dots" | "play" | "pause" | "stop" | "mic" | "send" | "search"
  | "chevronLeft" | "chevronRight" | "chevronDown" | "chevronUp" | "switch" | "minus" | "refresh" | "edit"
  | "repeat" | "chat" | "comment" | "idea" | "widgets" | "pin" | "resize" | "note" | "template";

const PATHS: Record<IconName, React.ReactNode> = {
  repeat: <path d="M5 8.5V7.5a2 2 0 0 1 2-2h8l-2-2M15 11.5v1a2 2 0 0 1-2 2H5l2 2" />,
  chat: <path d="M4 5.5a1.5 1.5 0 0 1 1.5-1.5h9A1.5 1.5 0 0 1 16 5.5v6a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3h0A1.5 1.5 0 0 1 4 11.5v-6Z" />,
  comment: (
    <>
      <path d="M4 5.5a1.5 1.5 0 0 1 1.5-1.5h9A1.5 1.5 0 0 1 16 5.5v6a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 3v-3h0A1.5 1.5 0 0 1 4 11.5v-6Z" />
      <path d="M7 7.5h6M7 10h4" />
    </>
  ),
  idea: (
    <>
      <path d="M7.5 13.5c0-1.6-2-2.6-2-5a4.5 4.5 0 0 1 9 0c0 2.4-2 3.4-2 5h-5Z" />
      <path d="M8 16h4" />
    </>
  ),
  widgets: (
    <>
      <rect x="3.5" y="3.5" width="5.5" height="5.5" rx="1.2" />
      <rect x="11" y="3.5" width="5.5" height="5.5" rx="1.2" />
      <rect x="3.5" y="11" width="5.5" height="5.5" rx="1.2" />
      <path d="M13.75 11v5.5M11 13.75h5.5" />
    </>
  ),
  pin: <path d="M12.5 3.5 16.5 7.5 13 9l-2.5 4-4-4 4-2.5 2-3ZM8.5 11.5 4 16" />,
  resize: <path d="M16 11v5h-5M16 16l-5-5M4 9V4h5M4 4l5 5" />,
  note: (
    <>
      <path d="M5 3.5h7l3.5 3.5v9.5H5z" />
      <path d="M12 3.5V7h3.5M7.5 10.5h5M7.5 13h3.5" />
    </>
  ),
  template: (
    <>
      <rect x="3.5" y="3.5" width="13" height="13" rx="1.5" />
      <path d="M3.5 8h13M8 8v8.5" />
    </>
  ),
  home: <path d="M3.5 9.5 10 4l6.5 5.5V16a1 1 0 0 1-1 1h-3.5v-4.5h-4V17H4.5a1 1 0 0 1-1-1V9.5Z" />,
  planner: (
    <>
      <rect x="4" y="3.5" width="12" height="13" rx="1.5" />
      <path d="M7 7.5h6M7 10.5h6M7 13.5h3.5" />
    </>
  ),
  teams: (
    <>
      <circle cx="7.5" cy="7.5" r="2.5" />
      <circle cx="13.5" cy="8.5" r="2" />
      <path d="M3 16c.4-2.6 2.2-4 4.5-4s4.1 1.4 4.5 4M12.5 12.3c1.9-.2 3.9.9 4.5 3.7" />
    </>
  ),
  classroom: (
    <>
      <path d="M3.5 8 10 4.5 16.5 8 10 11.5 3.5 8Z" />
      <path d="M6 9.5V13c1.2 1.3 2.6 2 4 2s2.8-.7 4-2V9.5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="4.5" width="13" height="12" rx="1.5" />
      <path d="M3.5 8.5h13M7 3v3M13 3v3" />
    </>
  ),
  people: (
    <>
      <circle cx="10" cy="7" r="3" />
      <path d="M4.5 16.5c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="10" r="1" />
      <circle cx="10" cy="10" r="1" />
      <circle cx="15" cy="10" r="1" />
    </>
  ),
  settings: (
    <>
      <circle cx="10" cy="10" r="2.5" />
      <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" />
    </>
  ),
  bell: <path d="M5.5 13.5V9a4.5 4.5 0 0 1 9 0v4.5l1.5 1.5H4l1.5-1.5ZM8.5 17h3" />,
  menu: <path d="M3.5 6h13M3.5 10h13M3.5 14h13" />,
  close: <path d="m5 5 10 10M15 5 5 15" />,
  collapse: <path d="M12 5 7 10l5 5" />,
  expand: <path d="m8 5 5 5-5 5" />,
  external: <path d="M11 4h5v5M16 4l-7 7M14 11.5V16H4V6h4.5" />,
  check: <path d="m4.5 10.5 3.5 3.5 7.5-8" />,
  alert: <path d="M10 3.5 17 16H3l7-12.5ZM10 8.5v3.5M10 14v.01" />,
  clock: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="M10 6.5V10l2.5 1.5" />
    </>
  ),
  info: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="M10 9v4.5M10 6.5v.01" />
    </>
  ),
  plus: <path d="M10 4.5v11M4.5 10h11" />,
  minus: <path d="M4.5 10h11" />,
  trash: <path d="M4.5 6h11M8 6V4.5h4V6M6 6l.7 9.5h6.6L14 6M8.5 9v4M11.5 9v4" />,
  lock: (
    <>
      <rect x="5" y="9" width="10" height="7.5" rx="1.2" />
      <path d="M7 9V7a3 3 0 0 1 6 0v2" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="9" width="10" height="7.5" rx="1.2" />
      <path d="M7 9V7a3 3 0 0 1 5.8-1" />
    </>
  ),
  grip: <path d="M7.5 5v.01M7.5 10v.01M7.5 15v.01M12.5 5v.01M12.5 10v.01M12.5 15v.01" strokeWidth="2.2" />,
  dots: <path d="M5 10v.01M10 10v.01M15 10v.01" strokeWidth="2.2" />,
  play: <path d="M7 5l8 5-8 5V5Z" />,
  pause: <path d="M7.5 5v10M12.5 5v10" />,
  stop: <rect x="5.5" y="5.5" width="9" height="9" rx="1" />,
  mic: (
    <>
      <rect x="7.5" y="3.5" width="5" height="8.5" rx="2.5" />
      <path d="M5 10a5 5 0 0 0 10 0M10 15v2" />
    </>
  ),
  send: <path d="M4 10h11M11 6l4 4-4 4" />,
  search: (
    <>
      <circle cx="9" cy="9" r="4.5" />
      <path d="m12.5 12.5 3.5 3.5" />
    </>
  ),
  chevronLeft: <path d="M12 5l-5 5 5 5" />,
  chevronRight: <path d="M8 5l5 5-5 5" />,
  chevronDown: <path d="M5 8l5 5 5-5" />,
  chevronUp: <path d="M5 12l5-5 5 5" />,
  switch: <path d="M5 7h10l-3-3M15 13H5l3 3" />,
  refresh: <path d="M15.5 9A5.5 5.5 0 0 0 5.3 6.5M4.5 11a5.5 5.5 0 0 0 10.2 2.5M5 3.5v3h3M15 16.5v-3h-3" />,
  edit: <path d="M4.5 15.5l.7-3L13 4.7l2.3 2.3-7.8 7.8-3 .7ZM11.5 6.2l2.3 2.3" />,
};

export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {PATHS[name]}
    </svg>
  );
}

export type { IconName };
