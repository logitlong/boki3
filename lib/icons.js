// 线条图标。两套系统共用：ico("speaker") 得到一段 SVG，颜色跟随文字颜色，大小跟随字号。
const P = {
  speaker: '<path d="M4 9.5v5h3.4L12 18.5v-13L7.4 9.5z"/><path class="w1" d="M15.2 9.2a4 4 0 0 1 0 5.6"/><path class="w2" d="M17.9 6.6a7.6 7.6 0 0 1 0 10.8"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  check: '<path d="M5 12.5l4.6 4.5L19 7.5"/>',
  cross: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  prev: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  next: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
  pen: '<path d="M5 19l.9-4L15.6 5.3a1.8 1.8 0 0 1 2.6 0l.5.5a1.8 1.8 0 0 1 0 2.6L9 18.1z"/><path d="M13.7 7.2l3.1 3.1"/>',
  expand: '<path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15"/>',
  chat: '<path d="M5 5.5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7.2L7.5 20v-3.5H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z"/><path d="M8.5 9.5h7M8.5 12.8h4.5"/>',
  search: '<circle cx="10.8" cy="10.8" r="5.8"/><path d="M15.2 15.2L20 20"/>',
  warn: '<path d="M12 4.5l8.3 14.5H3.7z"/><path d="M12 10v4M12 16.6v.1"/>',
};
export const ico = (n) => `<svg class="ico i-${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;
