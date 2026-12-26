import '@testing-library/jest-dom/vitest'

// jsdom has the <dialog> element but not its modal methods. Enough of them for a test to open one
// and press Esc; focus and what lies behind it are for the browser tests.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
}
