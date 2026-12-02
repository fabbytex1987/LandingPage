const guide = document.querySelector('[data-size-guide]');
const colorLabel = document.querySelector('#nombre-color');

function updateGuideColor() {
  const color = colorLabel?.textContent.replace(/^\s*Color:\s*/i, '').trim() || guide.dataset.color;
  const url = new URL(guide.href);
  if (color) url.searchParams.set('color', color);
  guide.href = url;
}

if (guide) {
  updateGuideColor();
  if (colorLabel) {
    new MutationObserver(updateGuideColor).observe(colorLabel, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }
}
