const paths = {
  gallery:'<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m4 18 5-5 2 2 5-5 5 5"/>',
  palette:'<path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-3.7 1.7 1.7 0 0 1 1-3.1h3A3 3 0 0 0 21 11c0-4.4-4-8-9-8Z"/><path d="M7.6 9h.1m4.5-2.2h.1m4.3 2.2h.1M6.8 13.6h.1"/>',
  eye:'<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>',
  chart:'<path d="M4 4v16h16M8 15l4-4 3 2 5-6"/>',
  tag:'<path d="M3 4h7l11 10-7 7L3 11V4Z"/><circle cx="7.5" cy="8.5" r="1"/>',
  search:'<circle cx="10.8" cy="10.8" r="6.7"/><path d="m16 16 4 4"/>',
  mobile:'<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  paint:'<path d="m3 13 9-9 8 8-9 9H8l-5-5zM5 2l8 8M4 13h15M19 15q-5 7 0 7t0-7"/>',
  wheel:'<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 5v5m-7 0 5 1m9-1-5 1m-6 7 3-4m5 4-3-4"/>',
  seat:'<rect x="5" y="2" width="6" height="5" rx="1.5"/><path d="m7 7 1 3m2-3 1 3m-5 0h6l2 6h6q2 0 2 3v1H9Q7 20 7 18L5 12q-.5-2 1-2ZM10 20v2m8-2v2"/>',
  brake:'<path d="M19 12A8 8 0 1 1 12 5M14 2q8 1 8 8h-5q-1-3-4-4Z"/><circle cx="11" cy="13" r="3"/><path d="M6 13h.1m5 5h.1m0-10h.1"/>',
  parts:'<path d="M3 4h6a3 3 0 1 1 6 0h5v6a3 3 0 1 0 0 6v5h-6a3 3 0 1 0-6 0H3v-6a3 3 0 1 0 0-6Z"/>',
  stripes:'<path d="m2 19 9-14h5L7 19H2ZM12 19l9-14m-4 14 5-8"/>',
  emblem:'<path d="m12 2 9 4v5q0 6-9 11-9-5-9-11V6z"/><path d="m7 13 3-5 2 4 2-4 3 5"/>',
  wrench:'<path d="M21 4a6 6 0 0 1-7 8l-9 9a2 2 0 0 1-3-3l9-9a6 6 0 0 1 8-7l-4 4 2 2z"/>',
  car:'<path d="M3 16v4h3v-3h12v3h3v-8l-2-2-2-5H7l-2 5-2 2zM5 10h14M6 14h2m8 0h2"/>',
  calc:'<rect x="4" y="2" width="16" height="20" rx="3"/><path d="M8 7h8m-8 5h.2m3.8 0h.2m3.8 0h.2M8 17h.2m3.8 0h.2m3.8 0v-1"/>',
  book:'<path d="M5 19V5a3 3 0 0 1 3-3h11v20H8a3 3 0 0 1 0-6h11M9 7h6m-6 4h3"/>',
  settings:'<path d="m10 2-.8 2.6-2.1 1.2-2.6-.5-2 3.5 1.8 2v2.4l-1.8 2 2 3.5 2.6-.5 2.1 1.2.8 2.6h4l.8-2.6 2.1-1.2 2.6.5 2-3.5-1.8-2v-2.4l1.8-2-2-3.5-2.6.5-2.1-1.2L14 2z"/><circle cx="12" cy="12" r="3.3"/>',
  info:'<circle cx="12" cy="12" r="9.5"/><path d="M12 11v5m0-9v.4"/>',
  reset:'<path d="M3 4v6h6M4 9a8.5 8.5 0 1 1 0 7"/>',
  shield:'<path d="M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM8.5 12l2.5 2.5 5-5"/>',
  sliders:'<path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.2"/><circle cx="15" cy="17" r="2.2"/>',
  pen:'<path d="M11 4H5a2 2 0 0 0-2 2v13q0 2 2 2h13q2 0 2-2v-6M9 15l.6-3.6 9-9q1-1 2 0l1 1q1 1 0 2l-9 9z"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',
  truck:'<path d="M3 17H2V5h12v12H8m6 0h1m5 0h2v-5l-4-4h-4"/><circle cx="5.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  badge:'<path d="M12 2 15 4l4 .7.8 4 2.2 3.3-2.2 3.3-.8 4-4 .7-3 2-3-2-4-.7-.8-4L2 12l2.2-3.3.8-4L9 4zM9 15l6-6M9 9h.1m5.9 6h.1"/>',
  box:'<path d="M3 7 12 2l9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5"/>',
  x:'<path d="M6 6l12 12m0-12L6 18"/>',
  download:'<path d="M12 2v13m-5-5 5 5 5-5M3 15v4q0 2 2 2h14q2 0 2-2v-4"/>',
  upload:'<path d="M12 15V2M7 7l5-5 5 5M3 15v4q0 2 2 2h14q2 0 2-2v-4"/>',
  check:'<path d="m5 12 5 5 9-10"/>',
  next:'<path d="m9 5 7 7-7 7"/>'
};
export function paint(root = document) {
  for (const el of root.querySelectorAll('i[data-icon]')) {
    el.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">'+paths[el.dataset.icon]+'</svg>';
  }
}
