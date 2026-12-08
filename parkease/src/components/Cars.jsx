/** Top-down car (nose up). Extra props (x, y, width, height…) let it nest inside another SVG. */
export function CarTop({ color = '#22d3ee', className = '', ...rest }) {
  return (
    <svg viewBox="0 0 40 72" className={className} aria-hidden="true" {...rest}>
      <rect x="2" y="10" width="5" height="12" rx="2" fill="#0b0f19" />
      <rect x="33" y="10" width="5" height="12" rx="2" fill="#0b0f19" />
      <rect x="2" y="50" width="5" height="12" rx="2" fill="#0b0f19" />
      <rect x="33" y="50" width="5" height="12" rx="2" fill="#0b0f19" />
      <rect x="5" y="3" width="30" height="66" rx="11" fill={color} />
      <path d="M10 22 Q20 15 30 22 L28 31 Q20 28 12 31 Z" fill="#0b1220" opacity="0.85" />
      <path d="M12 52 Q20 55 28 52 L29 59 Q20 63 11 59 Z" fill="#0b1220" opacity="0.8" />
      <rect x="11" y="32" width="18" height="19" rx="4" fill="#000" opacity="0.12" />
      <rect x="8" y="4" width="6" height="3" rx="1.5" fill="#fff8d6" />
      <rect x="26" y="4" width="6" height="3" rx="1.5" fill="#fff8d6" />
      <rect x="8" y="65" width="6" height="2.5" rx="1" fill="#ef4444" />
      <rect x="26" y="65" width="6" height="2.5" rx="1" fill="#ef4444" />
    </svg>
  )
}

