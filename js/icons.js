// Icons are <symbol>s in index.html; this puts one into an element.
export function iconMarkup(name) {
  return '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
}

export function setIcon(element, name) {
  element.innerHTML = iconMarkup(name);
}
