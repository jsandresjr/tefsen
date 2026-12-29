export function brandMark() {
  return '<img class="brand-signal" src="assets/tefsen-launcher.png?v=108" alt="Tefsen" width="34" height="34">';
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
