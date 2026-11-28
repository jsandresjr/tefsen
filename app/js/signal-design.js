export function brandMark() {
  return `<svg class="brand-signal" aria-hidden="true" viewBox="0 0 64 64" width="34" height="34">
    <path d="M17.5 24H41.5 M29 15V35.5C29 41 31.6 44 36 44" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>
    <path d="M49 43a4 4 0 1 0-8 0a4 4 0 1 0 8 0" fill="currentColor"/>
  </svg>`;
}

export function signalArtwork(live = false) {
  return `<div class="signal-art" aria-hidden="true"><svg viewBox="0 0 260 180" focusable="false" fill="none">
    <g stroke="currentColor" transform="rotate(-28 141 95)">
      <ellipse cx="141" cy="95" rx="50" ry="22" opacity=".38"/>
      <ellipse cx="141" cy="95" rx="63" ry="32" opacity=".345"/>
      <ellipse cx="141" cy="95" rx="75" ry="42" opacity=".31"/>
      <ellipse cx="141" cy="95" rx="88" ry="52" opacity=".275"/>
      <ellipse cx="141" cy="95" rx="100" ry="62" opacity=".24"/>
      <ellipse cx="141" cy="95" rx="113" ry="72" opacity=".205"/>
      <g class="signal-beacon${live ? ' signal-beacon-live' : ''}">
        <circle cx="143" cy="147" r="9" fill="currentColor" stroke="none" opacity=".18"/>
        <circle cx="143" cy="147" r="3" fill="currentColor" stroke="none"/>
      </g>
    </g>
    <path d="M126 95h30M141 80v30" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
    <circle cx="141" cy="95" r="3" fill="currentColor"/>
  </svg></div>`;
}
